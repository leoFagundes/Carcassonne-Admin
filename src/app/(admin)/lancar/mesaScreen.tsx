"use client";

/**
 * Lançar por mesa (modo Mesa no campo, ou "m42"): várias comandas da mesma mesa
 * (ou de mesas juntas, "1,2") num envio só. Comanda nova nasce na primeira mesa. As comandas abertas na mesa já aparecem; "+ comanda" põe outra
 * (nova nasce na mesa; aberta em outra mesa muda para esta). Os botões das
 * comandas ligam e desligam ("Todas" marca todas, Alt+T); tocar num item põe 1
 * em cada marcada. Detalhes (acompanhamento, extras, ½): "Igual para todas" ou
 * uma comanda por vez, com a faixa das comandas em cima. O que ficou sem
 * completar abre em sequência ao enviar, dizendo de qual comanda é. Na conferência, tocar num item muda, tira
 * ou passa para outra comanda da mesa.
 * Envio: um pedido por comanda (a conta é por comanda), um depois do outro. Com a
 * regra "um papel por setor para a mesa", o último pedido cria os papéis da mesa
 * (os ids são escolhidos antes): o papel só sai depois que todos entraram.
 * Desenho: docs/superpowers/specs/2026-12-15-mesa-regras-pedidos-design.md
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowRight, LuArrowRightLeft, LuCheck, LuChevronUp, LuEraser, LuArrowLeft, LuMessageSquareText, LuPlus, LuSend, LuTriangleAlert, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { quickNotesFor, type ClosingRules } from "@/pedidos/closingRules";
import { newSaleId } from "@/pedidos/catalog";
import type { PedidosConfig } from "@/pedidos/config";
import { addHalf, halfPendingLine, resolveHalf, halfName } from "@/pedidos/halfPizza";
import { heldName, type HeldLaunch } from "@/pedidos/heldLaunch";
import { clearMesaDraft, writeMesaDraft } from "@/pedidos/launchDraft";
import {
  addEntry,
  itemCount,
  lineFromEntry,
  lineProblem,
  MAX_COMANDA,
  MAX_ORDER_LINES,
  orderTotalCents,
  slotNeedsPick,
  unavailableWord,
  unprintedItems,
  type Comanda,
  type LaunchCombo,
  type LaunchGroup,
  type LaunchEntry,
  type LaunchItem,
  type LaunchMenu,
  type LineTag,
  type OrderLine,
} from "@/pedidos/orders";
import { enqueue, isNetworkError, SEND_TIMEOUT_MS, sendErrorMessage, withTimeout, dequeue, type QueuedOrder } from "@/pedidos/sendQueue";
import {
  addToSelected,
  changeLines,
  copyChoices,
  findLine,
  MAX_MESA_COMANDAS,
  moveLine,
  nextPending,
  pendingRefs,
  roundJobs,
  roundTableLabel,
  sameItemRefs,
  type LineRef,
  type MesaGroup,
  type RoundJob,
  type RoundPrint,
} from "@/pedidos/tableLaunch";
import { buzz } from "@/pedidos/vibrate";
import { isFromPreviousDay, staleComandaMessage } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import { useBackToClose } from "@/components/useBackToClose";
import type { createRoundJobs, launchOrder, newOrderId, newPrintJobId, setComandaTable, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { sendNotice } from "@/services/repositories/PrintJobRepository";
import { moveNotice } from "@/pedidos/notice";
import { moveFailText, runMoves, type MesaMovePlan } from "@/pedidos/mesaMove";
import MesaMoveSheet from "../pedidos/mesaMoveSheet";
import { useShortcut, useShortcutLabel } from "../pedidos/shortcuts";
import BottomSheet from "./bottomSheet";
import ComandaLines from "./comandaLines";
import ComboPicker from "./comboPicker";
import FreeLineSheet from "./freeLineSheet";
import LineEditor from "./lineEditor";
import MenuBrowser from "./menuBrowser";
import RemovedNote, { putBack, type Removed } from "./removedNote";
import type { InfoIndex } from "@/pedidos/itemDetail";
import { PHONE_BAR } from "./phoneBar";
import type { SentOrder } from "./sentStatus";
import { emitFlushed, setQueue } from "./sendQueueStore";

export type MesaServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  launchOrder: typeof launchOrder;
  newOrderId: typeof newOrderId;
  newPrintJobId: typeof newPrintJobId;
  createRoundJobs: typeof createRoundJobs;
  /** A mesa mudou de lugar: todas as comandas dela, e o aviso no papel. */
  setComandaTable?: typeof setComandaTable;
  sendNotice?: typeof sendNotice;
};

type Props = {
  /** A mesa, ou as mesas juntas (ex.: [1, 2]). */
  tables: number[];
  index: Map<number, LaunchEntry>;
  menu: LaunchMenu;
  config: PedidosConfig;
  rules: ClosingRules;
  services: MesaServices;
  uid: string;
  /** Permissão "Lançar item avulso". */
  canAvulso: boolean;
  waiterName: string;
  /** Rascunho recuperado (a mesa volta como estava). */
  initial?: MesaGroup[];
  /** Item tocado antes de escolher a mesa: com uma comanda só, entra sozinho; com mais, espera marcar. */
  first?: HeldLaunch;
  /** Aviso do setor sem impressora agora (programa desligado etc.). */
  printWarningFor: (sectors: string[]) => string | null;
  onSent: (sent: SentOrder) => void;
  /** Sair da mesa sem nada esperando (tudo enviado, ou vazia). */
  onExit: () => void;
  /** Voltar ao começo com itens não enviados: eles esperam lá. */
  onLeave: (groups: MesaGroup[]) => void;
  /** Comandas que receberam este envio (recentes). */
  onLaunched: (sent: { number: number; table: number }[]) => void;
  /** Botão dos atalhos (computador). */
  help?: React.ReactNode;
  onNeedName: () => void;
  /** A mesa mudou de lugar: a tela continua na mesa nova. */
  onMoved: (table: number) => void;
  /** Favoritos da conta (categoria no cardápio). */
  favorites?: { groups: LaunchGroup[]; combos: LaunchCombo[] };
  /** Foto e descrição dos itens (segurar o item no cardápio). */
  info?: InfoIndex;
};

const wantsDetails = (e: LaunchItem) => e.sides.length > 0 || e.addons.length > 0;

/**
 * Detalhes abertos: as linhas por onde dá para andar (o item que acabou de
 * entrar em cada comanda, ou tudo que falta completar) e a que está na tela.
 * `same`: o que mudar vale para todas do mesmo item.
 */
type Editing = { refs: LineRef[]; at: number; justAdded: boolean; same: boolean };

