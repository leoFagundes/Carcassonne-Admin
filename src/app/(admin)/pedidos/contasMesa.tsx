"use client";

/**
 * Contas da mesa (Ao vivo): cada comanda ganha o número da conta em que vai
 * pagar; comandas com o mesmo número viram uma conta só. O resumo mostra o
 * total de cada conta com as regras (combo e desconto de consumo só valem
 * entre as comandas da mesma conta). Imprimir as contas, abrir uma para
 * ajustar antes, ou só separar. Vinda do Fechar conta (onApply), só devolve os
 * grupos: a separação acontece lá, na mesma tela.
 * Teclado: ↑/↓ trocam de comanda, 1–9 põem na conta, + (ou N) abre conta nova,
 * Ctrl+Enter imprime, Esc fecha sem mudar nada.
 * Desenho: docs/superpowers/specs/2026-12-15-mesas-juntas-contas-da-mesa-design.md
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuLock, LuPlus, LuPrinter, LuReceiptText } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { ClosingRules } from "@/pedidos/closingRules";
import { findSector } from "@/pedidos/config";
import { MAX_COMANDAS_PER_CONTA } from "@/pedidos/contas";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { pendingFor, type PendingConta } from "@/pedidos/pendingConta";
import { groupIds, initialAssign, lockedIds, normalizeAssign, planGroups, ruleNotes } from "@/pedidos/tableContas";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";
import { groupBill, saveGroups } from "./contasMesaSave";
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
  const [ids] = useState<string[]>(() => {
    if (initial) return initial.flat().filter((id) => open.some((c) => c.id === id));
    const startIds = start.map((c) => c.id);
    const extra = pendings.filter((p) => p.comandaIds.some((id) => startIds.includes(id))).flatMap((p) => p.comandaIds);
    return [...new Set([...startIds, ...extra])].filter((id) => open.some((c) => c.id === id));
  });
  const byId = useMemo(() => new Map(open.map((c) => [c.id, c])), [open]);
  const relevant = useMemo(() => pendings.filter((p) => p.comandaIds.some((id) => ids.includes(id))), [pendings, ids]);
  const locked = useMemo(() => (lockedList ? new Set(lockedList) : lockedIds(relevant)), [lockedList, relevant]);

  const [assign, setAssign] = useState<number[]>(() =>
    normalizeAssign(initial ? ids.map((id) => Math.max(0, initial.findIndex((g) => g.includes(id)))) : initialAssign(ids, relevant)),
  );
  const [busy, setBusy] = useState<"print" | "save" | null>(null);
  const [failed, setFailed] = useState<string>("");
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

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
  const bills = useMemo(
    () => (loading || !rules ? null : plans.map((p) => groupBill(p.ids, p.pending, byId, orders, rules, billing.combos).bill)),
    // plans muda a cada render; o que importa são os grupos e os dados
    [loading, rules, JSON.stringify(groups), relevant, orders, byId, billing.combos],
  );
  const lockedConta = new Set(shownIds.flatMap((id, i) => (locked.has(id) ? [shownAssign[i]] : [])));
  const already = (i: number) => plans[i].status === "igual" && !!plans[i].pending && plans[i].pending!.printedAt !== null;
  const toPrint = plans.filter((_, i) => !already(i)).length;
  const tooBig = groups.find((g) => g.length > MAX_COMANDAS_PER_CONTA);
  const sector = findSector(billing.sectors, rules?.billSector) ?? billing.sectors[0] ?? "Bar";

  function put(id: string, n: number) {
    const i = ids.indexOf(id);
    if (i < 0 || locked.has(id) || n > MAX_CONTAS - 1) return;
    // Conta com pagamento não recebe comanda nova por aqui
    if (lockedConta.has(n) && !locked.has(id)) return;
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

  const focusRow = (j: number) => rowRefs.current[j]?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();

  function rowKeys(e: React.KeyboardEvent, j: number) {
    const id = shownIds[j];
    const cur = shownAssign[j];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(Math.max(0, Math.min(shownIds.length - 1, j + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      put(id, Math.max(0, Math.min(count, cur + (e.key === "ArrowRight" ? 1 : -1))));
      requestAnimationFrame(() => focusRow(j));
    } else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      put(id, Math.min(count, Number(e.key) - 1));
      requestAnimationFrame(() => focusRow(j));
    } else if ((e.key === "+" || e.key.toLowerCase() === "n") && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      put(id, count);
      requestAnimationFrame(() => focusRow(j));
    }
  }

  async function run(mode: "print" | "save", openIdx?: number) {
    if (busy || loading || !rules) return;
    if (tooBig) return setFailed(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (onApply) return onApply(groups, mode === "print");
    setBusy(mode);
    setFailed("");
    const r = await saveGroups({ plans, drop, byId, orders, rules, combos: billing.combos, byName: billing.myName, sector, print: mode === "print", services: billing.services,
      // Duas contas ou mais: todas no mesmo grupo (o fechamento abre as do grupo juntas)
      grupo: plans.length > 1 ? (relevant.find((p) => p.grupo)?.grupo ?? newGrupo()) : null,
    });
    setBusy(null);
    if (r.failed.length) {
      setFailed(r.failed.map((f) => `${f.numbers.join("+")}: ${f.message}`).join(" · "));
      return;
    }
    if (openIdx !== undefined && onOpen) {
      onOpen(plans[openIdx].ids.map((id) => byId.get(id)!).filter(Boolean));
      return;
    }
    addAlert(mode === "print" ? (r.printed === 1 ? `1 conta enviada para a impressora (${sector}).` : `${r.printed} contas enviadas para a impressora (${sector}).`) : "Contas separadas.");
    onClose();
  }

  const statusOf = (id: string) => {
    const p = pendingFor(relevant, id);
    if (!p) return null;
    if (p.payments.length) return { text: "tem pagamento", tone: "text-orange-200" };
    return p.printedAt === null ? { text: "em montagem", tone: "text-sky-200" } : { text: "conta impressa", tone: "text-amber-200" };
  };

  return (
    <BottomSheet
      tall
      wide
      title={title}
      subtitle="Toque no número da conta de cada comanda. Mesmo número = mesma conta."
      onClose={onClose}
      autoFocus='[data-contas] [aria-checked="true"]'
      footer={
        <div className="flex flex-col gap-2" onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), void run("print"))}>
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
              {busy === "save" ? "Gravando…" : onApply ? "Separar" : "Só separar"}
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
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void run("print");
          }
        }}
      >
        {/* Comandas: o número da conta de cada uma */}
        <ul className="flex flex-col gap-1.5" aria-label="Comandas e a conta de cada uma">
          {shownIds.map((id, j) => {
            const c = byId.get(id)!;
            const cur = shownAssign[j];
            const isLocked = locked.has(id);
            const st = statusOf(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-primary-gold/15 bg-secondary-black/50 px-3 py-2">
                <span className="flex min-w-[6.5rem] flex-col leading-tight">
                  <span className="font-mono text-lg font-bold text-primary-gold">{c.number}</span>
                  <span className="text-[11px] text-primary-gold/50 tabular-nums">
                    mesa {c.table} · {formatBRL(c.totalCents)}
                    {st && <span className={`ml-1 ${st.tone}`}>· {st.text}</span>}
                  </span>
                </span>
                <div
                  ref={(el) => {
                    rowRefs.current[j] = el;
                  }}
                  role="radiogroup"
                  aria-label={`Conta da comanda ${c.number}`}
                  onKeyDown={(e) => rowKeys(e, j)}
                  className="ml-auto flex flex-wrap items-center gap-1.5"
                >
                  {isLocked && <LuLock size={13} className="text-orange-200/70" aria-label="Tem pagamento: mudar no fechamento" />}
                  {Array.from({ length: count }, (_, n) => {
                    const on = cur === n;
                    const blocked = !on && (isLocked || (lockedConta.has(n) && !isLocked));
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={`Conta ${n + 1}`}
                        tabIndex={on ? 0 : -1}
                        disabled={blocked || !!busy}
                        title={blocked ? (isLocked ? "Tem pagamento lançado: mudar no fechamento" : "Esta conta tem pagamento lançado") : `Conta ${n + 1}`}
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
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-dashed border-primary-gold/30 text-primary-gold/55 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:opacity-50"
                    >
                      <LuPlus size={15} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Resumo: cada conta com o total pelas regras */}
        <section aria-label="Resumo das contas" className="flex flex-col gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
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
                    <span className="truncate text-[11px] text-primary-gold/55">{notes.length ? notes.join(" · ") : p.ids.length > 1 ? "sem combo nem desconto de consumo" : " "}</span>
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
          <p className="text-[11px] leading-relaxed text-primary-gold/45">
            Entrada, serviço, combos e desconto de consumo valem dentro de cada conta.{" "}
            <span className="hidden md:inline">Teclado: ↑ ↓ trocam de comanda, 1 a 9 escolhem a conta, + abre uma nova, Ctrl+Enter {onApply ? "separa e imprime" : "imprime"}.</span>
          </p>
        </section>
      </div>
    </BottomSheet>
  );
}
