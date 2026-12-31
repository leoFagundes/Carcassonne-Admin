"use client";

/**
 * Lançar pedidos (garçons), feito para o celular e completo no teclado:
 *   0. OK com o campo vazio: só o cardápio, para olhar ou mostrar ao cliente.
 *      Tocar num item pergunta a comanda ou a mesa, e o item entra sozinho.
 *   1. "1001,5" (comanda, mesa) → Enter. Só abre o cardápio depois de conferir
 *      a comanda: nova sem mesa (ou de dia anterior) fica no campo, com o aviso.
 *   2. Toca nos itens do cardápio (categorias) ou busca por nome/código.
 *      Item com acompanhamento ou extras abre os detalhes na hora; os outros
 *      entram direto (com "Desfazer" e "Detalhes").
 *   3. Confere a comanda (tocar num item muda ou tira) e Envia (Ctrl+Enter).
 * Atalhos (dá para trocar; "?" mostra todos): ver @/pedidos/shortcuts.
 * Cada item sai na impressora do seu setor (ou em nenhuma: "Não imprimir").
 * Consultar (Shift+Enter no número): a comanda só para ler, com a prévia da conta.
 * Rascunho: os itens ainda não enviados ficam guardados no aparelho; se a tela
 * recarregar sem querer, a comanda volta como estava (enviar ou limpar apaga).
 * Voltar (botão, Alt+C ou o "voltar" do celular): da comanda para o começo. Com
 * itens não enviados, eles esperam ali num aviso (continuar ou descartar).
 * Dividir conta (dividir/divideScreen.tsx): dividir e receber na mesa, numa tela própria.
 * Comandas recentes (cada conta liga em Meus favoritos): uma linha embaixo do campo.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft, LuBookOpen, LuChevronUp, LuHistory, LuMessageSquareText, LuPlus, LuReceiptText, LuSearch, LuSend, LuSmartphone, LuStar, LuTicket, LuTrash2 } from "react-icons/lu";
import { favoriteEntries, toggleFavorite } from "@/pedidos/favorites";
import { buildInfoIndex } from "@/pedidos/itemDetail";
import AdminNameEditor from "@/components/adminNameEditor";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_PEDIDOS_CONFIG, type PedidosConfig } from "@/pedidos/config";
import {
  addEntry,
  buildLaunchIndex,
  buildLaunchMenu,
  comandaKey,
  itemCount,
  lineFromEntry,
  lineProblem,
  MAX_ORDER_LINES,
  orderTotalCents,
  parseComandaInput,
  resolveTable,
  tableChoice,
  slotNeedsPick,
  type Comanda,
  type LaunchCombo,
  type LaunchEntry,
  type LaunchItem,
  type ComandaOrder,
  type LineTag,
  type OrderLine,
  unprintedItems, splitBySector, unavailableWord, liveLines } from "@/pedidos/orders";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { formatBRL } from "@/rental/money";
import AdminRepository from "@/services/repositories/AdminRepository";
import { type openEmptyComanda, TREINO, type launchOrder, type newOrderId, type orderExists, type setComandaName, type subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import { dequeue, enqueue, isNetworkError, SEND_TIMEOUT_MS, sendErrorMessage, withTimeout, type QueuedOrder } from "@/pedidos/sendQueue";
import type { loadSaleCatalog, subscribeExtras, subscribePedidosConfig, subscribeSoldOutItems } from "@/services/repositories/SaleCatalogRepository";
import type { InternalItem } from "@/pedidos/extras";
import { addHalf, halfName, halfPendingLine, resolveHalf } from "@/pedidos/halfPizza";
import { heldName, type HeldLaunch } from "@/pedidos/heldLaunch";
import { repeatOrder } from "@/pedidos/quick";
import { bumpRecents, readRecents, writeRecents, type RecentComanda } from "@/pedidos/recentComandas";
import { useBackToClose } from "@/components/useBackToClose";
import { clearDraft, clearMesaDraft, linesSig, readDraft, readMesaDraft, resendOrderId, writeDraft, type LaunchDraft } from "@/pedidos/launchDraft";
import { DEFAULT_CLOSING_RULES, quickNotesFor, type ClosingRules } from "@/pedidos/closingRules";
import { activeSoldOut, type SoldOutDoc } from "@/pedidos/soldOutItems";
import CustomerNameField from "../pedidos/customerNameField";
import { parseMesaInput, parseTablesInput, type MesaGroup } from "@/pedidos/tableLaunch";
import { buzz } from "@/pedidos/vibrate";
import MesaScreen, { type MesaServices } from "./mesaScreen";
import PrintStatusPill, { usePrintStatus, type PrintStatusServices } from "../pedidos/printStatusPill";
import HandOutSheet from "../pedidos/handOutSheet";
import ShortcutsHelp, { useShortcut, useShortcutLabel } from "../pedidos/shortcuts";
import { sectorWarning } from "@/pedidos/printStatus";
import type { subscribeSideDishes } from "@/services/repositories/SideDishRepository";
import type { SideDish } from "@/utils/sideDishes";
import BottomSheet from "./bottomSheet";
import ComandaLines from "./comandaLines";
import ComboPicker from "./comboPicker";
import ComandaLookup, { type LookupServices } from "./comandaLookup";
import FreeLineSheet from "./freeLineSheet";
import { isFromPreviousDay, staleComandaMessage } from "@/pedidos/workday";
import LineEditor from "./lineEditor";
import RemovedNote, { putBack, type Removed } from "./removedNote";
import { CarryAsk, UnsentCard } from "./unsentCards";
import MenuBrowser from "./menuBrowser";
import { PHONE_BAR, PHONE_FULL } from "./phoneBar";
import SentStatus, { type SentOrder } from "./sentStatus";
import SendQueuePanel from "./sendQueuePanel";
import TableMoveAsk from "./tableMoveAsk";
import FavoritesSheet from "./favoritesSheet";
import OpenListSheet from "./openListSheet";
import DivideButton from "./dividir/divideButton";
import DivideScreen, { type DivideServices, type DivideStartWith } from "./dividir/divideScreen";
import { getStore } from "./dividir/divideStore";
import { emitFlushed, onFlushed, setQueue, useOnline, useSendQueue } from "./sendQueueStore";

type Target = { number: number; table: number | null };
type Catalog = Awaited<ReturnType<typeof loadSaleCatalog>>;

/** O que a tela usa do banco (a página passa o de verdade). */
export type LancarServices = LookupServices & MesaServices & DivideServices & {
  /** "Acabou hoje" (Ao vivo → Em falta). */
  subscribeSoldOutItems: typeof subscribeSoldOutItems;
  loadSaleCatalog: typeof loadSaleCatalog;
  subscribePedidosConfig: typeof subscribePedidosConfig;
  subscribeAgents: PrintStatusServices["subscribeAgents"];
  /** Acompanhamentos (em falta). */
  subscribeSideDishes: typeof subscribeSideDishes;
  /** Itens internos (fora do cardápio). */
  subscribeExtras: typeof subscribeExtras;
  subscribeOpenComanda: typeof subscribeOpenComanda;
  launchOrder: typeof launchOrder;
  /** Nome do cliente numa comanda já aberta (Regras → Nome do cliente). */
  setComandaName: typeof setComandaName;
  /** Entregar comandas (Regras → Entrega de comandas). */
  openEmptyComanda?: typeof openEmptyComanda;
  /** Id do pedido escolhido antes de enviar (sem internet, a fila reenvia com o mesmo). */
  newOrderId: typeof newOrderId;
  /** O pedido já está no banco? (rascunho de um envio que não respondeu antes de a tela fechar) */
  orderExists?: typeof orderExists;
  /** Versão do programa de impressão publicada (aviso de atualizar no selo). */
  latestAgentVersion?: () => Promise<string | null>;
  /** Favoritos do Lançar da conta logada. */
  setLaunchFavorites: typeof AdminRepository.setLaunchFavorites;
  /** Comandas recentes ligadas ou não, na conta logada. */
  setLaunchRecents: typeof AdminRepository.setLaunchRecents;
};

/** Item que pede detalhes na hora de lançar (acompanhamento para escolher ou extras). */
const wantsDetails = (e: LaunchItem) => e.sides.length > 0 || e.addons.length > 0;

const mesaTitle = (tables: number[]) => (tables.length > 1 ? `Mesas ${tables.join(" + ")}` : `Mesa ${tables[0]}`);