export default function MesaScreen({ tables, index, menu, config, rules, services, uid, canAvulso, waiterName, initial, first, printWarningFor, onSent, onExit, onLeave, onLaunched, help, onNeedName, onMoved, favorites, info }: Props) {
  const { addAlert } = useAlert();
  const [groups, setGroups] = useState<MesaGroup[]>(initial ?? []);
  const [selected, setSelected] = useState<number[]>([]);
  const [waiting, setWaiting] = useState<HeldLaunch | null>(first ?? null);
  const [openList, setOpenList] = useState<Comanda[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [picker, setPicker] = useState<{ combo: LaunchCombo; qty: number } | null>(null);
  const [free, setFree] = useState<{ tag: LineTag; number: number | null; key: string | null } | null>(null);
  const [toast, setToast] = useState<{ text: string; before: MesaGroup[] } | null>(null);
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState("");
  const [addErr, setAddErr] = useState("");
  // Papéis da mesa que não saíram (o último pedido foi recusado e a escrita à parte falhou)
  const [lostPrint, setLostPrint] = useState<{ orderId: string; jobs: RoundJob[] } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const vib = rules.vibrate;
  const [moving, setMoving] = useState(false);
  // Esvaziou: o que estava, para o Desfazer (aparece na conferência)
  const [cleared, setCleared] = useState<{ text: string; before: MesaGroup[] } | null>(null);
  // Item tirado pelo − da lista (Desfazer)
  const [removed, setRemoved] = useState<(Removed & { number: number }) | null>(null);
  const multi = tables.length > 1;
  const tablesKey = tables.join(",");
  const mesaName = multi ? `Mesas ${tables.join(" + ")}` : `Mesa ${tables[0]}`;
  const mesaLower = multi ? `mesas ${tables.join("+")}` : `mesa ${tables[0]}`;
  const inTables = (t: number | undefined) => t !== undefined && tables.includes(t);

  // ── Comandas abertas (todas: a da mesa entra sozinha; outra mesa mostra "era mesa") ──
  useEffect(
    () =>
      services.subscribeOpenComandas(setOpenList, (e) => {
        console.error("Erro ao ler as comandas abertas:", e);
        setOpenList([]);
      }),
    [services],
  );
  const openBy = useMemo(() => new Map((openList ?? []).map((c) => [c.number, c])), [openList]);
  const stale = (n: number) => {
    const c = openBy.get(n);
    return !!c && isFromPreviousDay(c, Date.now());
  };

  // As abertas desta mesa entram na lista (as que a pessoa pôs ficam)
  const firstLoad = useRef(true);
  useEffect(() => {
    if (!openList) return;
    const here = openList.filter((c) => tables.includes(c.table)).map((c) => c.number).sort((a, b) => a - b);
    const withHere = (gs: MesaGroup[]) => {
      const missing = here.filter((n) => !gs.some((g) => g.number === n));
      return missing.length ? [...gs, ...missing.map((number) => ({ number, lines: [] }))].slice(0, MAX_MESA_COMANDAS) : gs;
    };
    setGroups(withHere);
    if (firstLoad.current) {
      firstLoad.current = false;
      // Contado aqui, e não dentro do setGroups: o React pode rodar aquela função só depois
      const nextGroups = withHere(groups);
      // Uma comanda só na mesa: já vem marcada
      const only = nextGroups.length === 1 && !stale(nextGroups[0].number);
      if (only) setSelected([nextGroups[0].number]);
      // No computador, já dá para digitar: o item (uma comanda só) ou o número da comanda. No toque, o teclado não abre sozinho
      if (!window.matchMedia("(pointer: coarse)").matches) ((only ? null : addInput.current) ?? searchInput.current)?.focus({ preventScroll: true });
    }
  }, [openList, tablesKey]);

  // ── Rascunho no aparelho ──
  useEffect(() => {
    if (groups.some((g) => g.lines.length)) writeMesaDraft(window.localStorage, uid, { tables, groups, savedAt: Date.now() });
    else clearMesaDraft(window.localStorage, uid);
  }, [groups, tablesKey, uid]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!cleared) return;
    const t = setTimeout(() => setCleared(null), 8000);
    return () => clearTimeout(t);
  }, [cleared]);
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(t);
  }, [removed]);

  /** Voltar (botão, atalho ou o "voltar" do celular): ao começo do Lançar, sem perder nada. */
  function leave() {
    if (sending) return false;
    if (groups.some((g) => g.lines.length)) onLeave(groups);
    else onExit();
  }
  useBackToClose(true, leave, { esc: false });
  /** A mesa de cada comanda ao enviar: a dela, se for uma destas; senão a primeira (nova ou "era mesa"). */
  const tableFor = (n: number) => {
    const t = openBy.get(n)?.table;
    return t !== undefined && tables.includes(t) ? t : tables[0];
  };

  const sel = selected.filter((n) => groups.some((g) => g.number === n) && !stale(n));
  const withLines = groups.filter((g) => g.lines.length);
  const total = withLines.reduce((s, g) => s + orderTotalCents(g.lines), 0);
  const count = withLines.reduce((s, g) => s + itemCount(g.lines), 0);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of groups) if (selected.includes(g.number)) for (const l of g.lines) m.set(l.code, (m.get(l.code) ?? 0) + l.qty);
    return m;
  }, [groups, selected]);
  const who = (ns: number[]) => (ns.length === 1 ? `na ${ns[0]}` : `em ${ns.length} comandas`);

  function fail(text: string) {
    setErr(text);
    buzz("error", vib);
  }

  function needSel(): boolean {
    if (sel.length) return false;
    fail("Marque para quem: toque numa comanda (ou em Todas).");
    return true;
  }

  function tooMany(merges: (ls: OrderLine[]) => boolean): boolean {
    const full = groups.find((g) => sel.includes(g.number) && g.lines.length >= MAX_ORDER_LINES && !merges(g.lines));
    if (full) addAlert(`A comanda ${full.number} já tem ${MAX_ORDER_LINES} itens diferentes. Envie e continue.`);
    return !!full;
  }

  function toggle(n: number) {
    if (stale(n)) return fail(staleComandaMessage(openBy.get(n)!));
    setErr("");
    setSelected((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  }

  function toggleAll() {
    const usable = groups.map((g) => g.number).filter((n) => !stale(n));
    setErr("");
    setSelected((s) => (usable.every((n) => s.includes(n)) ? [] : usable));
  }

  function addComanda() {
    // Enter com o campo vazio: as comandas já estão marcadas, segue para os itens
    if (!adding.trim() && sel.length) {
      setAddErr("");
      searchInput.current?.focus({ preventScroll: true });
      return;
    }
    const n = Number(adding.trim());
    if (!/^\d{1,5}$/.test(adding.trim()) || n < 1 || n > MAX_COMANDA) return setAddErr("Digite o número da comanda.");
    if (groups.some((g) => g.number === n)) {
      setAdding("");
      setSelected([n]);
      return setAddErr("");
    }
    if (groups.length >= MAX_MESA_COMANDAS) return setAddErr(`No máximo ${MAX_MESA_COMANDAS} comandas por mesa.`);
    const c = openBy.get(n);
    if (c && isFromPreviousDay(c, Date.now())) return setAddErr(staleComandaMessage(c));
    setGroups((gs) => [...gs, { number: n, lines: [] }]);
    // Quem chegou costuma pedir sozinho: fica marcada só ela
    setSelected([n]);
    setAdding("");
    setAddErr("");
    setErr("");
  }

  function removeComanda(n: number) {
    setGroups((gs) => gs.filter((g) => g.number !== n || g.lines.length > 0));
    setSelected((s) => s.filter((x) => x !== n));
  }

  /** Tira o que ainda não foi enviado (de uma comanda, ou de todas), com Desfazer. */
  function clearLines(n: number | null) {
    const before = groups;
    setGroups((gs) => gs.map((g) => (n === null || g.number === n ? { ...g, lines: [] } : g)));
    setRemoved(null);
    setCleared({ text: n === null ? "Tudo esvaziado" : `${n} esvaziada`, before });
    setErr("");
  }

  // ── Pôr itens ──
  function added(text: string, before: MesaGroup[]) {
    setErr("");
    setToast({ text, before });
    buzz("add", vib);
  }

  /** Item com detalhes: entra em todas as marcadas e abre já "Igual para todas" (dá para escolher uma por uma). */
  function withDetails(line: OrderLine) {
    const refs = sel.map((number, i) => ({ number, key: i === 0 ? line.key : newSaleId() }));
    setGroups((gs) => gs.map((g) => {
      const ref = refs.find((r) => r.number === g.number);
      return ref ? { ...g, lines: [...g.lines, { ...line, key: ref.key }] } : g;
    }));
    setEditing({ refs, at: 0, justAdded: true, same: refs.length > 1 });
    setErr("");
    buzz("add", vib);
  }

  function addItem(entry: LaunchItem, qty = 1) {
    if (entry.soldOut) return fail(`${entry.name} está ${unavailableWord(entry)} agora.`);
    if (needSel()) return;
    const plain = (ls: OrderLine[]) => !wantsDetails(entry) && ls.some((l) => l.code === entry.code && !l.half && !l.needsHalf && l.side === null && !l.notes && !l.addons.length);
    if (tooMany(plain)) return;
    if (wantsDetails(entry)) return withDetails({ ...lineFromEntry(entry), qty });
    const before = groups;
    setGroups(addToSelected(groups, sel, (ls) => addEntry(ls, entry, undefined, null, qty)));
    added(`+${qty} ${entry.name} ${who(sel)}`, before);
  }

  function addHalfStart(entry: LaunchItem) {
    if (entry.soldOut) return fail(`${entry.name} está ${unavailableWord(entry)} agora.`);
    if (needSel() || tooMany(() => false)) return;
    withDetails(halfPendingLine(entry));
  }

  function addHalfPizza(a: number, b: number, qty = 1): string | null {
    const pair = resolveHalf(index, a, b);
    if (typeof pair === "string") return pair;
    if (!sel.length) return "Marque para quem: toque numa comanda (ou em Todas).";
    if (tooMany(() => false)) return null;
    const { entry, partner } = pair;
    if (wantsDetails(entry)) {
      const line = addHalf([], entry, partner, qty)[0];
      withDetails(line);
      return null;
    }
    const before = groups;
    setGroups(addToSelected(groups, sel, (ls) => addHalf(ls, entry, partner, qty)));
    added(`+${qty} ${halfName(entry, partner)} ${who(sel)}`, before);
    return null;
  }

  function addCombo(entry: LaunchCombo, picks?: Record<string, number>, qty = 1) {
    if (entry.soldOut) return fail(`${entry.name} está em falta agora.`);
    if (needSel() || tooMany(() => false)) return;
    if (!picks && entry.slots.some(slotNeedsPick)) return setPicker({ combo: entry, qty });
    const before = groups;
    setGroups(addToSelected(groups, sel, (ls) => addEntry(ls, entry, picks, null, qty)));
    added(`+${qty} ${entry.name} ${who(sel)}`, before);
  }

  function launchWaiting() {
    if (!waiting || needSel()) return;
    setWaiting(null);
    if (waiting.kind === "item") addItem(waiting.entry, waiting.qty);
    else if (waiting.kind === "combo") addCombo(waiting.entry, undefined, waiting.qty);
    else if (waiting.kind === "half") addHalfStart(waiting.entry);
    else addHalfPizza(waiting.entry.code, waiting.partner.code, waiting.qty);
  }
  // Uma comanda só na mesa, já marcada: não há o que escolher
  const alone = !!waiting && !!openList && groups.length === 1 && sel.length === 1;
  useEffect(() => {
    if (alone) launchWaiting();
  }, [alone]);

  function submitSearch(term: string, single: LaunchItem | LaunchCombo | null, qty = 1): string | null {
    if (single) {
      if (single.soldOut) return `${single.name}: ${unavailableWord(single)} agora.`;
      if (single.kind === "item") addItem(single, qty);
      else addCombo(single, undefined, qty);
      return null;
    }
    if (/^\d+$/.test(term)) return `Código ${term} não existe ou está fora dos pedidos.`;
    return "Mais de um item encontrado: toque no certo (ou digite o código).";
  }

  function openFree(tag: LineTag) {
    if ((tag === "avulso" && !canAvulso) || sending || needSel() || tooMany(() => false)) return;
    setFree({ tag, number: null, key: null });
  }

  // ── Mudar o que já está ──
  const lineOf = (n: number, key: string) => findLine(groups, { number: n, key });
  const setLine = (n: number, line: OrderLine) => setGroups((gs) => gs.map((g) => (g.number === n ? { ...g, lines: g.lines.map((l) => (l.key === line.key ? line : l)) } : g)));
  const dropLine = (n: number, key: string) => setGroups((gs) => gs.map((g) => (g.number === n ? { ...g, lines: g.lines.filter((l) => l.key !== key) } : g)));

  /** − e + da lista (0 = tirar, com Desfazer). */
  function setQty(n: number, key: string, qty: number) {
    const lines = groups.find((g) => g.number === n)?.lines ?? [];
    const at = lines.findIndex((l) => l.key === key);
    if (at < 0) return;
    setErr("");
    setCleared(null);
    setRemoved(qty <= 0 ? { number: n, line: lines[at], at } : null);
    if (qty <= 0) dropLine(n, key);
    else setLine(n, { ...lines[at], qty });
  }

  function editLine(n: number, key: string) {
    const line = lineOf(n, key);
    if (!line) return;
    if (line.tag) return setFree({ tag: line.tag, number: n, key });
    // Falta completar: anda por tudo que falta na mesa. Completo: pelas comandas que têm este item
    const refs = lineProblem(line, index) ? pendingRefs(groups, index) : sameItemRefs(groups, line);
    setEditing({ refs, at: Math.max(0, refs.findIndex((r) => r.number === n && r.key === key)), justAdded: false, same: false });
  }

  /** Abre o primeiro que falta completar e vai de um em um. */
  function completeAll() {
    const refs = pendingRefs(groups, index);
    if (refs.length) setEditing({ refs, at: 0, justAdded: false, same: false });
  }

  function closeEditor() {
    setEditing(null);
    setTimeout(() => searchInput.current?.focus({ preventScroll: true }), 0);
  }

  const editingRef = editing ? editing.refs[editing.at] : null;
  const editingLine = editingRef ? findLine(groups, editingRef) : null;
  /** As da lista com o mesmo item da que está na tela (com "Igual para todas", mudam juntas). */
  const editingSame = editing && editingLine ? editing.refs.filter((r) => findLine(groups, r)?.code === editingLine.code) : [];
  const nextAt = editing && editingLine ? nextPending(groups, editing.refs, editing.at, index) : null;
  const changeEditing = (l: OrderLine) => editing && editingRef && setGroups((gs) => changeLines(gs, editingRef, l, editing.same ? editingSame : []));
  /** Pronto: o próximo que falta, ou fecha. (Os dados novos já chegaram: a lista vem do estado mais recente.) */
  const groupsNow = useRef(groups);
  groupsNow.current = groups;
  function editorDone() {
    // O acompanhamento acabou de ser escolhido neste toque: espera a mudança entrar
    const e = editing;
    setTimeout(() => {
      const at = e ? nextPending(groupsNow.current, e.refs, e.at, index) : null;
      if (!e || at === null) closeEditor();
      else setEditing({ ...e, at, same: false });
    }, 0);
  }
  const dropEditing = () => {
    if (!editing || !editingRef) return;
    const gone = editing.same ? editingSame : [editingRef];
    setGroups((gs) => gs.map((g) => ({ ...g, lines: g.lines.filter((l) => !gone.some((r) => r.number === g.number && r.key === l.key)) })));
    const refs = editing.refs.filter((r) => !gone.includes(r));
    const left = refs.findIndex((r) => {
      const l = findLine(groups, r);
      return !!l && !!lineProblem(l, index);
    });
    // Desistiu de uma: continua nas outras que ainda faltam
    if (left >= 0) setEditing({ ...editing, refs, at: left, same: false });
    else closeEditor();
  };
  /** "Igual para todas": o que esta já tem escolhido vai na hora para as outras. */
  function toggleSame() {
    if (!editing || !editingRef || !editingLine) return;
    if (!editing.same && !lineProblem(editingLine, index)) setGroups((gs) => copyChoices(gs, editingRef, editingSame));
    setEditing({ ...editing, same: !editing.same });
  }
  const nextLabel = (() => {
    if (!editing || !editingLine || nextAt === null || lineProblem(editingLine, index)) return undefined;
    const l = findLine(groups, editing.refs[nextAt]);
    return l?.code === editingLine.code ? `Próxima: ${editing.refs[nextAt].number}` : `Próximo: ${l?.name}`;
  })();
  const refId = (r: LineRef) => `${r.number}:${r.key}`;
  const freeLine = free?.number != null && free.key ? lineOf(free.number, free.key) : null;
  const categoryOf = (l: OrderLine) => {
    const e = index.get(l.code);
    return e?.kind === "item" && l.kind === "item" ? (e.category ?? null) : null;
  };

  // ── Enviar ──
  async function send() {
    if (sending) return;
    const toSend = groups.filter((g) => g.lines.length);
    if (!toSend.length) return;
    const bad = pendingRefs(toSend, index);
    if (bad.length) {
      const l = findLine(toSend, bad[0])!;
      fail(bad.length === 1 ? `${bad[0].number} · ${l.name}: ${lineProblem(l, index)}` : `Falta completar ${bad.length} itens antes de enviar.`);
      return completeAll();
    }
    for (const g of toSend) if (stale(g.number)) return fail(staleComandaMessage(openBy.get(g.number)!));
    if (!waiterName) return onNeedName();
    setSending(true);
    setErr("");
    setLostPrint(null);

    const sectors = config.sectors;
    const numbers = toSend.map((g) => g.number).join(", ");
    // Um papel por setor só faz sentido com 2+ comandas e com internet agora
    const useRound = rules.tablePaper === "mesa" && toSend.length > 1 && navigator.onLine;
    if (rules.tablePaper === "mesa" && toSend.length > 1 && !navigator.onLine) addAlert("Sem internet: cada comanda sai no seu papel quando a conexão voltar.");
    const orderIds = toSend.map(() => services.newOrderId());
    const tableLabel = roundTableLabel(tables);
    const allJobs: RoundJob[] = useRound ? roundJobs(toSend, sectors).map((j) => ({ ...j, id: services.newPrintJobId(), comanda: numbers })) : [];
    const printJobIds = allJobs.map((j) => j.id);
    // Papéis só com as comandas que entraram (os ids são os mesmos: setor e ordem)
    const jobsFor = (gs: MesaGroup[]): RoundJob[] => {
      const used = new Map<string, number>();
      return roundJobs(gs, sectors).flatMap((j) => {
        const i = used.get(j.sector) ?? 0;
        used.set(j.sector, i + 1);
        const id = allJobs.filter((x) => x.sector === j.sector)[i]?.id;
        return id ? [{ ...j, id, comanda: gs.map((g) => g.number).join(", ") }] : [];
      });
    };

    const done: { g: MesaGroup; orderId: string; printJobIds: string[] }[] = [];
    const failed: { g: MesaGroup; msg: string }[] = [];
    const queued: MesaGroup[] = [];

    for (let i = 0; i < toSend.length; i++) {
      const g = toSend[i];
      const last = i === toSend.length - 1;
      const round: RoundPrint | undefined = useRound ? { printJobIds, orderIds, tableLabel, jobs: last ? jobsFor([...done.map((d) => d.g), g]) : [] } : undefined;
      const expect = openBy.get(g.number)?.id;
      const input = { number: g.number, table: tableFor(g.number), lines: g.lines, waiterName, sectorOrder: sectors, orderId: orderIds[i], ...(round ? { round } : {}), ...(expect ? { expectComandaId: expect } : {}) };
      const launching = services.launchOrder(input);
      try {
        const r = await withTimeout(launching, SEND_TIMEOUT_MS);
        done.push({ g, orderId: r.orderId, printJobIds: r.printJobIds });
      } catch (e) {
        if (isNetworkError(e, navigator.onLine)) {
          // Sem conexão: esta e as que faltam vão para a fila do aparelho (na ordem; o último leva os papéis)
          const rest = toSend.slice(i);
          const base = Date.now();
          try {
            rest.forEach((gj, j) => {
              const k = i + j;
              const lastJ = k === toSend.length - 1;
              const roundJ: RoundPrint | undefined = useRound ? { printJobIds, orderIds, tableLabel, jobs: lastJ ? jobsFor([...done.map((d) => d.g), ...rest]) : [] } : undefined;
              const expectJ = openBy.get(gj.number)?.id;
              const item: QueuedOrder = { id: orderIds[k], uid, number: gj.number, table: tableFor(gj.number), lines: gj.lines, waiterName, sectorOrder: sectors, totalCents: orderTotalCents(gj.lines), queuedAt: base + j, error: null, ...(roundJ ? { round: roundJ } : {}), ...(expectJ ? { expectComandaId: expectJ } : {}) };
              setQueue((l) => enqueue(l, item));
            });
            queued.push(...rest);
          } catch (full) {
            for (const gj of rest) if (!queued.includes(gj)) failed.push({ g: gj, msg: full instanceof Error ? full.message : "Não deu para guardar o pedido." });
          }
          // Se o envio demorado chegar depois, sai da fila na hora
          launching.then(
            (result) => {
              setQueue((l) => dequeue(l, orderIds[i]));
              emitFlushed({ item: { id: orderIds[i], uid, number: g.number, table: tableFor(g.number), lines: g.lines, waiterName, sectorOrder: sectors, totalCents: orderTotalCents(g.lines), queuedAt: Date.now(), error: null }, result });
            },
            () => {},
          );
          break;
        }
        console.error("Erro ao lançar o pedido da mesa:", e);
        failed.push({ g, msg: sendErrorMessage(e) });
        // Era o último (levava os papéis): os papéis saem por um pedido que entrou
        if (useRound && last && done.length) {
          const jobs = jobsFor(done.map((d) => d.g));
          try {
            await services.createRoundJobs({ orderId: done[0].orderId, table: tables[0], tableLabel, waiterName, jobs });
          } catch (e2) {
            console.error("Erro ao imprimir a mesa:", e2);
            setLostPrint({ orderId: done[0].orderId, jobs });
          }
        }
      }
    }

    const gone = new Set([...done.map((d) => d.g.number), ...queued.map((g) => g.number)]);
    setGroups((gs) => gs.map((g) => (gone.has(g.number) ? { ...g, lines: [] } : g)));
    // A tela pode ter sido fechada durante o envio: o rascunho já sai sem o que foi (senão volta e sai de novo)
    const left = groups.map((g) => (gone.has(g.number) ? { ...g, lines: [] } : g));
    if (left.some((g) => g.lines.length)) writeMesaDraft(window.localStorage, uid, { tables, groups: left, savedAt: Date.now() });
    else clearMesaDraft(window.localStorage, uid);
    setSending(false);
    setReview(false);

    onLaunched([...done.map((d) => d.g), ...queued].map((g) => ({ number: g.number, table: tableFor(g.number) })));
    if (done.length) {
      const sentLines = done.flatMap((d) => d.g.lines);
      const ids = useRound ? printJobIds : done.flatMap((d) => d.printJobIds);
      onSent({
        number: done[0].g.number,
        table: tables[0],
        label: `${mesaLower} · ${done.length === 1 ? "comanda" : "comandas"} ${done.map((d) => d.g.number).join(", ")}`,
        totalCents: done.reduce((s, d) => s + orderTotalCents(d.g.lines), 0),
        printJobIds: ids,
        unprinted: unprintedItems(sentLines),
        printWarning: printWarningFor([...new Set(sentLines.flatMap((l) => (l.kind === "item" ? [l.sector ?? ""] : l.parts.map((p) => p.sector ?? ""))))]),
      });
    }
    if (failed.length) {
      fail(failed.map((f) => `Comanda ${f.g.number}: ${f.msg}`).join(" · "));
      return;
    }
    buzz("send", vib);
    if (queued.length && !done.length) addAlert("Sem internet: a mesa ficou guardada no aparelho e sai sozinha quando a conexão voltar.");
    onExit();
  }

  async function retryLostPrint() {
    if (!lostPrint) return;
    try {
      await services.createRoundJobs({ orderId: lostPrint.orderId, table: tables[0], tableLabel: roundTableLabel(tables), waiterName, jobs: lostPrint.jobs });
      setLostPrint(null);
      addAlert("Papéis da mesa enviados para a impressora.");
    } catch (e) {
      console.error("Erro ao imprimir a mesa:", e);
      addAlert("Ainda não deu. Confira a internet e tente de novo.");
    }
  }

  // ── Atalhos ──
  const bare = !editingLine && !free && !picker && !review && !moving;
  useShortcut("lancar.enviar", () => void send(), !sending);
  useShortcut("lancar.todas", toggleAll, bare);
  useShortcut("lancar.busca", () => searchInput.current?.focus(), bare);
  useShortcut("lancar.trocar", leave, bare && !sending);
  useShortcut("lancar.avulso", () => openFree("avulso"), bare && canAvulso);
  useShortcut("lancar.obs", () => openFree("obs"), bare);
  const keys = { todas: useShortcutLabel("lancar.todas"), send: useShortcutLabel("lancar.enviar") };

  // ── A mesa mudou de lugar ──
  const hereNow = (openList ?? []).filter((c) => tables.includes(c.table) && !stale(c.number));
  async function moveMesa(plan: Extract<MesaMovePlan, { ok: true }>, notice: string[]) {
    if (!services.setComandaTable) return;
    const r = await runMoves(plan.moves, services.setComandaTable);
    setMoving(false);
    if (r.failed.length) {
      console.error("Erro ao mudar a mesa de lugar:", r.error);
      addAlert(moveFailText(r));
    }
    if (!r.done.length) return;
    // Alguma ficou para trás: a tela continua onde está
    if (!r.failed.length) onMoved(r.done[0].to);
    let text = plan.message;
    if (notice.length && services.sendNotice)
      try {
        await services.sendNotice(moveNotice(plan.from, r.done[0].to, r.done.map((m) => m.number)), notice);
        text = `${plan.message} Aviso enviado para ${notice.join(" e ")}.`;
      } catch (e) {
        console.error("Erro ao imprimir o aviso da mudança:", e);
        text = `${plan.message} O aviso não foi para a impressora.`;
      }
    if (!r.failed.length) addAlert(text);
  }

  // ── Peças da tela ──
  const allOn = groups.length > 0 && groups.filter((g) => !stale(g.number)).every((g) => selected.includes(g.number));
  const chipNote = (n: number) => {
    const c = openBy.get(n);
    if (!openList) return "…";
    if (!c) return multi ? `nova · mesa ${tables[0]}` : "nova";
    if (isFromPreviousDay(c, Date.now())) return "dia anterior";
    if (!tables.includes(c.table)) return `era mesa ${c.table}`;
    const has = c.orderCount === 0 ? "sem pedido" : formatBRL(c.totalCents);
    return multi ? `mesa ${c.table} · ${has}` : has;
  };

  const unfinishedCount = pendingRefs(withLines, index).length;
  const unfinished = unfinishedCount > 0;
  const groupList = (
    <div className="flex flex-col gap-4">
      {cleared && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-primary-gold/10 px-3 py-2 text-[13px] text-primary-gold/90">
          <span className="min-w-0 flex-1">{cleared.text}: os itens não enviados saíram.</span>
          <button
            type="button"
            onClick={() => {
              setGroups(cleared.before);
              setCleared(null);
            }}
            className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-[13px] font-semibold text-primary-gold/85 hover:text-primary-gold"
          >
            Desfazer
          </button>
        </div>
      )}
      {removed && (
        <RemovedNote
          name={`${removed.line.name} (${removed.number})`}
          onUndo={() => {
            setGroups((gs) => gs.map((g) => (g.number === removed.number ? { ...g, lines: putBack(g.lines, removed) } : g)));
            setRemoved(null);
          }}
        />
      )}
      {unfinished && (
        <button
          type="button"
          onClick={completeAll}
          disabled={sending}
          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-orange-300/45 bg-orange-300/[0.08] px-3 py-2 text-left text-sm font-semibold text-orange-200 transition-colors hover:border-orange-300 disabled:opacity-50"
        >
          <LuTriangleAlert size={16} className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{unfinishedCount === 1 ? "Completar 1 item" : `Completar ${unfinishedCount} itens, um por um`}</span>
          <LuArrowRight size={16} className="shrink-0" aria-hidden />
        </button>
      )}
      {withLines.length === 0 && <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/80">Marque as comandas e toque nos itens do cardápio.</p>}
      {withLines.length > 1 && (
        <button
          type="button"
          onClick={() => clearLines(null)}
          disabled={sending}
          className="flex h-9 cursor-pointer items-center justify-center gap-1.5 self-end rounded-lg px-2.5 text-[13px] font-semibold text-primary-gold/80 transition-colors hover:bg-invalid-color/10 hover:text-invalid-color disabled:opacity-50"
        >
          <LuEraser size={13} aria-hidden /> Esvaziar tudo
        </button>
      )}
      {withLines.map((g) => (
        <section key={g.number} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 border-b border-primary-gold/10 pb-1">
            <h3 className="text-base font-bold text-primary-gold">
              <span className="font-mono">{g.number}</span>
              {multi && <span className="ml-1.5 text-[13px] font-normal text-primary-gold/80">mesa {tableFor(g.number)}</span>}
            </h3>
            <span className="ml-auto text-[13px] text-primary-gold/80 tabular-nums">
              {itemCount(g.lines)} {itemCount(g.lines) === 1 ? "item" : "itens"} · {formatBRL(orderTotalCents(g.lines))}
            </span>
            <button
              type="button"
              onClick={() => clearLines(g.number)}
              disabled={sending}
              aria-label={`Esvaziar a comanda ${g.number} (tira o que não foi enviado)`}
              title="Tira o que não foi enviado"
              className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] text-primary-gold/80 transition-colors hover:bg-invalid-color/10 hover:text-invalid-color disabled:opacity-50"
            >
              <LuEraser size={12} aria-hidden /> Esvaziar
            </button>
          </div>
          <ComandaLines lines={g.lines} index={index} onEdit={(key) => editLine(g.number, key)} onQty={(key, qty) => setQty(g.number, key, qty)} disabled={sending} />
        </section>
      ))}
    </div>
  );

  const sendButton = (full?: boolean) => (
    <button
      type="button"
      onClick={() => void send()}
      disabled={sending || !withLines.length}
      title={`Enviar (${keys.send})`}
      className={`flex h-12 cursor-pointer whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50 ${full ? "w-full" : ""}`}
    >
      <LuSend size={17} />
      {sending ? "Enviando…" : full && withLines.length ? `Enviar ${withLines.length === 1 ? "1 comanda" : `${withLines.length} comandas`} · ${formatBRL(total)}` : "Enviar"}
    </button>
  );

  const errBox = (err || lostPrint) && (
    <div role="alert" className="flex flex-col gap-1.5 rounded-lg border border-invalid-color/30 bg-invalid-color/10 px-3 py-2 text-[13px] text-invalid-color">
      {err && <span>{err}</span>}
      {lostPrint && (
        <span className="flex flex-wrap items-center gap-2">
          Os pedidos entraram, mas os papéis da mesa não saíram.
          <button type="button" onClick={() => void retryLostPrint()} className="h-8 cursor-pointer rounded-lg border border-invalid-color/40 px-2.5 font-semibold hover:bg-invalid-color/10">
            Imprimir de novo
          </button>
        </span>
      )}
    </div>
  );

  return (
    <>
      {/* Mesa e comandas */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-primary-gold/20 bg-secondary-black/60 p-3 max-md:contents">
        <div className={`flex items-center gap-2 ${PHONE_BAR}`}>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-gold/80">{multi ? "Mesas juntas" : "Mesa"}</span>
            <span className="font-mono text-2xl font-bold leading-tight text-primary-gold max-md:truncate max-md:text-xl">{tables.join(" + ")}</span>
          </span>
          {services.setComandaTable && hereNow.length > 0 && (
            <button
              type="button"
              onClick={() => setMoving(true)}
              title="A mesa mudou de lugar: todas as comandas passam para a mesa nova"
              aria-label="Mudar a mesa de lugar"
              disabled={sending}
              className="flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 text-[13px] font-semibold text-primary-gold/85 hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-50"
            >
              <LuArrowRightLeft size={15} aria-hidden /> <span className="hidden sm:inline">Mudar de mesa</span>
            </button>
          )}
          <button
            type="button"
            onClick={leave}
            disabled={sending}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 text-[13px] font-semibold text-primary-gold/85 hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-50"
          >
            <LuArrowLeft size={15} aria-hidden /> Voltar
          </button>
          {help && <span className="hidden lg:block">{help}</span>}
        </div>

        <div className="flex flex-col gap-2.5 max-md:rounded-2xl max-md:border max-md:border-primary-gold/20 max-md:bg-secondary-black/60 max-md:p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-primary-gold/80" id="mesa-para-quem">
            Para quem {sel.length ? <strong className="text-primary-gold">· {sel.length === 1 ? `comanda ${sel[0]}` : `${sel.length} comandas`}</strong> : <span className="text-orange-200/85">· toque nas comandas</span>}
          </span>
          {groups.length > 1 && (
            <button
              type="button"
              onClick={toggleAll}
              aria-pressed={allOn}
              title={`Marcar ou desmarcar todas (${keys.todas})`}
              className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
                allOn ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/35 text-primary-gold/80 hover:border-primary-gold"
              }`}
            >
              {allOn && <LuCheck size={13} strokeWidth={3} />} Todas
            </button>
          )}
        </div>

        <ul role="group" aria-labelledby="mesa-para-quem" className="flex flex-wrap gap-2">
          {groups.map((g) => {
            const on = selected.includes(g.number) && !stale(g.number);
            const pending = itemCount(g.lines);
            const removable = !g.lines.length && !inTables(openBy.get(g.number)?.table);
            return (
              <li key={g.number} className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => toggle(g.number)}
                  aria-pressed={on}
                  disabled={sending}
                  className={`relative flex min-h-12 min-w-[4.75rem] cursor-pointer flex-col items-start justify-center px-3 py-1 text-left transition-colors disabled:opacity-50 ${removable ? "rounded-l-xl" : "rounded-xl"} border ${
                    stale(g.number)
                      ? "border-invalid-color/30 text-invalid-color/70"
                      : on
                        ? "border-primary-gold bg-primary-gold/15 text-primary-gold shadow-[0_0_0_1px_rgba(230,197,107,0.35)]"
                        : "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50"
                  }`}
                >
                  <span className="flex items-center gap-1 font-mono text-base font-bold leading-tight">
                    {on && <LuCheck size={13} strokeWidth={3} aria-hidden />}
                    {g.number}
                  </span>
                  <span className="text-[13px] leading-tight opacity-75">{chipNote(g.number)}</span>
                  {pending > 0 && (
                    <span aria-label={`${pending} para enviar`} className="absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-gold px-1 text-xs font-bold text-primary-black tabular-nums">
                      {pending}
                    </span>
                  )}
                </button>
                {removable && (
                  <button
                    type="button"
                    onClick={() => removeComanda(g.number)}
                    aria-label={`Tirar a comanda ${g.number} da mesa`}
                    className="flex w-8 cursor-pointer items-center justify-center rounded-r-xl border border-l-0 border-primary-gold/20 text-primary-gold/80 hover:text-invalid-color"
                  >
                    <LuX size={13} />
                  </button>
                )}
              </li>
            );
          })}
          {groups.length < MAX_MESA_COMANDAS && (
            <li>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addComanda();
                }}
                className="flex h-12 items-center rounded-xl border border-dashed border-primary-gold/30 focus-within:border-primary-gold"
              >
                <LuPlus size={14} className="ml-2.5 shrink-0 text-primary-gold/80" aria-hidden />
                <input
                  ref={addInput}
                  value={adding}
                  onChange={(e) => {
                    setAdding(e.target.value.replace(/\D/g, "").slice(0, 5));
                    setAddErr("");
                  }}
                  inputMode="numeric"
                  enterKeyHint="done"
                  autoComplete="off"
                  placeholder="comanda"
                  aria-label="Pôr outra comanda na mesa (número e Enter)"
                  disabled={sending}
                  className="h-full w-[5.5rem] bg-transparent px-1.5 font-mono text-base text-primary-gold outline-none placeholder:font-sans placeholder:text-sm placeholder:text-primary-gold/55"
                />
                {adding && (
                  <button type="submit" className="mr-1 h-9 cursor-pointer rounded-lg bg-primary-gold px-2.5 text-[13px] font-bold text-primary-black">
                    OK
                  </button>
                )}
              </form>
            </li>
          )}
        </ul>
        {addErr && (
          <span role="alert" className="text-[13px] text-orange-300">
            {addErr}
          </span>
        )}
        {waiting && !alone && openList && (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-orange-300/40 bg-orange-300/[0.07] py-1.5 pl-3 pr-1.5 text-[13px] text-orange-100">
            <span className="min-w-0 flex-1 leading-snug">
              <strong className="font-semibold">{heldName(waiting)}</strong> espera: {groups.length ? "marque para quem é." : "ponha o número da comanda."}
            </span>
            {groups.length > 0 && (
              <button type="button" onClick={launchWaiting} disabled={!sel.length} className="h-10 shrink-0 cursor-pointer rounded-lg bg-orange-300 px-3.5 text-sm font-bold text-primary-black hover:brightness-105 disabled:cursor-default disabled:opacity-40">
                Pôr
              </button>
            )}
            <button type="button" onClick={() => setWaiting(null)} aria-label={`Desistir de ${heldName(waiting)}`} className="flex h-10 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-orange-100/80 hover:text-orange-100">
              <LuX size={15} />
            </button>
          </div>
        )}
        {openList && groups.length === 0 && <span className="text-[13px] text-primary-gold/80">Nenhuma comanda aberta {multi ? "nestas mesas" : "nesta mesa"}. Ponha o número de cada pessoa em &quot;comanda&quot;.</span>}
        </div>
      </div>

      {/* Cardápio + conferência (lado a lado no computador) */}
      <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <MenuBrowser
          ref={searchInput}
          menu={menu}
          counts={counts}
          onAddItem={(e) => addItem(e)}
          onAddCombo={(c) => addCombo(c)}
          onAddHalf={addHalfStart}
          onSubmitSearch={submitSearch}
          halfPreview={(a, b) => {
            const pair = resolveHalf(index, a, b);
            return typeof pair === "string" ? { ok: false, error: pair } : { ok: true, name: halfName(pair.entry, pair.partner) };
          }}
          onSubmitHalf={addHalfPizza}
          onEscape={() => addInput.current?.focus()}
          disabled={sending}
          favorites={favorites}
          info={info}
          vibrate={vib}
          actions={
            <>
              {canAvulso && (
                <button
                  type="button"
                  onClick={() => openFree("avulso")}
                  disabled={sending}
                  className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-primary-gold/30 px-3.5 text-sm whitespace-nowrap text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-50"
                >
                  <LuPlus size={14} /> Avulso
                </button>
              )}
              <button
                type="button"
                onClick={() => openFree("obs")}
                disabled={sending}
                className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-sky-300/30 px-3.5 text-sm whitespace-nowrap text-sky-200/75 transition-colors hover:border-sky-300/60 hover:text-sky-100 disabled:opacity-50"
              >
                <LuMessageSquareText size={14} /> Observação
              </button>
            </>
          }
        />
        <aside className="hidden lg:block">
          <div className="sticky top-2 flex max-h-[calc(100dvh-1rem)] flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-primary-gold/80">{mesaName}</h2>
              <span className="text-[13px] text-primary-gold/80">
                {count} {count === 1 ? "item" : "itens"}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{groupList}</div>
            {errBox}
            {sendButton(true)}
          </div>
        </aside>
      </div>

      {/* Celular: a mesa no pé da tela */}
      <div aria-hidden className={`shrink-0 md:hidden ${toast ? "h-36" : "h-24"}`} />
      <div className="sticky bottom-0 z-30 -mx-3 mt-auto border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur max-md:fixed max-md:inset-x-0 max-md:mx-0 sm:max-md:mx-0 sm:-mx-6 sm:px-6 lg:hidden" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
        {toast && (
          <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-primary-gold/10 px-3 py-2 text-[13px] text-primary-gold/90">
            <span className="min-w-0 flex-1 truncate">✓ {toast.text}</span>
            <button type="button" onClick={() => (setGroups(toast.before), setToast(null))} className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-[13px] text-primary-gold/80 hover:text-primary-gold">
              Desfazer
            </button>
          </div>
        )}
        {(err || lostPrint) && !review && <div className="mb-2">{errBox}</div>}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReview(true)}
            disabled={!withLines.length}
            className="flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-primary-gold/25 px-3 text-left disabled:cursor-default disabled:opacity-60"
          >
            <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-primary-gold/15 px-1.5 text-sm font-bold text-primary-gold tabular-nums">{count}</span>
            <span className="flex min-w-0 flex-col leading-tight">
              {unfinished ? <span className="truncate text-[13px] font-semibold text-orange-300">Falta completar</span> : <span className="truncate text-[13px] text-primary-gold/80">{withLines.length ? `Conferir · ${withLines.length === 1 ? "1 comanda" : `${withLines.length} comandas`}` : "Nada para enviar"}</span>}
              <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(total)}</span>
            </span>
            {withLines.length > 0 && <LuChevronUp size={16} className="ml-auto shrink-0 text-primary-gold/80" />}
          </button>
          {sendButton()}
        </div>
      </div>

      {/* Toast no computador */}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-2 rounded-xl border border-primary-gold/25 bg-[#17130f] px-4 py-2.5 text-sm text-primary-gold/90 shadow-lg lg:flex">
          ✓ {toast.text}
          <button type="button" onClick={() => (setGroups(toast.before), setToast(null))} className="cursor-pointer px-1 text-[13px] text-primary-gold/80 hover:text-primary-gold">
            Desfazer
          </button>
        </div>
      )}

      {/* ── Gavetas ── */}
      {review && !editingLine && !free && (
        <BottomSheet
          tall
          title={mesaName}
          subtitle={`${withLines.length === 1 ? "1 comanda" : `${withLines.length} comandas`} · ${count} ${count === 1 ? "item" : "itens"}`}
          onClose={() => setReview(false)}
          footer={
            <div className="flex flex-col gap-2">
              {errBox}
              {sendButton(true)}
            </div>
          }
        >
          {groupList}
        </BottomSheet>
      )}

      {moving && hereNow.length > 0 && (
        <MesaMoveSheet comandas={hereNow} open={openList ?? []} sectors={services.sendNotice ? config.sectors : []} onMove={moveMesa} onClose={() => setMoving(false)} />
      )}

      {editing && editingRef && editingLine && (
        <LineEditor
          line={editingLine}
          index={index}
          justAdded={editing.justAdded}
          quickNotes={quickNotesFor(rules.quickNotes, categoryOf(editingLine))}
          onChange={changeEditing}
          onRemove={dropEditing}
          onClose={closeEditor}
          onDone={editorDone}
          next={nextLabel}
          mesa={{
            // Só as comandas com este item; os outros itens que faltam vêm depois, pelo botão de baixo
            tabs: editingSame.flatMap((r) => {
              const l = findLine(groups, r);
              if (!l) return [];
              const p = lineProblem(l, index);
              return [{ id: refId(r), number: r.number, name: l.name, note: p ? (/^Escolha o acomp/.test(p) ? "falta escolher" : p.replace(/\.$/, "")) : l.side || (l.half ? l.half.names.join(" + ") : "") || (l.qty > 1 ? `${l.qty}x` : "completo"), done: !p, current: r === editingRef }];
            }),
            left: editing.refs.filter((r) => {
              const l = findLine(groups, r);
              return !!l && !!lineProblem(l, index);
            }).length,
            // Tocar numa comanda: passa a ser só ela
            onPick: (id) => setEditing({ ...editing, at: editing.refs.findIndex((r) => refId(r) === id), same: false }),
            same: editingSame.length > 1 ? { count: editingSame.length, on: editing.same, onToggle: toggleSame } : null,
          }}
          moveTargets={editing.justAdded || editing.same ? [] : groups.map((g) => g.number).filter((n) => n !== editingRef.number && !stale(n))}
          onMove={(to) => {
            setGroups((gs) => moveLine(gs, editingRef.number, editingRef.key, to));
            setEditing(null);
            addAlert(`Passou para a comanda ${to}.`);
          }}
        />
      )}

      {free && (free.key === null || freeLine) && (
        <FreeLineSheet
          key={free.key ?? "novo"}
          tag={free.tag}
          line={freeLine}
          sectors={config.sectors}
          onSave={(l) => {
            if (free.number !== null && freeLine) setLine(free.number, l);
            else {
              const before = groups;
              // Cada marcada com a sua cópia (chaves diferentes)
              setGroups(addToSelected(groups, sel, (ls) => [...ls, { ...l, key: `${l.key}${ls.length}${Math.random().toString(36).slice(2, 6)}` }]));
              added(l.tag === "obs" ? `Observação ${who(sel)}` : `+${l.qty} ${l.name} (avulso) ${who(sel)}`, before);
            }
            setFree(null);
          }}
          onRemove={() => {
            if (free.number !== null && free.key) dropLine(free.number, free.key);
            setFree(null);
          }}
          onClose={() => setFree(null)}
        />
      )}

      {picker && (
        <ComboPicker
          key={picker.combo.code}
          combo={picker.combo}
          qty={picker.qty * sel.length}
          note={who(sel)}
          onConfirm={(picks) => {
            const { combo, qty } = picker;
            setPicker(null);
            addCombo(combo, picks, qty);
          }}
          onCancel={() => setPicker(null)}
        />
      )}
    </>
  );
}
