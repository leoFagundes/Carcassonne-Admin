"use client";

/**
 * Contas da mesa (Ao vivo): cada comanda ganha o número da conta em que vai
 * pagar; comandas com o mesmo número viram uma conta só. O resumo mostra o
 * total de cada conta com as regras (combo e desconto de consumo só valem
 * entre as comandas da mesma conta). Imprimir as contas, abrir uma para
 * ajustar antes, ou só separar. Vinda do Fechar conta (onApply), só devolve os
 * grupos: a separação acontece lá, na mesma tela.
 * Por comanda: Aniversariante (a entrada sai pela regra; grava na hora, na
 * comanda) e Cortesia… (itens por conta da casa; grava com as contas).
 * Teclado (com o foco em qualquer lugar da janela; a comanda marcada é a da vez):
 * ↑/↓ trocam de comanda, ←/→ ou 1–9 põem na conta, + (ou N) abre conta nova,
 * A marca o aniversariante, C abre a cortesia, Ctrl+Enter imprime, Esc fecha sem mudar nada.
 * Desenho: docs/superpowers/specs/2026-12-15-mesas-juntas-contas-da-mesa-design.md
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuCake, LuGift, LuLoaderCircle, LuLock, LuPlus, LuPrinter, LuReceiptText } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { billLinesFromOrders, type Adjustment } from "@/pedidos/bill";
import type { ClosingRules } from "@/pedidos/closingRules";
import { findSector } from "@/pedidos/config";
import { MAX_COMANDAS_PER_CONTA } from "@/pedidos/contas";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { leaveLock, pendingFor, type PendingConta } from "@/pedidos/pendingConta";
import { sameWorkday } from "@/pedidos/workday";
import { groupIds, initialAssign, lockedIds, normalizeAssign, planGroups, ruleNotes, withContaMates } from "@/pedidos/tableContas";
import { coveredEntradas, liveValue, liveValueText } from "@/pedidos/liveTotal";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";
import { LayerKeydown, isTypingTarget } from "../lancar/layers";
import { computeGroups, groupsImpact, saveGroups } from "./contasMesaSave";
import CortesiaSheet from "./cortesiaSheet";
import type { LiveBilling } from "./liveComandas";

type Props = {
  title: string;
  /** As comandas com que a tela abriu (a mesa, ou as da conta do fechamento). */
  start: Comanda[];
  /** Todas as abertas (as de outra mesa que estão numa conta junta com estas também entram). */
  open: Comanda[];
  pendings: PendingConta[];
  rules: ClosingRules | null;
  billing: LiveBilling;
  /** Gravou e quer abrir o fechamento desta conta. */
  onOpen?: (list: Comanda[]) => void;
  /** Vinda do Fechar conta: como as contas estão agora (no lugar das contas gravadas). */
  initial?: string[][];
  /** Vinda do Fechar conta: comandas de contas com pagamento (não mudam de conta). */
  locked?: string[];
  /** Vinda do Fechar conta: devolve os grupos, sem gravar nada. */
  onApply?: (groups: string[][], print: boolean) => void;
  onClose: () => void;
};

const MAX_CONTAS = 9;

const newGrupo = () => Math.random().toString(36).slice(2, 12);