export default function LancarScreen({ services }: { services: LancarServices }) {
  const { loadSaleCatalog, subscribePedidosConfig, subscribeOpenComanda, launchOrder, newOrderId, setComandaName } = services;
  const { addAlert } = useAlert();
  const { uid, me, can } = usePermissions();
  /** Item fora do cardápio, com preço digitado: só com a permissão (Usuários → Perfis). */
  const canAvulso = can("pedidos.avulso");

  // ── Cardápio de vendas e setores ──
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [config, setConfig] = useState<PedidosConfig>(DEFAULT_PEDIDOS_CONFIG);
  const [sideCatalog, setSideCatalog] = useState<SideDish[]>([]);
  const [extras, setExtras] = useState<InternalItem[]>([]);
  const [soldOutDoc, setSoldOutDoc] = useState<SoldOutDoc>({ day: "", items: [] });
  const soldOutItems = useMemo(() => activeSoldOut(soldOutDoc, Date.now()), [soldOutDoc]);
  const index = useMemo(
    () => (catalog ? buildLaunchIndex(catalog, config, sideCatalog, extras, soldOutItems) : new Map<number, LaunchEntry>()),
    [catalog, config, sideCatalog, extras, soldOutItems],
  );
  // Regras do Pedidos (observações rápidas, vibração, papel da mesa)
  const [rules, setRules] = useState<ClosingRules>(DEFAULT_CLOSING_RULES);
  const vib = rules.vibrate;
  const print = usePrintStatus(services.subscribeAgents, config.sectors, services.latestAgentVersion);
  const menu = useMemo(() => (catalog ? buildLaunchMenu(catalog, index, catalog.categories, config.itemOrder) : { categories: [], combos: [] }), [catalog, index, config.itemOrder]);
  // Foto e descrição dos itens (segurar um item no cardápio abre o card)
  const info = useMemo(() => (catalog ? buildInfoIndex(catalog) : undefined), [catalog]);

  // ── Favoritos da conta (estrela no canto; o gerente liga em Regras → Lançar) ──
  const [showFavs, setShowFavs] = useState(false);
  // Enquanto a gaveta está aberta, a lista mostra cada toque na hora (o banco confirma depois)
  const [favDraft, setFavDraft] = useState<string[] | null>(null);
  const favKeys = favDraft ?? me.launchFavorites;
  const favMenu = useMemo(() => (rules.favorites ? favoriteEntries(menu, me.launchFavorites) : undefined), [rules.favorites, menu, me.launchFavorites]);
  function toggleFav(key: string) {
    if (!uid) return;
    const next = toggleFavorite(favKeys, key);
    if (next === favKeys) return;
    setFavDraft(next);
    services.setLaunchFavorites(uid, next).catch((e) => {
      console.error("Erro ao salvar os favoritos:", e);
      setFavDraft(null);
      addAlert("Não deu para salvar os favoritos. Confira a internet e tente de novo.");
    });
  }

  // ── Comandas recentes (a conta liga em Meus favoritos; a lista fica no aparelho) ──
  const [recentsDraft, setRecentsDraft] = useState<boolean | null>(null);
  const recentsOn = recentsDraft ?? me.launchRecents;
  const [recents, setRecents] = useState<RecentComanda[]>([]);
  useEffect(() => {
    if (uid) setRecents(readRecents(window.localStorage, uid, Date.now()));
  }, [uid]);
  // Guarda mesmo desligada: ao ligar, já mostra as deste turno
  const addRecents = (sentNow: { number: number; table: number }[]) => {
    if (!uid) return;
    const next = bumpRecents(readRecents(window.localStorage, uid, Date.now()), sentNow, Date.now());
    writeRecents(window.localStorage, uid, next);
    setRecents(next);
  };
  function toggleRecents(on: boolean) {
    if (!uid) return;
    setRecentsDraft(on);
    services.setLaunchRecents(uid, on).catch((e) => {
      console.error("Erro ao salvar as comandas recentes:", e);
      setRecentsDraft(null);
      addAlert("Não deu para salvar. Confira a internet e tente de novo.");
    });
  }

  const loadCatalog = useCallback(() => {
    setCatalogFailed(false);
    loadSaleCatalog()
      .then(setCatalog)
      .catch((e) => {
        console.error("Erro ao ler o cardápio de vendas:", e);
        setCatalogFailed(true);
      });
  }, [loadSaleCatalog]);
  useEffect(loadCatalog, [loadCatalog]);
  // Voltou para a tela (celular desbloqueado, outra aba): preços e itens novos
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && loadCatalog();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadCatalog]);
  useEffect(
    () =>
      subscribePedidosConfig(setConfig, (e) => {
        console.error("Erro ao ler os setores:", e);
      }),
    [subscribePedidosConfig],
  );
  // Em falta muda no meio do movimento (Cardápio ou Ao vivo → Em falta): ao vivo
  useEffect(
    () =>
      services.subscribeSideDishes(setSideCatalog, (e) => {
        console.warn("Acompanhamentos (em falta) indisponíveis:", e.message);
        setSideCatalog([]);
      }),
    [services],
  );
  useEffect(
    () =>
      services.subscribeClosingRules(setRules, (e) => {
        console.warn("Regras do Pedidos indisponíveis:", e.message);
      }),
    [services],
  );
  useEffect(
    () =>
      services.subscribeSoldOutItems(setSoldOutDoc, (e) => {
        console.warn("Itens em falta indisponíveis:", e.message);
      }),
    [services],
  );
  useEffect(
    () =>
      services.subscribeExtras(setExtras, (e) => {
        console.warn("Itens internos indisponíveis:", e.message);
        setExtras([]);
      }),
    [services],
  );

  // ── Comanda ──
  const comandaInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [comandaText, setComandaText] = useState("");
  // Comanda aceita: a busca só existe depois que o cardápio aparece, então o foco espera por ela
  const focusSearch = useRef(false);
  useEffect(() => {
    if (!focusSearch.current || !searchInput.current) return;
    focusSearch.current = false;
    searchInput.current.focus({ preventScroll: true });
  });
  const [comandaError, setComandaError] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  // Trocando a comanda/mesa (o campo volta a aparecer, os itens ficam)
  const [editingTarget, setEditingTarget] = useState(true);
  // undefined = carregando; null = comanda nova
  const [open, setOpen] = useState<Comanda | null | undefined>(undefined);
  // Consulta rápida (só leitura) da comanda com esse número
  const [lookup, setLookup] = useState<number | null>(null);
  // Comanda digitada, esperando a conferência (aberta? tem mesa?) antes de abrir o cardápio
  const [pending, setPending] = useState<Target | null>(null);
  // Número a que `open` se refere (evita decidir com a leitura da comanda anterior)
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  // Comanda aberta em outra mesa ("1002,2" com a 1002 na 1): mudar ou manter, antes do cardápio
  const [moveAsk, setMoveAsk] = useState<{ number: number; from: number; to: number } | null>(null);
  const moveButtons = useRef<(HTMLButtonElement | null)[]>([]);
  // Nome do cliente digitado para uma comanda nova (vai junto no primeiro envio)
  const [newName, setNewName] = useState<{ number: number; name: string } | null>(null);
  const watched = (pending ?? target)?.number ?? null;

  useEffect(() => {
    if (watched === null) return;
    setOpen(undefined);
    setLoadedFor(null);
    return subscribeOpenComanda(
      comandaKey(watched, TREINO),
      (c) => {
        setOpen(c);
        setLoadedFor(watched);
      },
      (e) => {
        console.error("Erro ao ler a comanda:", e);
        setOpen(null);
        setPending(null);
        setComandaError("Não deu para ler a comanda. Confira a internet.");
      },
    );
  }, [watched, subscribeOpenComanda]); // trocar só a mesa não relê a comanda

  // ── Itens ──
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [editing, setEditing] = useState<{ key: string; justAdded: boolean; /** Completando o que falta, um depois do outro (ao enviar). */ chain?: boolean } | null>(null);
  // Item tirado pelo − da lista (Desfazer)
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [picker, setPicker] = useState<LaunchCombo | null>(null);
  // Quantidade do combo que espera a escolha ("2*900")
  const [pickerQty, setPickerQty] = useState(1);
  // Item avulso / observação: nova (key null) ou mudando uma da comanda
  const [free, setFree] = useState<{ tag: LineTag; key: string | null } | null>(null);
  const [showComanda, setShowComanda] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: string; before: OrderLine[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [sent, setSent] = useState<SentOrder | null>(null);
  // Fila do aparelho (sem internet): o envio automático fica no layout do admin
  const queue = useSendQueue();
  const online = useOnline();
  useEffect(
    () =>
      onFlushed(({ item, result }) =>
        setSent({ number: item.number, table: result.table, totalCents: item.totalCents, printJobIds: result.printJobIds, unprinted: unprintedItems(item.lines), printWarning: null }),
      ),
    [],
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [askName, setAskName] = useState(false);
  const [handOut, setHandOut] = useState(false);
  // Dividir conta (tela própria por cima; o que estava no Lançar fica como estava). undefined = fechada
  const [divide, setDivide] = useState<DivideStartWith | undefined>(undefined);
  // Lupa sem número digitado: as comandas e as mesas abertas, para achar tocando
  const [openList, setOpenList] = useState<{ tab: "comandas" | "mesas"; text: string } | null>(null);
  // Mesa (modo Mesa no campo, ou "m42"): várias comandas num envio (a tela fica em mesaScreen.tsx)
  const [mesa, setMesa] = useState<{ tables: number[]; initial?: MesaGroup[]; first?: HeldLaunch; key: number } | null>(null);
  // Só olhando o cardápio, sem comanda (OK com o campo vazio)
  const [browsing, setBrowsing] = useState(false);
  // A pergunta "comanda ou mesa?" por cima do cardápio, com o item que espera (null = tocou em Escolher comanda)
  const [ask, setAsk] = useState<{ held: HeldLaunch | null } | null>(null);
  // O item que esperava, já com a comanda escolhida: entra quando a tela dela abre
  const [arriving, setArriving] = useState<HeldLaunch | null>(null);
  // Mesa deixada com itens não enviados (Voltar): espera no começo da tela
  const [pausedMesa, setPausedMesa] = useState<{ tables: number[]; groups: MesaGroup[] } | null>(null);
  // Outra comanda digitada com itens esperando: pergunta o que fazer com eles
  const [carryAsk, setCarryAsk] = useState<Target | null>(null);
  const carryTo = useRef<number | null>(null);
  // O campo: comanda ("1001,5") ou mesa ("42", "1,2"). Os dois no teclado numérico do celular.
  const [fieldMode, setFieldMode] = useState<"comanda" | "mesa">("comanda");
  const modeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  function switchMode(m: "comanda" | "mesa", focusField = true) {
    setFieldMode(m);
    setComandaText("");
    setComandaError("");
    setPending(null);
    setMoveAsk(null);
    setCarryAsk(null);
    if (focusField) later(() => comandaInput.current?.focus());
  }

  const looking = browsing && (!target || editingTarget);
  const total = orderTotalCents(lines);
  const count = itemCount(lines);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of lines) m.set(l.code, (m.get(l.code) ?? 0) + l.qty);
    return m;
  }, [lines]);
  const editingLine = editing ? lines.find((l) => l.key === editing.key) ?? null : null;
  const nextBad = editing?.chain ? lines.find((l) => l.key !== editing.key && lineProblem(l, index)) : undefined;
  const freeLine = free?.key ? lines.find((l) => l.key === free.key) ?? null : null;

  const later = (fn: () => void) => setTimeout(fn, 0);
  useEffect(() => {
    comandaInput.current?.focus();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(t);
  }, [removed]);
  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  function submitComanda() {
    if (!comandaText.trim() && !ask) {
      // Campo vazio com itens esperando: Enter continua de onde parou; sem nada, só olha o cardápio
      if (target && lines.length) return resumeTarget();
      return browse();
    }
    const tables = fieldMode === "mesa" ? parseTablesInput(comandaText) : parseMesaInput(comandaText);
    if (fieldMode === "mesa" && !tables) return setComandaError("Digite a mesa (ex.: 42), ou 1,2 para mesas juntas.");
    if (tables) return openTables(tables);
    const parsed = parseComandaInput(comandaText);
    if (!parsed) {
      setComandaError("Digite a comanda e a mesa, ex.: 1001,5 (só 1001 se ela já estiver aberta). Para a mesa toda, toque em Mesa.");
      return;
    }
    request(parsed);
  }

  /** Só o cardápio, sem comanda: um item tocado pergunta para quem é. */
  function browse() {
    setTarget(null);
    setPending(null);
    setMoveAsk(null);
    setComandaError("");
    setComandaText("");
    setSent(null);
    setBrowsing(true);
    // No toque, o teclado não abre sozinho (a tela é para mostrar)
    focusSearch.current = !window.matchMedia("(pointer: coarse)").matches;
  }

  function askTarget(held: HeldLaunch | null) {
    setSendErr("");
    setComandaError("");
    setComandaText("");
    setAsk({ held });
  }

  /** Desistiu de dizer a comanda: volta a olhar, e o item não entra. */
  function closeAsk() {
    setAsk(null);
    setPending(null);
    setMoveAsk(null);
    setComandaError("");
    setComandaText("");
  }

  /** Comanda escolhida: o item que esperava entra. */
  function launchHeld(h: HeldLaunch) {
    if (h.kind === "item") addItem(h.entry, h.qty);
    else if (h.kind === "combo") addCombo(h.entry, undefined, h.qty);
    else if (h.kind === "half") addHalfStart(h.entry);
    else addHalfPizza(h.entry.code, h.partner.code, h.qty);
  }

  /** Abre a mesa (ou as mesas juntas) para lançar. */
  function openTables(tables: number[]) {
    if (lines.length && target) return setComandaError(`A comanda ${target.number} tem itens não enviados: continue ou descarte antes de abrir a mesa.`);
    if (pausedMesa) {
      if (pausedMesa.tables.join() !== tables.join()) return setComandaError(`${mesaTitle(pausedMesa.tables)} tem itens não enviados: continue ou descarte antes de abrir outra mesa.`);
      return resumeMesa();
    }
    setComandaError("");
    setComandaText("");
    setMesa({ tables, ...(ask?.held ? { first: ask.held } : {}), key: Date.now() });
    setBrowsing(false);
    setAsk(null);
  }

  /** Abre a comanda; com itens esperando em outra, pergunta antes o que fazer com eles. */
  function request(parsed: Target) {
    // Olhando o cardápio: a conferência (e o aviso, se houver) aparece na pergunta
    if (browsing) setAsk((a) => a ?? { held: null });
    if (lines.length && target && target.number !== parsed.number && carryTo.current !== parsed.number) {
      setComandaError("");
      setCarryAsk(parsed);
      return;
    }
    goTo(parsed);
  }

  /** Confere a comanda antes de abrir o cardápio (o efeito abaixo decide). */
  function goTo(parsed: Target) {
    setComandaError("");
    setSendErr("");
    setComandaText(parsed.table === null ? String(parsed.number) : `${parsed.number},${parsed.table}`);
    setPending(parsed);
  }

  // Comanda conferida: nova sem mesa (ou de dia anterior) não abre o cardápio
  useEffect(() => {
    if (!pending || loadedFor !== pending.number || open === undefined) return;
    const stay = (text: string, error: string) => {
      setPending(null);
      setComandaText(text);
      setComandaError(error);
      later(() => {
        const el = comandaInput.current;
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
    };
    if (open && isFromPreviousDay(open, Date.now())) return stay(String(pending.number), staleComandaMessage(open));
    // Fechou (ou nunca abriu): sai das recentes
    if (!open && uid && recents.some((r) => r.number === pending.number)) {
      const left = recents.filter((r) => r.number !== pending.number);
      writeRecents(window.localStorage, uid, left);
      setRecents(left);
    }
    if (!resolveTable(open, pending.table).ok) return stay(`${pending.number},`, `A comanda ${pending.number} é nova: digite a mesa depois da vírgula (ex.: ${pending.number},5).`);
    if (moveAsk?.number === pending.number) return;
    const choice = tableChoice(open, pending.table);
    if (choice) {
      setMoveAsk({ number: pending.number, ...choice });
      return;
    }
    acceptTarget(pending);
  }, [pending, loadedFor, open, moveAsk]);

  function acceptTarget(t: Target) {
    carryTo.current = null;
    setTarget(t);
    setPending(null);
    setMoveAsk(null);
    setEditingTarget(false);
    setBrowsing(false);
    setAsk(null);
    // Com um item esperando, o foco volta para onde estava (ou vai para os detalhes dele)
    if (ask?.held) setArriving(ask.held);
    else focusSearch.current = true;
  }

  /** Um toque: leva a comanda para a mesa digitada ou deixa onde está. */
  function chooseTable(keep: boolean) {
    if (!moveAsk) return;
    const { number, to } = moveAsk;
    setComandaText(keep ? String(number) : `${number},${to}`);
    acceptTarget({ number, table: keep ? null : to });
  }

  function cancelMoveAsk() {
    setMoveAsk(null);
    setPending(null);
    later(() => {
      const el = comandaInput.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }

  function consult() {
    // Sem número (ou no modo Mesa): as listas do que está aberto
    if (!comandaText.trim() || fieldMode === "mesa") {
      setComandaError("");
      setOpenList({ tab: fieldMode === "mesa" ? "mesas" : "comandas", text: fieldMode === "mesa" ? comandaText.replace(/\D.*$/, "") : "" });
      return;
    }
    const parsed = parseComandaInput(comandaText);
    if (!parsed) {
      setComandaError("Digite o número da comanda para consultar, ex.: 1001.");
      return;
    }
    setComandaError("");
    setLookup(parsed.number);
  }

  /** "Lançar nesta comanda" na consulta. */
  function launchFromLookup(number: number, isOpen: boolean) {
    setLookup(null);
    if (openList) {
      setOpenList(null);
      if (fieldMode === "mesa") setFieldMode("comanda");
    }
    if (target?.number === number && !editingTarget) return later(() => searchInput.current?.focus({ preventScroll: true }));
    if (isOpen) {
      setComandaText(String(number));
      return request({ number, table: null });
    }
    // Nova (ou fechou): falta a mesa
    if (browsing) setAsk((a) => a ?? { held: null });
    setComandaText(`${number},`);
    setComandaError(`A comanda ${number} é nova: digite a mesa depois da vírgula (ex.: ${number},5).`);
    setEditingTarget(true);
    later(() => {
      const el = comandaInput.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }

  function editTarget() {
    setEditingTarget(true);
    later(() => {
      comandaInput.current?.focus();
      comandaInput.current?.select();
    });
  }

  /** Volta para a comanda que ficou esperando. */
  function resumeTarget() {
    if (!target) return;
    setPending(null);
    setMoveAsk(null);
    setCarryAsk(null);
    setComandaError("");
    setEditingTarget(false);
    focusSearch.current = true;
  }

  function resumeMesa() {
    if (!pausedMesa) return;
    setComandaError("");
    setComandaText("");
    setMesa({ tables: pausedMesa.tables, initial: pausedMesa.groups, ...(ask?.held ? { first: ask.held } : {}), key: Date.now() });
    setBrowsing(false);
    setAsk(null);
    setPausedMesa(null);
  }

  /** Voltar: da comanda para o começo do Lançar. Itens não enviados esperam lá. */
  function goBack() {
    if (sending) return false;
    if (!lines.length) return resetAll();
    setToast(null);
    setRemoved(null);
    setSendErr("");
    setShowComanda(false);
    setComandaText("");
    setComandaError("");
    setFieldMode("comanda");
    editTarget();
  }

  function resetAll() {
    carryTo.current = null;
    setCarryAsk(null);
    setRemoved(null);
    setNewName(null);
    setBrowsing(false);
    setAsk(null);
    setTarget(null);
    setPending(null);
    setMoveAsk(null);
    setOpen(undefined);
    setLines([]);
    setEditing(null);
    setPicker(null);
    setFree(null);
    setShowComanda(false);
    setToast(null);
    setSendErr("");
    setComandaText("");
    setConfirmClear(false);
    setEditingTarget(true);
    later(() => comandaInput.current?.focus());
  }

  function tooMany(entry: LaunchEntry) {
    const merges = entry.kind === "item" && !wantsDetails(entry) && lines.some((l) => l.code === entry.code && !l.half && !l.needsHalf && l.side === null && !l.notes && !l.addons.length);
    if (lines.length >= MAX_ORDER_LINES && !merges) {
      addAlert(`No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie estes e continue.`);
      return true;
    }
    return false;
  }

  function addItem(entry: LaunchItem, qty = 1) {
    if (entry.soldOut) return setSendErr(`${entry.name} está ${unavailableWord(entry)} agora.`);
    if (looking) return askTarget({ kind: "item", entry, qty });
    if (tooMany(entry)) return;
    setSendErr("");
    if (wantsDetails(entry)) {
      // Entra já e abre os detalhes (acompanhamento, extras, observação)
      const line = { ...lineFromEntry(entry), qty };
      setLines((ls) => [...ls, line]);
      setEditing({ key: line.key, justAdded: true });
      buzz("add", vib);
      return;
    }
    const before = lines;
    const next = addEntry(lines, entry, undefined, null, qty);
    const changed = next.find((l) => !l.tag && l.code === entry.code && l.side === null && !l.notes && !l.addons.length) ?? next[next.length - 1];
    setLines(next);
    setToast({ text: `+${qty} ${entry.name}`, key: changed.key, before });
    buzz("add", vib);
  }

  /** "½" no cardápio: a pizza entra numa linha só dela e abre a escolha da outra metade (sem ela, não envia). */
  function addHalfStart(entry: LaunchItem) {
    if (entry.soldOut) return setSendErr(`${entry.name} está ${unavailableWord(entry)} agora.`);
    if (looking) return askTarget({ kind: "half", entry });
    if (lines.length >= MAX_ORDER_LINES) return addAlert(`No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie estes e continue.`);
    setSendErr("");
    const line = halfPendingLine(entry);
    setLines((ls) => [...ls, line]);
    setEditing({ key: line.key, justAdded: true });
  }

  /** Pizza meio a meio pela busca ("43/47"). */
  function addHalfPizza(a: number, b: number, qty = 1): string | null {
    const pair = resolveHalf(index, a, b);
    if (typeof pair === "string") return pair;
    const { entry, partner } = pair;
    if (looking) {
      askTarget({ kind: "pair", entry, partner, qty });
      return null;
    }
    const merges = lines.some((l) => l.code === entry.code && l.half?.code === partner.code && !l.notes && !l.addons.length && !l.side);
    if (lines.length >= MAX_ORDER_LINES && !merges) return `No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie estes e continue.`;
    setSendErr("");
    const before = lines;
    const next = addHalf(lines, entry, partner, qty);
    const changed = next.find((l) => l.code === entry.code && l.half?.code === partner.code && !l.notes && !l.addons.length && !l.side) ?? next[next.length - 1];
    setLines(next);
    // Com acompanhamento ou extras, abre os detalhes como o item inteiro
    if (wantsDetails(entry) && !merges) setEditing({ key: changed.key, justAdded: true });
    else setToast({ text: `+${qty} ${changed.name}`, key: changed.key, before });
    buzz("add", vib);
    return null;
  }

  function addCombo(entry: LaunchCombo, picks?: Record<string, number>, qty = 1) {
    if (entry.soldOut) return setSendErr(`${entry.name} está em falta agora.`);
    if (looking) return askTarget({ kind: "combo", entry, qty });
    if (tooMany(entry)) return;
    setSendErr("");
    if (!picks && entry.slots.some(slotNeedsPick)) {
      setPickerQty(qty);
      return setPicker(entry);
    }
    const before = lines;
    const next = addEntry(lines, entry, picks, null, qty);
    const line = next[next.length - 1];
    setLines(next);
    setToast({ text: `+${qty} ${entry.name}`, key: line.key, before });
    buzz("add", vib);
  }

  /** "Pedir de novo" na consulta: o envio volta para a comanda com o cardápio de agora. */
  function repeat(number: number, order: ComandaOrder) {
    const { lines: copy, skipped } = repeatOrder(liveLines(order), index, canAvulso);
    if (lines.length && target && target.number !== number) return addAlert(`A comanda ${target.number} tem itens não enviados: envie ou limpe antes de pedir de novo na ${number}.`);
    if (lines.length + copy.length > MAX_ORDER_LINES) return addAlert(`No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie os que estão na comanda e repita.`);
    launchFromLookup(number, true);
    setLines((ls) => [...ls, ...copy]);
    if (skipped.length) setSendErr(`Ficou de fora: ${skipped.join(", ")}.`);
    if (copy.length) setToast({ text: `Pedido de novo: ${copy.length} ${copy.length === 1 ? "item" : "itens"}`, key: copy[0].key, before: lines });
  }

  /** Item avulso ou observação nova (Alt+A / Alt+B). */
  function openFree(tag: LineTag) {
    if (sending || !target || editingTarget || (tag === "avulso" && !canAvulso)) return;
    if (lines.length >= MAX_ORDER_LINES) return addAlert(`No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie estes e continue.`);
    setSendErr("");
    setEditing(null);
    setFree({ tag, key: null });
  }

  function editLine(key: string) {
    const line = lines.find((l) => l.key === key);
    if (line?.tag) setFree({ tag: line.tag, key });
    else setEditing({ key, justAdded: false });
  }

  /** − e + da lista (0 = tirar, com Desfazer). */
  function setQty(key: string, qty: number) {
    const at = lines.findIndex((l) => l.key === key);
    if (at < 0) return;
    setSendErr("");
    setRemoved(qty <= 0 ? { line: lines[at], at } : null);
    setLines(qty <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, qty } : l)));
  }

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

  async function send() {
    if (sending || !target || !lines.length || !uid) return;
    const bad = lines.filter((l) => lineProblem(l, index));
    if (bad.length) {
      setSendErr(bad.length === 1 ? `${bad[0].name}: ${lineProblem(bad[0], index)}` : `Falta completar ${bad.length} itens antes de enviar.`);
      setEditing({ key: bad[0].key, justAdded: false, chain: true });
      return;
    }
    if (!me.name) {
      setAskName(true);
      return;
    }
    if (open && isFromPreviousDay(open, Date.now())) {
      setSendErr(staleComandaMessage(open));
      setShowComanda(false);
      return;
    }
    if (open === null && target.table === null) {
      setSendErr("Comanda nova: informe a mesa (ex.: 1001,5).");
      setShowComanda(false);
      editTarget();
      return;
    }
    setSending(true);
    setSendErr("");
    const customerName = open === null && newName?.number === target.number ? newName.name : "";
    // Rascunho recuperado de um envio sem resposta: mesmo id se os itens não mudaram (o banco não duplica)
    const orderId = resendOrderId(resend, lines, newOrderId);
    // A comanda aberta agora: se fechar antes de o pedido chegar (fila do aparelho), o banco recusa
    const input = { number: target.number, table: target.table, lines, waiterName: me.name, sectorOrder: config.sectors, orderId, ...(customerName ? { customerName } : {}), ...(open ? { expectComandaId: open.id } : {}) };
    const queued: QueuedOrder = { ...input, id: input.orderId, uid, totalCents: total, queuedAt: Date.now(), error: null };
    // O rascunho marca o envio em andamento: se a tela fechar antes da resposta, ao voltar dá para saber se já chegou
    const draftNow: LaunchDraft = { number: target.number, table: target.table, lines, savedAt: Date.now(), ...(customerName ? { customerName } : {}) };
    sendingIdRef.current = orderId;
    writeDraft(window.localStorage, uid, { ...draftNow, sendingId: orderId });
    const launching = launchOrder(input);
    try {
      const printWarning = sectorWarning(print.status, splitBySector(lines, config.sectors).map((s) => s.sector));
      const result = await withTimeout(launching, SEND_TIMEOUT_MS);
      // Já aqui (não só pela tela): se ela foi fechada durante o envio, o rascunho não volta
      clearDraft(window.localStorage, uid);
      setResend(null);
      setSent({ number: target.number, table: result.table, totalCents: total, printJobIds: result.printJobIds, unprinted: unprintedItems(lines), printWarning });
      buzz("send", vib);
      addRecents([{ number: target.number, table: result.table }]);
      afterSend();
    } catch (e) {
      if (isNetworkError(e, navigator.onLine)) {
        // Sem conexão: guarda no aparelho e libera a tela (sai sozinho quando a internet voltar)
        try {
          setQueue((l) => enqueue(l, queued));
          // Está na fila do aparelho (sai sozinho): o rascunho não precisa voltar
          clearDraft(window.localStorage, uid);
          setResend(null);
        } catch (full) {
          writeDraft(window.localStorage, uid, draftNow);
          setSendErr(full instanceof Error ? full.message : "Não deu para guardar o pedido.");
          return;
        }
        // Se o envio demorado chegar depois, sai da fila na hora
        launching.then(
          (result) => {
            setQueue((l) => dequeue(l, queued.id));
            emitFlushed({ item: queued, result });
          },
          () => {},
        );
        setSent(null);
        const table = target.table ?? open?.table;
        if (table) addRecents([{ number: target.number, table }]);
        afterSend();
        return;
      }
      console.error("Erro ao lançar o pedido:", e);
      // Não entrou: o rascunho continua, sem a marca de envio
      writeDraft(window.localStorage, uid, draftNow);
      setSendErr(sendErrorMessage(e));
      buzz("error", vib);
    } finally {
      sendingIdRef.current = null;
      setSending(false);
    }
  }

  /** Enviado ou guardado na fila: limpa a tela (e o rascunho). */
  function afterSend() {
    resetAll();
  }

  // ── Rascunho no aparelho ──
  // Volta uma vez ao abrir a tela; depois acompanha a comanda (sem itens, apaga)
  const draftReady = useRef(false);
  // Envio em andamento (o rascunho leva o id) e o envio sem resposta recuperado (reenvio com o mesmo id)
  const sendingIdRef = useRef<string | null>(null);
  const [resend, setResend] = useState<{ id: string; sig: string } | null>(null);
  // Para a recuperação assíncrona não atropelar o que já foi começado na tela
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = lines.length > 0 || target !== null;
  }, [lines, target]);
  useEffect(() => {
    if (!uid || draftReady.current) return;
    draftReady.current = true;
    const draft = readDraft(window.localStorage, uid, Date.now());
    const mesaDraft = readMesaDraft(window.localStorage, uid, Date.now());
    // Os dois guardados: abre a comanda, e a mesa espera no começo
    if (draft && mesaDraft) setPausedMesa(mesaDraft);
    if (!draft && mesaDraft && !lines.length && !target) {
      setMesa({ tables: mesaDraft.tables, initial: mesaDraft.groups, key: Date.now() });
      addAlert(`${mesaDraft.tables.length > 1 ? `Mesas ${mesaDraft.tables.join(" + ")} recuperadas` : `Mesa ${mesaDraft.tables[0]} recuperada`}: os itens não enviados voltaram.`);
      return;
    }
    if (!draft || lines.length || target) return;
    const restore = () => {
      setAsk(null);
      setLines(draft.lines);
      if (draft.customerName) setNewName({ number: draft.number, name: draft.customerName });
      if (draft.sendingId) setResend({ id: draft.sendingId, sig: linesSig(draft.lines) });
      goTo({ number: draft.number, table: draft.table });
      addAlert(`Comanda ${draft.number} recuperada: os itens não enviados voltaram.`);
    };
    const sendingId = draft.sendingId;
    if (!sendingId) return restore();
    // A tela fechou no meio de um envio: se ele já chegou (ou está na fila), não volta nada
    if (queue.some((q) => q.id === sendingId)) {
      clearDraft(window.localStorage, uid);
      addAlert(`Comanda ${draft.number}: o envio ficou na fila do aparelho e sai sozinho quando a internet voltar.`);
      return;
    }
    if (!services.orderExists) return restore();
    services.orderExists(sendingId).then(
      (exists) => {
        if (exists) {
          clearDraft(window.localStorage, uid);
          addAlert(`Comanda ${draft.number}: o último envio já tinha chegado. Nada foi enviado de novo.`);
        } else if (!busyRef.current) restore();
      },
      // Sem conseguir conferir: volta, e o reenvio usa o mesmo id (o banco não duplica)
      () => !busyRef.current && restore(),
    );
  }, [uid]); // só ao abrir
  useEffect(() => {
    if (!uid || !draftReady.current) return;
    const at = target ?? pending;
    const customerName = at && newName?.number === at.number ? newName.name : "";
    const sendingId = sendingIdRef.current;
    if (lines.length && at) writeDraft(window.localStorage, uid, { number: at.number, table: at.table, lines, savedAt: Date.now(), ...(customerName ? { customerName } : {}), ...(sendingId ? { sendingId } : {}) });
    else if (!lines.length) clearDraft(window.localStorage, uid);
  }, [uid, lines, target, pending, newName]);

  /** Envio recusado da fila de volta na tela, para corrigir e mandar de novo. */
  function returnQueued(q: QueuedOrder) {
    if (lines.length || target) return;
    setQueue((l) => dequeue(l, q.id));
    setLines(q.lines);
    if (q.customerName) setNewName({ number: q.number, name: q.customerName });
    goTo({ number: q.number, table: q.table });
  }

  const onOrder = !!target && !editingTarget;
  const onMenu = onOrder || looking;
  useEffect(() => {
    if (!arriving || !onOrder) return;
    setArriving(null);
    launchHeld(arriving);
  }, [arriving, onOrder]);
  // Endereço com ?dividir=12,34 (atalho do celular, Calculadora antiga), ou a página recarregou no meio de uma divisão
  useEffect(() => {
    if (!uid) return;
    const asked = new URLSearchParams(window.location.search).get("dividir");
    const last = getStore().openId;
    if (asked === null && !last) return;
    // Depois do rascunho da mesa voltar: o voltar do celular fecha primeiro a divisão
    const t = setTimeout(() => {
      if (asked !== null) window.history.replaceState(window.history.state, "", window.location.pathname);
      setDivide(asked ? { text: asked, by: "comanda", exact: true } : asked === null && last ? { session: last } : null);
    }, 0);
    return () => clearTimeout(t);
  }, [uid]);
  function leaveDivide() {
    setDivide(undefined);
    // No toque, o teclado não abre sozinho ao voltar
    if (!window.matchMedia("(pointer: coarse)").matches) later(() => comandaInput.current?.focus());
  }
  // "Voltar" do celular: da comanda para o começo; na pergunta (mesa ou itens), cancela
  useBackToClose(onMenu && mesa === null && divide === undefined, goBack, { esc: false });
  useBackToClose((!!moveAsk || !!carryAsk) && divide === undefined, () => (carryAsk ? setCarryAsk(null) : cancelMoveAsk()), { esc: false });

  // Atalhos (com o foco em qualquer lugar da tela)
  useShortcut("lancar.enviar", () => void send());
  useShortcut("lancar.avulso", () => openFree("avulso"), onOrder && canAvulso);
  useShortcut("lancar.obs", () => openFree("obs"), onOrder);
  // Sem janela aberta por cima (detalhes do item, combo, consulta)
  const bare = onMenu && !editingLine && !free && !picker && lookup === null && !showComanda && !ask && !openList;
  useShortcut("lancar.busca", () => searchInput.current?.focus(), bare);
  useShortcut("lancar.trocar", goBack, bare && !sending);
  useShortcut("lancar.consultar", () => (onOrder && target ? setLookup(target.number) : consult()), mesa === null);
  useShortcut("lancar.modoMesa", () => switchMode(fieldMode === "mesa" ? "comanda" : "mesa"), mesa === null && (looking ? !!ask : editingTarget || !target) && !sending);
  const keyLabel = {
    send: useShortcutLabel("lancar.enviar"),
    avulso: useShortcutLabel("lancar.avulso"),
    obs: useShortcutLabel("lancar.obs"),
  };
  const modeKey = useShortcutLabel("lancar.modoMesa");

  const tableNote = (() => {
    if (!target) return null;
    if (open === undefined) return <span className="text-primary-gold/80">procurando…</span>;
    if (open && isFromPreviousDay(open, Date.now())) return <span className="font-semibold text-invalid-color">de um dia anterior · o caixa precisa fechar</span>;
    if (open === null)
      return target.table === null ? (
        <span className="font-semibold text-orange-300">nova · falta a mesa</span>
      ) : (
        <span className="text-primary-gold/80">
          nova · mesa <strong>{target.table}</strong>
        </span>
      );
    const table = target.table ?? open.table;
    return (
      <span className="text-primary-gold/80">
        mesa <strong>{table}</strong>
        {target.table !== null && target.table !== open.table && <span className="font-semibold text-orange-200"> (antes na {open.table})</span>}
        <span className="text-primary-gold/80"> · {open.orderCount === 0 ? "sem pedido ainda" : `já tem ${formatBRL(open.totalCents)}`}</span>
      </span>
    );
  })();

  // Nome do cliente: campo para escrever (regra ligada) ou só o nome já anotado
  const showName = !!target && open !== undefined && !(open && isFromPreviousDay(open, Date.now())) && (rules.customerName || !!open?.customerName);

  const comandaList = (
    <div className="flex flex-col gap-3">
      {removed && (
        <RemovedNote
          name={removed.line.name}
          onUndo={() => {
            setLines((ls) => putBack(ls, removed));
            setRemoved(null);
          }}
        />
      )}
      <ComandaLines lines={lines} index={index} onEdit={editLine} onQty={setQty} disabled={sending} />
      {lines.length > 0 && (
        <button
          type="button"
          onClick={() => (confirmClear ? (resetLines(), setConfirmClear(false)) : setConfirmClear(true))}
          className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 self-start rounded-lg px-3 text-[13px] transition-colors ${
            confirmClear ? "bg-invalid-color/15 text-invalid-color" : "text-primary-gold/80 hover:text-invalid-color"
          }`}
        >
          <LuTrash2 size={13} /> {confirmClear ? `Confirmar: limpar os ${count} itens` : "Limpar a comanda"}
        </button>
      )}
    </div>
  );
  function resetLines() {
    setLines([]);
    setEditing(null);
    setToast(null);
    setRemoved(null);
  }
  const unfinished = lines.filter((l) => lineProblem(l, index)).length;

  const freeButtons = (
    <>
      {canAvulso && (
        <button
          type="button"
          onClick={() => openFree("avulso")}
          disabled={sending}
          title={`Item fora do cardápio (${keyLabel.avulso})`}
          className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-primary-gold/30 px-3.5 text-sm whitespace-nowrap text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-50"
        >
          <LuPlus size={14} /> Avulso
        </button>
      )}
      <button
        type="button"
        onClick={() => openFree("obs")}
        disabled={sending}
        title={`Observação que sai no papel (${keyLabel.obs})`}
        className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-sky-300/30 px-3.5 text-sm whitespace-nowrap text-sky-200/75 transition-colors hover:border-sky-300/60 hover:text-sky-100 disabled:opacity-50"
      >
        <LuMessageSquareText size={14} /> Observação
      </button>
    </>
  );

  // Comanda e mesa: na tela inicial e, só olhando o cardápio, na pergunta "para quem?"
  const comandaForm = (asking = false) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitComanda();
      }}
      className="mx-auto flex w-full max-w-xl flex-col gap-1.5"
    >
      {/* Estrela (favoritos) e Comanda/Mesa numa linha própria: cabe no celular com letra grande */}
      <div className="mb-1 flex items-center gap-2">
        {!asking && rules.favorites && uid && catalog && (
          <button
            type="button"
            onClick={() => setShowFavs(true)}
            aria-label="Meus favoritos"
            title="Meus favoritos: os itens que aparecem primeiro no cardápio"
            className="flex h-[2.625rem] w-[2.625rem] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary-gold/25 bg-secondary-black/70 text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            <LuStar size={18} aria-hidden className={me.launchFavorites.length ? "fill-primary-gold/80" : ""} />
          </button>
        )}
        <div role="radiogroup" aria-label="Lançar para uma comanda ou para a mesa" title={`Trocar (${modeKey})`} className="flex min-w-0 flex-1 rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-0.5">
          {(["comanda", "mesa"] as const).map((m, i) => {
            const on = fieldMode === m;
            return (
              <button
                key={m}
                ref={(el) => {
                  modeButtons.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                disabled={sending}
                onClick={() => !on && switchMode(m)}
                onKeyDown={(e) => {
                  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                  e.preventDefault();
                  const next = fieldMode === "mesa" ? "comanda" : "mesa";
                  switchMode(next, false);
                  modeButtons.current[next === "mesa" ? 1 : 0]?.focus();
                }}
                className={`h-9 min-w-0 flex-1 cursor-pointer truncate rounded-[0.6rem] px-3 text-sm font-semibold transition-colors disabled:opacity-50 ${
                  on ? "bg-primary-gold text-primary-black" : "text-primary-gold/80 hover:text-primary-gold"
                }`}
              >
                {m === "comanda" ? "Comanda" : "Mesa"}
              </button>
            );
          })}
        </div>
      </div>
      <label htmlFor="lancar-comanda" className="text-xs font-semibold uppercase tracking-wider text-primary-gold/80">
        {fieldMode === "mesa" ? "Mesa" : "Comanda,mesa"}
      </label>
      <div className="flex gap-2">
        <input
          id="lancar-comanda"
          ref={comandaInput}
          value={comandaText}
          onChange={(e) => {
            setComandaText(e.target.value);
            setComandaError("");
            setPending(null);
            setMoveAsk(null);
            setCarryAsk(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.shiftKey) {
              e.preventDefault();
              consult();
              return;
            }
            if (e.key === "Escape" && target) {
              e.preventDefault();
              resumeTarget();
            }
          }}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="go"
          placeholder={fieldMode === "mesa" ? "42 ou 1,2" : "1001,5"}
          disabled={sending}
          className="h-14 min-w-0 flex-1 rounded-xl border border-primary-gold/30 bg-secondary-black/85 px-4 font-mono text-2xl backdrop-blur-md font-semibold tracking-wide text-primary-gold outline-none placeholder:text-primary-gold/55 focus:border-primary-gold"
        />
        <button
          type="submit"
          disabled={sending || (!!pending && !moveAsk)}
          title={asking ? undefined : "Vazio + OK: só ver o cardápio"}
          className="h-14 shrink-0 cursor-pointer rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
        >
          {pending && !moveAsk ? "…" : "OK"}
        </button>
        <button
          type="button"
          onClick={consult}
          disabled={sending}
          aria-label={fieldMode === "mesa" ? "Ver as mesas abertas (Shift+Enter)" : "Consultar a comanda, ou ver as abertas sem digitar nada (Shift+Enter)"}
          title={fieldMode === "mesa" ? "Ver as mesas abertas (Shift+Enter)" : "Consultar a comanda. Sem número: todas as abertas (Shift+Enter)"}
          className="flex h-14 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/35 px-3.5 text-sm font-semibold text-primary-gold/85 transition-colors hover:bg-primary-gold/10 disabled:opacity-50"
        >
          <LuSearch size={17} /> <span className="hidden sm:inline">Consultar</span>
        </button>
      </div>
      {comandaError ? (
        <span role="alert" className="text-[13px] text-orange-300">{comandaError}</span>
      ) : carryAsk && target ? (
        <CarryAsk
          from={target.number}
          to={carryAsk.number}
          count={count}
          onCarry={() => {
            carryTo.current = carryAsk.number;
            setCarryAsk(null);
            goTo(carryAsk);
          }}
          onDiscard={() => {
            setCarryAsk(null);
            setNewName(null);
            resetLines();
            setTarget(null);
            goTo(carryAsk);
          }}
          onCancel={() => {
            setCarryAsk(null);
            later(() => comandaInput.current?.select());
          }}
        />
      ) : moveAsk ? (
        <TableMoveAsk ask={moveAsk} buttons={moveButtons} onChoose={chooseTable} onCancel={cancelMoveAsk} />
      ) : pending ? (
        <span className="text-[13px] text-primary-gold/80">Conferindo a comanda {pending.number}…</span>
      ) : (
        fieldMode === "comanda" && rules.favorites && recentsOn && recents.length > 0 ? (
          // Uma linha só: as que não couberem não aparecem
          <div role="group" aria-label="Comandas recentes" className="flex h-10 items-center gap-1.5">
            <LuHistory size={16} className="shrink-0 text-primary-gold/80" aria-hidden />
            <span className="flex h-10 min-w-0 flex-1 flex-wrap items-center gap-x-1.5 overflow-hidden">
              {recents.map((r) => (
                <button
                  key={r.number}
                  type="button"
                  disabled={sending}
                  onClick={() => request({ number: r.number, table: null })}
                  aria-label={`Comanda ${r.number}, mesa ${r.table}`}
                  className="h-10 cursor-pointer rounded-lg px-2 font-mono text-sm font-semibold text-primary-gold/85 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
                >
                  {r.number}
                  <span className="font-normal text-primary-gold/80">,{r.table}</span>
                </button>
              ))}
            </span>
          </div>
        ) : null
      )}
      {!asking && (
        <div className="mt-1 flex flex-wrap gap-2">
          {rules.handOut && services.openEmptyComanda && (
            <button
          type="button"
          onClick={() => setHandOut(true)}
          disabled={sending}
          className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/25 px-3.5 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-50"
        >
          <LuTicket size={16} aria-hidden /> Entregar comandas
            </button>
          )}
          {uid && (
            <DivideButton
              subscribe={services.subscribeOpenComandas}
              disabled={sending}
              onClick={() => {
                setComandaError("");
                setDivide(comandaText.trim() ? { text: comandaText, by: fieldMode } : null);
              }}
            />
          )}
        </div>
      )}
      {!asking && catalog && index.size === 0 && (
        <div className="mt-2 rounded-xl border border-dashed border-primary-gold/25 px-3 py-2.5 text-[13px] leading-relaxed text-primary-gold/80">
          Nenhum item pronto para lançar. Os itens aparecem aqui quando ganham código, preço e impressora no cardápio de vendas
          {can("pedidos.cardapio") && (
            <>
              {" "}
              (
              <Link href="/pedidos?aba=vendas" className="text-primary-gold underline">
                abrir Pedidos
              </Link>
              )
            </>
          )}
          .
        </div>
      )}
    </form>
  );

  const chooseButton = (
    <button
      type="button"
      onClick={() => askTarget(null)}
      className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105"
    >
      Escolher comanda ou mesa
    </button>
  );

  const sendButton = (full?: boolean) => (
    <button
      type="button"
      onClick={send}
      disabled={sending || !lines.length}
      className={`flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50 ${full ? "w-full" : ""}`}
    >
      <LuSend size={17} /> {sending ? "Enviando…" : full ? `Enviar · ${formatBRL(total)}` : "Enviar"}
      <span className="hidden text-[13px] font-normal opacity-60 lg:inline">{keyLabel.send}</span>
    </button>
  );

  return (
    <>
    {divide !== undefined && uid && (
      <DivideScreen
        services={services}
        catalog={catalog ?? (catalogFailed ? null : undefined)}
        sender={{ uid, name: me.name || me.email || "Admin" }}
        start={divide}
        onLeave={leaveDivide}
      />
    )}
    <section className={divide !== undefined && uid ? "hidden" : `flex h-full w-full flex-col overflow-y-auto px-3 pt-2 sm:px-6 ${PHONE_FULL}`}>
      {/* Com a comanda (ou a mesa) aberta, o título e a impressão saem: a tela fica para o pedido */}
      {!onMenu && mesa === null && (<div className="admin-top flex flex-col gap-2 pb-3 max-md:pt-5">
        <div className="flex w-full items-center justify-center gap-2">
          <LuSmartphone size={26} className="shrink-0 text-primary-gold/80" />
          <h1 className="text-2xl font-semibold text-primary-gold sm:text-3xl">Lançar pedidos</h1>
        </div>
        <div className="flex items-center justify-center gap-2">
          <PrintStatusPill status={print.status} agents={print.agents} latest={print.latest} />
          <ShortcutsHelp areas={["lancar"]} />
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>)}

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 pb-4">
        <SendQueuePanel queue={queue} uid={uid} online={online} canReturn={!lines.length && !target && !browsing && mesa === null} onReturn={returnQueued} />
        {sent && <SentStatus sent={sent} onClose={() => setSent(null)} />}

        {catalogFailed && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-orange-300/30 px-3 py-2 text-[13px] text-orange-200">
            Não deu para ler o cardápio de vendas.
            <button type="button" onClick={loadCatalog} className="cursor-pointer underline">
              Tentar de novo
            </button>
          </div>
        )}

        {mesa !== null && uid ? (
          <MesaScreen
            key={mesa.key}
            tables={mesa.tables}
            index={index}
            menu={menu}
            config={config}
            rules={rules}
            services={services}
            uid={uid}
            canAvulso={canAvulso}
            waiterName={me.name ?? ""}
            initial={mesa.initial}
            first={mesa.first}
            printWarningFor={(sectors) => sectorWarning(print.status, sectors)}
            onSent={setSent}
            onNeedName={() => setAskName(true)}
            onMoved={(table) => setMesa((m) => m && { ...m, tables: [table] })}
            favorites={favMenu}
            info={info}
            onLeave={(groups) => {
              setPausedMesa({ tables: mesa.tables, groups });
              setMesa(null);
              setFieldMode("comanda");
              later(() => comandaInput.current?.focus());
            }}
            onLaunched={addRecents}
            help={<ShortcutsHelp areas={["lancar"]} />}
            onExit={() => {
              clearMesaDraft(window.localStorage, uid);
              setMesa(null);
              setFieldMode("comanda");
              resetAll();
            }}
          />
        ) : null}

        {/* Pedido deixado no meio (Voltar): espera aqui */}
        {mesa === null && !onMenu && !pending && !carryAsk && (
          <>
            {target && lines.length > 0 && (
              <UnsentCard title={`Comanda ${target.number}`} count={count} onContinue={resumeTarget} onDiscard={resetAll} />
            )}
            {pausedMesa && (
              <UnsentCard
                title={mesaTitle(pausedMesa.tables)}
                count={pausedMesa.groups.reduce((n, g) => n + itemCount(g.lines), 0)}
                onContinue={resumeMesa}
                onDiscard={() => {
                  if (uid) clearMesaDraft(window.localStorage, uid);
                  setPausedMesa(null);
                }}
              />
            )}
          </>
        )}

        {/* 1. Comanda e mesa */}
        {mesa !== null ? null : looking ? (
          <div className="flex items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/60 px-3 py-2 max-md:contents">
            <div className={`flex w-full min-w-0 items-center gap-2 ${PHONE_BAR}`}>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="text-lg font-bold leading-tight text-primary-gold">Cardápio</span>
                <span className="text-[13px] leading-snug text-primary-gold/80 max-md:truncate">
                  sem comanda<span className="max-md:hidden"> · toque num item para lançar</span>
                </span>
              </span>
              <button
                type="button"
                onClick={goBack}
                className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 text-[13px] font-semibold text-primary-gold/85 hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <LuArrowLeft size={15} aria-hidden /> Voltar
              </button>
              <span className="hidden lg:block">
                <ShortcutsHelp areas={["lancar"]} />
              </span>
            </div>
          </div>
        ) : editingTarget || !target ? (
          comandaForm()
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/60 px-3 py-2 max-md:contents">
            <div className={`flex w-full min-w-0 items-center gap-2 ${PHONE_BAR}`}>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="font-mono text-lg font-bold leading-tight text-primary-gold">{target.number}</span>
                <span className="text-[13px] leading-snug [overflow-wrap:anywhere] max-md:truncate">{tableNote}</span>
              </span>
              <button
                type="button"
                onClick={goBack}
                disabled={sending}
                className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 text-[13px] font-semibold text-primary-gold/85 hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-50"
              >
                <LuArrowLeft size={15} aria-hidden /> Voltar
              </button>
              <span className="hidden lg:block">
                <ShortcutsHelp areas={["lancar"]} />
              </span>
            </div>
            {(showName || (open && open.orderCount > 0)) && (
              <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2">
                {showName &&
                  (rules.customerName ? (
                    open ? (
                      <CustomerNameField key={open.id} name={open.customerName} onSave={(name) => setComandaName(open.id, name)} />
                    ) : (
                      <CustomerNameField
                        key={`nova-${target.number}`}
                        name={newName?.number === target.number ? newName.name : ""}
                        onSave={(name) => setNewName(name ? { number: target.number, name } : null)}
                        note="vai junto no envio"
                      />
                    )
                  ) : (
                    <span className="min-w-0 text-[13px] font-semibold text-primary-gold/85 [overflow-wrap:anywhere]">{open?.customerName}</span>
                  ))}
                {open && open.orderCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setLookup(target.number)}
                    className="ml-auto flex h-10 cursor-pointer items-center gap-1 rounded-lg px-2 text-[13px] text-primary-gold/80 hover:text-primary-gold"
                  >
                    <LuReceiptText size={14} /> Ver comanda
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {target && !editingTarget && open && isFromPreviousDay(open, Date.now()) && (
          <p role="alert" className="rounded-xl border border-invalid-color/40 bg-invalid-color/10 px-3.5 py-2.5 text-sm leading-relaxed text-invalid-color">
            {staleComandaMessage(open)}
          </p>
        )}

        {/* 2. Cardápio + comanda (lado a lado no computador) */}
        {onMenu && (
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
              onEscape={goBack}
              disabled={sending}
              actions={looking ? undefined : freeButtons}
              favorites={favMenu}
              info={info}
              vibrate={vib}
            />
            <aside className="hidden lg:block">
              {looking || !target ? (
                <div className="sticky top-2 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-primary-gold/20 bg-secondary-black/40 px-5 py-8 text-center">
                  <LuBookOpen size={26} className="text-primary-gold/80" aria-hidden />
                  <p className="text-sm leading-relaxed text-primary-gold/80">Nenhuma comanda escolhida. Ao tocar num item, a tela pergunta para quem é.</p>
                  {sendErr && <p className="text-[13px] text-invalid-color">{sendErr}</p>}
                  {chooseButton}
                </div>
              ) : (
                <div className="sticky top-2 flex max-h-[calc(100dvh-1rem)] flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-3">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-primary-gold/80">Comanda {target.number}</h2>
                    <span className="text-[13px] text-primary-gold/80">
                      {count} {count === 1 ? "item" : "itens"}
                    </span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">{comandaList}</div>
                  {sendErr && <p className="rounded-lg border border-invalid-color/30 bg-invalid-color/10 px-3 py-2 text-[13px] text-invalid-color">{sendErr}</p>}
                  {sendButton(true)}
                </div>
              )}
            </aside>
          </div>
        )}
      </div>

      {/* Celular: a comanda fica no pé, sempre à mão (presa no fim da tela, de ponta a ponta; o espaço evita cobrir o fim da lista) */}
      {target && !editingTarget && <div aria-hidden className={`shrink-0 md:hidden ${toast ? "h-36" : "h-24"}`} />}
      {target && !editingTarget && (
        <div className="sticky bottom-0 z-30 -mx-3 mt-auto max-md:fixed max-md:inset-x-0 max-md:mx-0 sm:max-md:mx-0 border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
          {toast && (
            <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-primary-gold/10 px-3 py-2 text-[13px] text-primary-gold/90">
              <span className="min-w-0 flex-1 truncate">✓ {toast.text}</span>
              <button type="button" onClick={() => (editLine(toast.key), setToast(null))} className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-[13px] font-semibold text-primary-gold underline-offset-2 hover:underline">
                Detalhes
              </button>
              <button type="button" onClick={() => (setLines(toast.before), setToast(null))} className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-[13px] text-primary-gold/80 hover:text-primary-gold">
                Desfazer
              </button>
            </div>
          )}
          {sendErr && !showComanda && <p className="mb-2 rounded-lg bg-invalid-color/10 px-3 py-1.5 text-[13px] text-invalid-color">{sendErr}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowComanda(true)}
              disabled={!lines.length}
              data-ver-comanda
              className="flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-primary-gold/25 px-3 text-left disabled:cursor-default disabled:opacity-60"
            >
              <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-primary-gold/15 px-1.5 text-sm font-bold text-primary-gold tabular-nums">{count}</span>
              <span className="flex min-w-0 flex-col leading-tight">
                {unfinished ? (
                  <span className="truncate text-[13px] font-semibold text-orange-300">Falta completar</span>
                ) : (
                  <span className="truncate text-[13px] text-primary-gold/80">{lines.length ? "Ver comanda" : "Comanda vazia"}</span>
                )}
                <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(total)}</span>
              </span>
              {lines.length > 0 && <LuChevronUp size={16} className="ml-auto shrink-0 text-primary-gold/80" />}
            </button>
            {sendButton()}
          </div>
        </div>
      )}

      {looking && mesa === null && (
        <>
          <div aria-hidden className="h-24 shrink-0 md:hidden" />
          <div className="sticky bottom-0 z-30 -mx-3 mt-auto max-md:fixed max-md:inset-x-0 max-md:mx-0 sm:max-md:mx-0 border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
            {sendErr && <p className="mb-2 rounded-lg bg-invalid-color/10 px-3 py-1.5 text-[13px] text-invalid-color">{sendErr}</p>}
            {chooseButton}
          </div>
        </>
      )}

      {/* Toast no computador */}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-2 rounded-xl border border-primary-gold/25 bg-[#17130f] px-4 py-2.5 text-sm text-primary-gold/90 shadow-lg lg:flex">
          ✓ {toast.text}
          <button type="button" onClick={() => (editLine(toast.key), setToast(null))} className="cursor-pointer px-1 text-[13px] font-semibold text-primary-gold hover:underline">
            Detalhes
          </button>
          <button type="button" onClick={() => (setLines(toast.before), setToast(null))} className="cursor-pointer px-1 text-[13px] text-primary-gold/80 hover:text-primary-gold">
            Desfazer
          </button>
        </div>
      )}

      {/* ── Gavetas ── */}
      {looking && ask && (
        <BottomSheet
          title={ask.held ? <>Para quem é {heldName(ask.held)}?</> : "Escolher a comanda"}
          subtitle={ask.held ? "O item entra assim que a comanda ou a mesa for escolhida." : "Os itens tocados passam a entrar nela."}
          onClose={closeAsk}
          autoFocus="#lancar-comanda"
        >
          {comandaForm(true)}
        </BottomSheet>
      )}

      {showComanda && target && !editingLine && !free && (
        <BottomSheet
          tall
          title={`Comanda ${target.number}`}
          subtitle={
            <>
              {tableNote} · {count} {count === 1 ? "item" : "itens"}
            </>
          }
          onClose={() => setShowComanda(false)}
          footer={
            <div className="flex flex-col gap-2">
              {sendErr && <p className="rounded-lg bg-invalid-color/10 px-3 py-1.5 text-[13px] text-invalid-color">{sendErr}</p>}
              {sendButton(true)}
            </div>
          }
        >
          {comandaList}
        </BottomSheet>
      )}

      {editingLine && (
        <LineEditor
          line={editingLine}
          index={index}
          justAdded={editing?.justAdded}
          quickNotes={quickNotesFor(rules.quickNotes, (() => {
            const e = index.get(editingLine.code);
            return e?.kind === "item" && editingLine.kind === "item" ? (e.category ?? null) : null;
          })())}
          onChange={(l) => setLines((ls) => ls.map((x) => (x.key === l.key ? l : x)))}
          onRemove={() => {
            setLines((ls) => ls.filter((x) => x.key !== editingLine.key));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
          onDone={editing?.chain ? () => (nextBad ? setEditing({ ...editing, key: nextBad.key }) : setEditing(null)) : undefined}
          next={editing?.chain && nextBad && !lineProblem(editingLine, index) ? `Próximo: ${nextBad.name}` : undefined}
        />
      )}

      {free && (free.key === null || freeLine) && (
        <FreeLineSheet
          key={free.key ?? "novo"}
          tag={free.tag}
          line={freeLine}
          sectors={config.sectors}
          onSave={(l) => {
            setLines((ls) => (ls.some((x) => x.key === l.key) ? ls.map((x) => (x.key === l.key ? l : x)) : [...ls, l]));
            if (!freeLine) setToast({ text: l.tag === "obs" ? "Observação na comanda" : `+${l.qty} ${l.name} (avulso)`, key: l.key, before: lines });
            setFree(null);
            later(() => searchInput.current?.focus({ preventScroll: true }));
          }}
          onRemove={() => {
            setLines((ls) => ls.filter((x) => x.key !== free.key));
            setFree(null);
          }}
          onClose={() => setFree(null)}
        />
      )}

      {picker && (
        <ComboPicker
          key={picker.code}
          combo={picker}
          qty={pickerQty}
          onConfirm={(picks) => {
            const combo = picker;
            setPicker(null);
            addCombo(combo, picks, pickerQty);
          }}
          onCancel={() => setPicker(null)}
        />
      )}

      {showFavs && (
        <FavoritesSheet
          menu={menu}
          keys={favKeys}
          onToggle={toggleFav}
          recents={recentsOn}
          onRecents={toggleRecents}
          onClose={() => {
            setShowFavs(false);
            setFavDraft(null);
          }}
        />
      )}
      {openList && (
        <OpenListSheet
          tab={openList.tab}
          text={openList.text}
          services={services}
          onConsult={setLookup}
          onLaunch={(n) => launchFromLookup(n, true)}
          onTable={(t) => {
            setOpenList(null);
            openTables([t]);
          }}
          onClose={() => {
            setOpenList(null);
            later(() => comandaInput.current?.focus());
          }}
        />
      )}
      {lookup !== null && <ComandaLookup number={lookup} services={services} catalog={catalog} onLaunch={launchFromLookup} onRepeat={(o) => repeat(lookup, o)} onDivide={(numbers) => {
        setLookup(null);
        setOpenList(null);
        setDivide({ text: numbers.join(","), by: "comanda", exact: true });
      }} onClose={() => setLookup(null)} />}

      {handOut && services.openEmptyComanda && (
        <HandOutSheet
          services={{ subscribeOpenComandas: services.subscribeOpenComandas, openEmptyComanda: services.openEmptyComanda }}
          byName={me.name ?? undefined}
          onClose={() => setHandOut(false)}
        />
      )}

      {askName && uid && (
        <BottomSheet title="Nome do garçom" subtitle="Sai impresso em cada pedido, como quem lançou. Dá para trocar depois no menu lateral." onClose={() => setAskName(false)} autoFocus="input">
          <AdminNameEditor
            initial=""
            label="Nome do garçom"
            onSave={async (name) => {
              await AdminRepository.setName(uid, name);
              addAlert(`Nome salvo: ${name}. Agora é só enviar.`);
            }}
            onClose={() => setAskName(false)}
          />
        </BottomSheet>
      )}
    </section>
    </>
  );
}