export default function ContasMesa({ title, start, open, pendings, rules, billing, onOpen, initial, locked: lockedList, onApply, onClose }: Props) {
  const { addAlert } = useAlert();
  // As comandas da tela: as do começo e as das contas juntas que tocam nelas
  const [ids, setIds] = useState<string[]>(() => {
    if (initial) return initial.flat().filter((id) => open.some((c) => c.id === id));
    return withContaMates(start.map((c) => c.id), pendings).filter((id) => open.some((c) => c.id === id));
  });
  const byId = useMemo(() => new Map(open.map((c) => [c.id, c])), [open]);
  const relevant = useMemo(() => pendings.filter((p) => p.comandaIds.some((id) => ids.includes(id))), [pendings, ids]);
  const locked = useMemo(() => (lockedList ? new Set(lockedList) : lockedIds(relevant)), [lockedList, relevant]);

  const [assign, setAssign] = useState<number[]>(() =>
    normalizeAssign(initial ? ids.map((id) => Math.max(0, initial.findIndex((g) => g.includes(id)))) : initialAssign(ids, relevant)),
  );
  const [busy, setBusy] = useState<"print" | "save" | null>(null);
  // Cortesias escolhidas aqui (por comanda): entram nas contas ao gravar
  const [cortesias, setCortesias] = useState<Record<string, Adjustment[]>>({});
  const [cortesiaFor, setCortesiaFor] = useState<string | null>(null);
  const [anivBusy, setAnivBusy] = useState<string | null>(null);
  const [askClose, setAskClose] = useState(false);
  const pendingCortesias = Object.keys(cortesias).length > 0;
  const close = () => {
    if (pendingCortesias && !askClose) return setAskClose(true);
    onClose();
  };
  const [failed, setFailed] = useState<string>("");
  // Pôr outra comanda no grupo (número)
  const [other, setOther] = useState("");
  const [otherError, setOtherError] = useState("");
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  // A comanda que o teclado mexe (marcada na lista)
  const [rowAt, setRowAt] = useState(0);

  // Pedidos de cada comanda, ao vivo (o total muda se chegar pedido)
  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [ordersFailed, setOrdersFailed] = useState(false);
  useEffect(() => {
    const stops = ids.map((id) =>
      billing.services.subscribeComandaOrders(
        id,
        (list) => setOrders((p) => ({ ...p, [id]: list })),
        (e) => {
          console.error("Erro ao ler os pedidos da comanda:", e);
          setOrdersFailed(true);
        },
      ),
    );
    return () => stops.forEach((s) => s());
  }, [ids, billing.services]);

  // Comanda fechada em outro lugar: sai da tela
  const shownIdx = ids.map((id, i) => (byId.has(id) ? i : -1)).filter((i) => i >= 0);
  const shownIds = shownIdx.map((i) => ids[i]);
  const shownAssign = normalizeAssign(shownIdx.map((i) => assign[i]));
  const groups = groupIds(shownIds, shownAssign);
  const count = groups.length;
  const { plans, drop } = planGroups(groups, relevant);
  const loading = !rules || shownIds.some((id) => !orders[id]);
  // Conta com pagamento ou item dividido que muda: o que avisar antes de gravar
  const { results, impact } = useMemo(
    () => {
      if (loading || !rules) return { results: null, impact: null };
      const input = { plans, byId, orders, rules, combos: billing.combos, from: relevant, cortesias };
      const list = computeGroups(input);
      return { results: list, impact: groupsImpact(input, list) };
    },
    // plans muda a cada render; o que importa são os grupos e os dados
    [loading, rules, JSON.stringify(groups), relevant, orders, byId, billing.combos, cortesias],
  );
  const bills = results?.map((r) => r.bill) ?? null;
  // Entradas que o Passaporte de um combo já cobre, nas contas como estão agora nesta janela
  const covered = new Set(plans.flatMap((p) => [...coveredEntradas(p.ids.map((id) => byId.get(id)!), Object.fromEntries(p.ids.map((id) => [id, billLinesFromOrders(orders[id] ?? [])])), [{ comandaIds: p.ids, adjustments: p.pending?.adjustments ?? [] }], rules, 0)]));
  const lineIdsOf = (id: string) => new Set(billLinesFromOrders(orders[id] ?? []).map((l) => l.id));
  /** As cortesias de itens da comanda, como a conta dela está agora. */
  const cortesiasOf = (id: string): Adjustment[] => {
    const i = plans.findIndex((p) => p.ids.includes(id));
    const lines = lineIdsOf(id);
    return (results?.[i]?.state.adjustments ?? []).filter((a) => a.mode === "cortesia" && a.target.kind === "linha" && lines.has(a.target.lineId));
  };
  async function toggleAniv(c: Comanda) {
    if (!billing.services.setComandaAniversariante || anivBusy) return;
    setAnivBusy(c.id);
    try {
      await billing.services.setComandaAniversariante(c.id, !c.aniversariante);
    } catch (e) {
      console.error("Erro ao marcar o aniversariante:", e);
      addAlert("Não foi possível marcar o aniversariante. Confira a internet.");
    } finally {
      setAnivBusy(null);
    }
  }
  const already = (i: number) => plans[i].status === "igual" && !!plans[i].pending && plans[i].pending!.printedAt !== null;
  const toPrint = plans.filter((_, i) => !already(i)).length;
  const tooBig = groups.find((g) => g.length > MAX_COMANDAS_PER_CONTA);
  const sector = findSector(billing.sectors, rules?.billSector) ?? billing.sectors[0] ?? "Bar";

  function put(id: string, n: number) {
    const i = ids.indexOf(id);
    if (i < 0 || locked.has(id) || n > MAX_CONTAS - 1) return;
    setFailed("");
    setAssign((a) => {
      // Trabalha nos números da tela (sem as que fecharam) e volta para a lista toda
      const shown = normalizeAssign(shownIdx.map((k) => a[k]));
      const j = shownIds.indexOf(id);
      shown[j] = n;
      const norm = normalizeAssign(shown);
      const next = [...a];
      shownIdx.forEach((k, x) => (next[k] = norm[x]));
      return next;
    });
  }

  /** Comanda de fora: entra com a conta dela (se já tinha, vem a conta inteira); depois é só tocar no número. */
  function addOther() {
    const n = Number(other);
    const c = open.find((x) => x.number === n);
    if (!other || !c) return setOtherError(other ? `A comanda ${n} não está aberta.` : "Digite o número da comanda.");
    if (shownIds.includes(c.id)) return setOtherError(`A ${n} já está aqui.`);
    const fresh = withContaMates([c.id], pendings).filter((id) => byId.has(id) && !ids.includes(id));
    if (!sameWorkday([...shownIds, ...fresh].map((id) => byId.get(id)!))) return setOtherError(`A ${n} é de outro dia: não entra neste grupo.`);
    const more = initialAssign(fresh, pendings);
    if (count + new Set(more).size > MAX_CONTAS) return setOtherError(`Um grupo vai até ${MAX_CONTAS} contas.`);
    const base = Math.max(-1, ...assign) + 1;
    setIds((list) => [...list, ...fresh]);
    setAssign((a) => [...a, ...more.map((k) => base + k)]);
    setRowAt(shownIds.length);
    setOther("");
    setOtherError("");
  }

  const focusRow = (j: number) => rowRefs.current[j]?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus();

  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      return void run("print");
    }
    if (e.ctrlKey || e.altKey || e.metaKey || isTypingTarget(e.target) || !shownIds.length) return;
    const j = Math.min(rowAt, shownIds.length - 1);
    const id = shownIds[j];
    const at = shownAssign[j];
    const k = e.key.toLowerCase();
    const go = (n: number) => {
      e.preventDefault();
      put(id, n);
      requestAnimationFrame(() => focusRow(j));
    };
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(shownIds.length - 1, j + (e.key === "ArrowDown" ? 1 : -1)));
      setRowAt(next);
      focusRow(next);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") go(Math.max(0, Math.min(count, at + (e.key === "ArrowRight" ? 1 : -1))));
    else if (/^[1-9]$/.test(e.key)) go(Math.min(count, Number(e.key) - 1));
    else if (e.key === "+" || k === "n") go(count);
    else if (k === "a" && billing.services.setComandaAniversariante && !busy) {
      e.preventDefault();
      const c = byId.get(id);
      if (c) void toggleAniv(c);
    } else if (k === "c" && billing.canDiscount && !onApply && !busy && orders[id] && !locked.has(id)) {
      e.preventDefault();
      setCortesiaFor(id);
    }
  }

  async function run(mode: "print" | "save", openIdx?: number) {
    if (busy || loading || !rules) return;
    if (tooBig) return setFailed(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (onApply) return onApply(groups, mode === "print");
    if (impact?.blocked) return setFailed(`${impact.blocked} Mudar no fechamento.`);
    setBusy(mode);
    setFailed("");
    const r = await saveGroups({ plans, drop, byId, orders, rules, combos: billing.combos, byName: billing.myName, sector, print: mode === "print", services: billing.services, from: relevant, cortesias,
      // Duas contas ou mais: todas no mesmo grupo (o fechamento abre as do grupo juntas)
      grupo: plans.length > 1 ? (relevant.find((p) => p.grupo)?.grupo ?? newGrupo()) : null,
    });
    setBusy(null);
    if (!r.failed.length) setCortesias({});
    if (r.failed.length) {
      setFailed(r.failed.map((f) => `${f.numbers.join("+")}: ${f.message}`).join(" · "));
      return;
    }
    if (openIdx !== undefined && onOpen) {
      onOpen(plans[openIdx].ids.map((id) => byId.get(id)!).filter(Boolean));
      return;
    }
    addAlert(mode === "print" ? (r.printed === 1 ? `1 conta enviada para a impressora (${sector}).` : `${r.printed} contas enviadas para a impressora (${sector}).`) : plans.length > 1 ? "Contas separadas." : "Conta gravada.");
    onClose();
  }

  const lockWhy = (id: string) => leaveLock(pendingFor(relevant, id), id) ?? "Conta com pagamento lançado: mudar no fechamento";
  const statusOf = (id: string) => {
    const p = pendingFor(relevant, id);
    if (!p) return null;
    if (p.payments.length) return { text: "tem pagamento", tone: "text-orange-200" };
    if (leaveLock(p, id)) return { text: "item dividido", tone: "text-orange-200" };
    return p.printedAt === null ? { text: "em montagem", tone: "text-sky-200" } : { text: "conta impressa", tone: "text-amber-200" };
  };

  return (
    <>
    <BottomSheet
      tall
      wide
      title={title}
      subtitle="Toque no número da conta de cada comanda. Mesmo número = mesma conta."
      onClose={close}
      autoFocus='[data-contas] [role="radio"][aria-checked="true"]'
      footer={
        <div className="flex flex-col gap-2">
          {askClose && (
            <p role="alert" className="rounded-lg border border-orange-300/35 bg-orange-300/[0.07] px-3 py-2 text-xs text-orange-100">
              As cortesias escolhidas ainda não foram gravadas: <strong>{count === 1 ? "Só gravar" : "Só separar"}</strong> ou <strong>Imprimir</strong> grava. Fechar de novo descarta.
            </p>
          )}
          {(failed || ordersFailed) && (
            <p role="alert" className="rounded-lg border border-invalid-color/30 bg-invalid-color/10 px-3 py-2 text-xs text-invalid-color">
              {failed || "Não foi possível ler os pedidos. Confira a internet."}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void run("save")}
              disabled={!!busy || loading}
              title={onApply ? "Separa as contas no fechamento, sem imprimir" : "Grava as contas sem imprimir (as juntas ficam em montagem)"}
              className="h-12 cursor-pointer rounded-xl border border-primary-gold/30 px-4 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:opacity-50"
            >
              {busy === "save" ? "Gravando…" : onApply ? "Separar" : count === 1 ? "Só gravar" : "Só separar"}
            </button>
            <button
              type="button"
              onClick={() => void run("print")}
              disabled={!!busy || loading || (!toPrint && !onApply)}
              title="Ctrl+Enter"
              className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50 sm:flex-none"
            >
              <LuPrinter size={17} aria-hidden />
              {busy === "print" ? "Imprimindo…" : onApply ? "Separar e imprimir" : !toPrint ? "Tudo já impresso" : toPrint === 1 ? "Imprimir 1 conta" : `Imprimir as ${toPrint} contas`}
            </button>
          </div>
        </div>
      }
    >
      <div
        className="flex flex-col gap-5"
        data-contas
      >
        <LayerKeydown onKey={onKey} />
        {/* Comandas: o número da conta de cada uma */}
        <ul className="flex flex-col gap-1.5" aria-label="Comandas e a conta de cada uma">
          {shownIds.map((id, j) => {
            const c = byId.get(id)!;
            const cur = shownAssign[j];
            const isLocked = locked.has(id);
            const st = statusOf(id);
            const on = j === Math.min(rowAt, shownIds.length - 1);
            return (
              <li
                key={id}
                aria-current={on || undefined}
                onFocusCapture={() => setRowAt(j)}
                onPointerDownCapture={() => setRowAt(j)}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-secondary-black/50 px-3 py-2 ${on ? "border-primary-gold/60" : "border-primary-gold/15"}`}
              >
                <span className="flex min-w-0 flex-1 flex-col leading-tight sm:min-w-[6.5rem] sm:flex-none">
                  <span className="font-mono text-lg font-bold text-primary-gold">{c.number}</span>
                  <span className="text-[11px] text-primary-gold/65 tabular-nums">
                    mesa {c.table} · {liveValueText(liveValue([c], rules, c.openedAt ?? 0, covered))}
                    {st && <span className={`ml-1 ${st.tone}`}>· {st.text}</span>}
                  </span>
                </span>
                {/* No celular, só os ícones ao lado da comanda; os números das contas na linha de baixo */}
                <span className="flex shrink-0 items-center gap-1.5 empty:hidden">
                  {billing.services.setComandaAniversariante && (
                    <button
                      type="button"
                      tabIndex={-1}
                      role="switch"
                      aria-checked={c.aniversariante}
                      disabled={!!anivBusy || !!busy}
                      onClick={() => void toggleAniv(c)}
                      aria-label={`Aniversariante na comanda ${c.number}`}
                      title={c.aniversariante ? "Aniversariante: a entrada sai pela regra (tocar tira)" : "Marcar como aniversariante: a entrada sai pela regra"}
                      className={`flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors disabled:opacity-60 sm:h-8 ${
                        c.aniversariante ? "border-pink-300/50 bg-pink-300/15 text-pink-100" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold"
                      }`}
                    >
                      {anivBusy === c.id ? <LuLoaderCircle size={13} className="animate-spin" aria-hidden /> : <LuCake size={13} aria-hidden className="max-sm:size-4" />} <span className="max-sm:hidden">Aniversariante</span>
                    </button>
                  )}
                  {billing.canDiscount && !onApply && (() => {
                    const n = cortesiasOf(id).reduce((t, a) => t + (a.target.kind === "linha" ? a.target.qty : 0), 0);
                    return (
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={!!busy || !orders[id] || isLocked}
                        onClick={() => setCortesiaFor(id)}
                        aria-label={`Cortesia na comanda ${c.number}${n ? `: ${n}` : ""}`}
                        title={isLocked ? lockWhy(id) : "Escolher itens por conta da casa"}
                        className={`flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors disabled:opacity-50 sm:h-8 ${
                          n ? "border-pink-300/50 bg-pink-300/15 text-pink-100" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold"
                        }`}
                      >
                        <LuGift size={13} aria-hidden className="max-sm:size-4" /> <span className="max-sm:hidden">{n ? `Cortesia (${n})` : "Cortesia…"}</span>
                        {n > 0 && <span className="sm:hidden">{n}</span>}
                      </button>
                    );
                  })()}
                </span>
                <div
                  ref={(el) => {
                    rowRefs.current[j] = el;
                  }}
                  role="radiogroup"
                  aria-label={`Conta da comanda ${c.number}`}
                  className="flex min-w-0 basis-full flex-wrap items-center gap-1.5 sm:ml-auto sm:basis-auto sm:justify-end"
                >
                  {isLocked && <LuLock size={13} className="text-orange-200/70" aria-label={lockWhy(id)} />}
                  {Array.from({ length: count }, (_, n) => {
                    const on = cur === n;
                    const blocked = !on && isLocked;
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={`Conta ${n + 1}`}
                        tabIndex={on ? 0 : -1}
                        disabled={blocked || !!busy}
                        title={blocked ? lockWhy(id) : `Conta ${n + 1}`}
                        onClick={() => put(id, n)}
                        className={`h-10 w-10 cursor-pointer rounded-lg border text-base font-bold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                          on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/25 text-primary-gold/70 hover:border-primary-gold/60 hover:text-primary-gold"
                        }`}
                      >
                        {n + 1}
                      </button>
                    );
                  })}
                  {count < MAX_CONTAS && !isLocked && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => put(id, count)}
                      disabled={!!busy}
                      aria-label={`Pôr a comanda ${c.number} numa conta nova`}
                      title="Conta nova (+)"
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-dashed border-primary-gold/30 text-primary-gold/70 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:opacity-50"
                    >
                      <LuPlus size={15} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {!onApply && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addOther();
            }}
            className="-mt-3 flex flex-wrap items-center gap-2"
          >
            <input
              value={other}
              onChange={(e) => {
                setOther(e.target.value.replace(/\D/g, "").slice(0, 5));
                setOtherError("");
              }}
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Pôr outra comanda"
              aria-label="Pôr outra comanda neste grupo (número)"
              className="h-10 min-w-0 flex-[1_1_10rem] rounded-lg border border-dashed border-primary-gold/35 bg-primary-black/50 px-3 text-sm text-primary-gold outline-none placeholder:text-primary-gold/55 focus:border-solid focus:border-primary-gold sm:max-w-56"
            />
            <button type="submit" disabled={!!busy || !other} className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/35 px-3 text-sm font-semibold text-primary-gold/85 hover:border-primary-gold hover:text-primary-gold disabled:cursor-default disabled:opacity-40">
              <LuPlus size={14} aria-hidden /> Pôr
            </button>
            {otherError && <span role="alert" className="text-xs text-orange-200">{otherError}</span>}
          </form>
        )}

        {/* Resumo: cada conta com o total pelas regras */}
        <section aria-label="Resumo das contas" className="flex flex-col gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70">
            {count === 1 ? "Uma conta só" : `${count} contas`}
          </h3>
          <ul className="flex flex-col gap-2">
            {plans.map((p, i) => {
              const bill = bills?.[i] ?? null;
              const notes = bill ? ruleNotes(bill) : [];
              const numbers = p.ids.map((id) => byId.get(id)?.number).join(" + ");
              const tag = already(i)
                ? { text: "impressa", tone: "bg-amber-300/15 text-amber-200" }
                : p.pending?.printedAt != null
                  ? { text: "impressa · muda", tone: "bg-orange-300/15 text-orange-200" }
                  : null;
              return (
                <li key={p.ids.join()} className="flex items-center gap-3 rounded-xl border border-primary-gold/20 bg-primary-gold/[0.04] px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-gold/15 text-base font-bold text-primary-gold tabular-nums">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-primary-gold">
                      <span className="font-mono">{numbers}</span>
                      {tag && <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tag.tone}`}>{tag.text}</span>}
                    </span>
                    <span className="text-[11px] text-primary-gold/70">{notes.length ? notes.join(" · ") : p.ids.length > 1 ? "sem combo nem desconto de consumo" : " "}</span>
                  </span>
                  <span className="shrink-0 text-right text-base font-bold text-primary-gold tabular-nums">{bill ? formatBRL(bill.totalCents) : "…"}</span>
                  {onOpen && (
                  <button
                    type="button"
                    onClick={() => void run("save", i)}
                    disabled={!!busy || loading}
                    title="Grava as contas e abre o fechamento desta (desconto, cortesia, combo na mão)"
                    className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-primary-gold/25 px-2.5 text-xs font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:opacity-50"
                  >
                    <LuReceiptText size={13} aria-hidden /> Abrir
                  </button>
                  )}
                </li>
              );
            })}
          </ul>
          {impact && (impact.notes.length > 0 || impact.blocked) && (
            <div role="status" className="flex flex-col gap-1 rounded-xl border border-orange-300/35 bg-orange-300/[0.07] px-3 py-2.5 text-xs leading-relaxed text-orange-100">
              {impact.notes.map((n) => (
                <p key={n}>{n}</p>
              ))}
              {impact.blocked && !onApply && <p className="font-semibold">{impact.blocked} Mudar no fechamento.</p>}
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-primary-gold/60">
            Entrada, serviço, combos e desconto de consumo valem dentro de cada conta. Aniversariante grava na hora; as cortesias, ao imprimir, separar ou abrir.{" "}
            <span className="hidden md:inline">Teclado (vale para a comanda marcada): ↑ ↓ trocam de comanda, ← → ou 1 a 9 escolhem a conta, + abre uma nova{billing.services.setComandaAniversariante ? ", A marca o aniversariante" : ""}{billing.canDiscount && !onApply ? ", C abre a cortesia" : ""}, Ctrl+Enter {onApply ? "separa e imprime" : "imprime"}.</span>
          </p>
        </section>
      </div>
    </BottomSheet>
      {cortesiaFor && byId.get(cortesiaFor) && (
        <CortesiaSheet
          number={byId.get(cortesiaFor)!.number}
          lines={billLinesFromOrders(orders[cortesiaFor] ?? [])}
          current={cortesiasOf(cortesiaFor)}
          byName={billing.myName}
          onApply={(list) => {
            const id = cortesiaFor;
            setCortesias((c) => ({ ...c, [id]: list }));
            setAskClose(false);
            setCortesiaFor(null);
          }}
          onClose={() => setCortesiaFor(null)}
        />
      )}
    </>
  );
}
