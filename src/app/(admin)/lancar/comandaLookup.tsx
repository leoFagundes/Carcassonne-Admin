"use client";

/**
 * Consulta rápida da comanda (tela do garçom), só para ler: mesa, quem abriu,
 * a prévia da conta (mesmo cálculo do fechamento: entrada do dia, combos
 * automáticos, desconto por consumo e serviço) e, em "Quem lançou", os envios com
 * filtro por garçom. Se não está aberta,
 * diz se fechou hoje. "Dividir conta" abre a divisão já com esta comanda
 * (ou a conta junta dela).
 * Enter = lançar nesta comanda; Esc fecha.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuLink, LuPackage, LuPlus, LuReceiptText } from "react-icons/lu";
import { workdayStartMs, type ClosingRules } from "@/pedidos/closingRules";
import { workdayTurnHour } from "@/pedidos/turnHour";
import { comandaPreview, lastClosedToday } from "@/pedidos/lookup";
import { closingCombos, type ComboCatalog } from "@/pedidos/manualCombo";
import { comandaKey, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { businessDate } from "@/caixa/dates";
import { formatBRL } from "@/rental/money";
import { TREINO, type findClosedSince, type subscribeComandaOrders, type subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import type { subscribeClosingRules, subscribePendingForComanda } from "@/services/repositories/ContaRepository";
import { pendingChanges, type PendingConta } from "@/pedidos/pendingConta";
import BottomSheet from "./bottomSheet";
import LaunchedList from "./launchedList";
import WaiterFilter from "./waiterFilter";
import { ordersOf } from "@/pedidos/whoLaunched";
import { isFromPreviousDay, staleComandaMessage } from "@/pedidos/workday";

export type LookupServices = {
  subscribeOpenComanda: typeof subscribeOpenComanda;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  findClosedSince: typeof findClosedSince;
  subscribePendingForComanda: typeof subscribePendingForComanda;
};

const hour = (ms: number | null) => (ms === null ? "agora" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));

/** "há 5 min", "há 1 h 20". */
function since(ms: number | null, now: number): string {
  if (ms === null) return "agora";
  const min = Math.max(0, Math.floor((now - ms) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return `há ${h} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
}

type Props = {
  number: number;
  services: LookupServices;
  /** Cadastro (combos que juntam sozinhos na prévia da conta). */
  catalog: ComboCatalog | null;
  /** Lançar nesta comanda (aberta = já sabe a mesa). */
  onLaunch: (number: number, isOpen: boolean) => void;
  /** "Pedir de novo": copia um envio para a comanda que está sendo lançada. */
  onRepeat?: (order: ComandaOrder) => void;
  /** Dividir a conta destes números. */
  onDivide: (numbers: number[]) => void;
  onClose: () => void;
};

export default function ComandaLookup({ number, services, catalog, onLaunch, onRepeat, onDivide, onClose }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // undefined = carregando; null = não está aberta
  const [open, setOpen] = useState<Comanda | null | undefined>(undefined);
  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [closed, setClosed] = useState<Comanda | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  // "Conta" (a prévia) ou "Quem lançou" (os envios, com filtro por garçom)
  const [tab, setTab] = useState<"conta" | "quem">("conta");
  const [waiter, setWaiter] = useState<string | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [showOwn, setShowOwn] = useState(false);
  // Conta impressa desta comanda (aguardando pagamento), se houver
  const [pending, setPending] = useState<PendingConta | null>(null);

  useEffect(() => {
    const fail = (what: string) => (e: Error) => {
      console.error(`Erro ao ler ${what}:`, e);
      setFailed(true);
    };
    const offOpen = services.subscribeOpenComanda(comandaKey(number, TREINO), setOpen, fail("a comanda"));
    const offRules = services.subscribeClosingRules(setRules, fail("as regras do fechamento"));
    return () => {
      offOpen();
      offRules();
    };
  }, [number, services]);

  const openId = open?.id ?? null;
  useEffect(() => {
    if (!openId) return setOrders(null);
    return services.subscribeComandaOrders(openId, setOrders, (e) => {
      console.error("Erro ao ler os pedidos da comanda:", e);
      setFailed(true);
    });
  }, [openId, services]);

  useEffect(() => {
    if (!openId) return setPending(null);
    return services.subscribePendingForComanda(openId, setPending, (e) => console.error("Erro ao ler a conta impressa:", e));
  }, [openId, services]);

  // Não está aberta: fechou hoje?
  useEffect(() => {
    if (open !== null) return;
    let alive = true;
    setClosed(undefined);
    services
      .findClosedSince(workdayStartMs(businessDate(new Date(), workdayTurnHour())))
      .then((list) => alive && setClosed(lastClosedToday(list.filter((c) => c.number === number && c.treino === TREINO), Date.now())))
      .catch((e) => {
        console.error("Erro ao procurar a comanda fechada:", e);
        if (alive) setClosed(null);
      });
    return () => {
      alive = false;
    };
  }, [open, number, services]);

  const billRules = useMemo(() => (rules && catalog ? { ...rules, combos: closingCombos(catalog, rules).filter((c) => c.active) } : rules), [rules, catalog]);
  const bill = useMemo(() => (open && orders && billRules ? comandaPreview(open, orders, billRules) : null), [open, orders, billRules]);
  // Conta ainda sendo montada no computador (juntou, não imprimiu): não tem "mudou depois"
  const pendingChanged = !!pending && pending.printedAt !== null && !!open && pendingChanges(pending, [{ ...open, orderCount: orders?.length ?? open.orderCount }]).length > 0;
  const joined = !!pending && pending.numbers.length > 1;
  const loading = !failed && (open === undefined || (open !== null && (orders === null || rules === null)) || (open === null && closed === undefined));

  const subtitle = open ? (
    <>
      mesa <strong>{open.table}</strong> · aberta {since(open.openedAt, now)}
    </>
  ) : open === null ? (
    "não está aberta"
  ) : (
    "procurando…"
  );

  return (
    <BottomSheet
      tall={!!open}
      title={`Comanda ${number}`}
      subtitle={subtitle}
      onClose={onClose}
      autoFocus="[data-lookup-launch]"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-12 cursor-pointer rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/85 hover:text-primary-gold">
            Fechar
          </button>
          <button
            type="button"
            data-lookup-launch=""
            aria-disabled={open === undefined}
            // Não usa disabled: o botão precisa receber o foco ao abrir (Enter = lançar)
            onClick={() => open !== undefined && onLaunch(number, !!open)}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105 aria-disabled:opacity-50"
          >
            <LuPlus size={17} /> Lançar nesta comanda
          </button>
        </div>
      }
    >
      {failed ? (
        <p className="rounded-lg border border-orange-300/30 px-3 py-2 text-sm text-orange-200">Não deu para ler a comanda. Confira a internet.</p>
      ) : loading ? (
        <div className="flex flex-col gap-2">
          <div className="h-5 w-2/3 animate-pulse rounded bg-primary-gold/10" />
          <div className="h-24 animate-pulse rounded-xl bg-primary-gold/5" />
        </div>
      ) : open === null ? (
        <div className="flex flex-col gap-2 text-sm text-primary-gold/85">
          {closed ? (
            <p>
              Fechada hoje às <strong className="text-primary-gold">{hour(closed.closedAt)}</strong>
              {closed.closedByName ? ` por ${closed.closedByName}` : ""} · mesa {closed.table} · consumo {formatBRL(closed.totalCents)}.
            </p>
          ) : (
            <p>Nada aberto com esse número hoje.</p>
          )}
          <p className="text-[13px] text-primary-gold/80">Para lançar nela, a comanda abre de novo e pede a mesa.</p>
        </div>
      ) : open && bill ? (
        <div className="flex flex-col gap-3">
          {isFromPreviousDay(open, now) && (
            <p role="alert" className="rounded-lg border border-invalid-color/40 bg-invalid-color/10 px-3 py-2 text-sm text-invalid-color">
              {staleComandaMessage(open)}
            </p>
          )}
          {open.customerName && (
            <p className="text-sm text-primary-gold/85 [overflow-wrap:anywhere]">
              Cliente: <strong className="text-primary-gold">{open.customerName}</strong>
            </p>
          )}
          <p className="text-[13px] text-primary-gold/80">
            Abriu: {open.openedByName || "garçom"}, {hour(open.openedAt)}
            {open.orderCount > 1 && ` · último pedido: ${open.lastWaiterName || "garçom"}, ${since(open.lastOrderAt, now)}`}
          </p>

          {orders && orders.length > 0 && (
            <div role="radiogroup" aria-label="O que mostrar" className="flex rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-0.5">
              {(["conta", "quem"] as const).map((t, i) => (
                <button
                  key={t}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={tab === t}
                  tabIndex={tab === t ? 0 : -1}
                  onClick={() => setTab(t)}
                  onKeyDown={(e) => {
                    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                    e.preventDefault();
                    setTab(i ? "conta" : "quem");
                    tabs.current[1 - i]?.focus();
                  }}
                  className={`h-10 min-w-0 flex-1 cursor-pointer truncate rounded-[0.6rem] px-3 text-sm font-semibold transition-colors ${tab === t ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/80 hover:text-primary-gold"}`}
                >
                  {t === "conta" ? "Conta" : "Quem lançou"}
                </button>
              ))}
            </div>
          )}

          {tab === "quem" && orders && orders.length > 0 ? (
            <>
              <WaiterFilter orders={orders} value={waiter} onChange={setWaiter} />
              <LaunchedList orders={ordersOf(orders, waiter)} onRepeat={onRepeat} />
            </>
          ) : (
          <>
          {joined && pending && <JoinedConta pending={pending} current={number} changed={pendingChanged} />}

          {joined && (
            <button
              type="button"
              onClick={() => setShowOwn((v) => !v)}
              aria-expanded={showOwn}
              className="flex h-10 cursor-pointer items-center gap-1.5 self-start rounded-lg px-1 text-[13px] text-primary-gold/80 hover:text-primary-gold"
            >
              <LuChevronDown size={14} className={`transition-transform ${showOwn ? "rotate-180" : ""}`} />
              Só a comanda {number}: prévia de {formatBRL(bill.totalCents)}
            </button>
          )}

          {(!joined || showOwn) && (
          <>
          <ul className="flex flex-col divide-y divide-primary-gold/10 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3" aria-label="Prévia da conta">
            {bill.rows
              .filter((r) => r.adjustment?.mode !== "cancelar")
              .map((r) => (
                <li key={r.key} className="flex items-start gap-2 py-2 text-sm">
                  <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-primary-gold">{r.qty}x</span>
                  <span className="flex min-w-0 flex-1 flex-col leading-snug">
                    <span className="flex items-center gap-1.5 text-primary-gold/90">
                      {r.type === "combo" && <LuPackage size={13} className="shrink-0 text-emerald-300/80" aria-hidden />}
                      {r.label}
                    </span>
                    {r.detail && <span className="text-[13px] text-primary-gold/80">{r.detail}</span>}
                    {r.type === "combo" && <span className="text-[13px] text-emerald-300/80">Combo automático · economia de {formatBRL(r.discountCents)}</span>}
                    {r.auto === "consumo" && <span className="text-[13px] text-emerald-300/80">Desconto por consumo · −{formatBRL(r.discountCents)}</span>}
                    {r.auto === "aniversariante" && <span className="text-[13px] text-emerald-300/80">Aniversariante · entrada por conta da casa</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-primary-gold/85">{formatBRL(r.netCents)}</span>
                </li>
              ))}
            {bill.rows.length === 0 && <li className="py-3 text-sm text-primary-gold/80">Nada lançado ainda.</li>}
          </ul>

          <div className="flex flex-col gap-0.5 rounded-xl border border-primary-gold/15 bg-secondary-black/50 px-3 py-2.5">
            <div className="flex justify-between text-sm text-primary-gold/80">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatBRL(bill.subtotalCents)}</span>
            </div>
            <div className="flex justify-between text-sm text-primary-gold/80">
              <span>Serviço {String(bill.serviceBps / 100).replace(".", ",")}%</span>
              <span className="tabular-nums">{formatBRL(bill.serviceCents)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between border-t border-primary-gold/10 pt-1.5">
              <span className="font-semibold text-primary-gold">Prévia da conta</span>
              <span className="text-2xl font-bold tabular-nums text-primary-gold">{formatBRL(bill.totalCents)}</span>
            </div>
            <span className="text-[13px] text-primary-gold/80">O valor final sai no fechamento (descontos e cortesias do gerente).</span>
          </div>
          </>
          )}

          {pending && !joined && (
            <p className="rounded-lg border border-amber-300/30 bg-amber-300/[0.07] px-3 py-2 text-sm text-amber-100">
              {pending.printedAt === null ? (
                "Conta sendo montada no computador."
              ) : (
                <>
                  Conta impressa às <strong>{hour(pending.printedAt)}</strong>: <strong>{formatBRL(pending.printed.totalCents)}</strong>, já com os descontos.
                </>
              )}
              {pendingChanged && <span className="block text-[13px] text-orange-200">Teve pedido depois da impressão: o valor final vai mudar.</span>}
            </p>
          )}

          {open && (bill?.totalCents ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => onDivide(joined && pending ? pending.numbers : [number])}
              className="flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-primary-gold/30 px-3 text-sm font-semibold text-primary-gold/90 transition-colors hover:border-primary-gold"
            >
              <LuReceiptText size={16} aria-hidden /> Dividir conta
              <span className="ml-auto text-[13px] font-normal text-primary-gold/80">{joined && pending ? `conta junta ${pending.numbers.join(" + ")}` : "e receber na mesa"}</span>
            </button>
          )}

          </>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}

/** Conta de várias comandas: as comandas juntas, o que foi para o papel e o total da conta toda. */
function JoinedConta({ pending, current, changed }: { pending: PendingConta; current: number; changed: boolean }) {
  const draft = pending.printedAt === null;
  const p = pending.printed;
  return (
    <section aria-label={`Conta junta das comandas ${pending.numbers.join(", ")}`} className="flex flex-col gap-2.5 rounded-xl border border-dashed border-amber-300/50 bg-amber-300/[0.05] p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-amber-100">
          <LuLink size={14} aria-hidden /> Conta junta
        </span>
        <span className="text-[13px] text-amber-100/85">{draft ? "sendo montada no computador" : `impressa às ${hour(pending.printedAt)}${p.byName ? ` por ${p.byName}` : ""}`}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {pending.numbers.map((n) => (
          <span
            key={n}
            className={`rounded-lg px-2 py-1 font-mono text-sm tabular-nums ${n === current ? "bg-amber-300/20 font-bold text-amber-50 ring-1 ring-amber-300/60" : "border border-amber-300/25 text-amber-100/80"}`}
          >
            {n}
            {n === current && <span className="ml-1.5 font-sans text-[11px] font-semibold uppercase tracking-wide text-amber-200/80">esta</span>}
          </span>
        ))}
        <span className="text-[13px] text-amber-100/85">
          {pending.tables.length > 1 ? "mesas" : "mesa"} {pending.tables.join(", ")}
        </span>
      </div>
      {p.rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-amber-300/10 rounded-lg border border-amber-300/15 bg-primary-black/30 px-2.5">
          {p.rows.map((r) => (
            <li key={r.key} className="flex items-start gap-2 py-1.5 text-sm">
              <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-amber-100/90">{r.qty}x</span>
              <span className="min-w-0 flex-1 text-amber-50/90">{r.label}</span>
              <span className="shrink-0 tabular-nums text-amber-100/85">{formatBRL(r.netCents)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-0.5">
        {p.contaDiscountCents > 0 && (
          <div className="flex justify-between text-[13px] text-amber-100/85">
            <span>Desconto na conta</span>
            <span className="tabular-nums">−{formatBRL(p.contaDiscountCents)}</span>
          </div>
        )}
        {p.serviceCents > 0 && (
          <div className="flex justify-between text-[13px] text-amber-100/85">
            <span>Serviço</span>
            <span className="tabular-nums">{formatBRL(p.serviceCents)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-amber-300/15 pt-1.5">
          <span className="font-semibold text-amber-100">{draft ? "Prévia da conta junta" : "Total da conta"}</span>
          <span className="text-2xl font-bold tabular-nums text-amber-50">{formatBRL(p.totalCents)}</span>
        </div>
        <span className="text-[13px] text-amber-100/85">{draft ? "Ainda pode mudar: o computador está montando a conta." : "Como saiu no papel, já com os descontos."}</span>
      </div>
      {changed && <p className="text-[13px] text-orange-200">Teve pedido depois da impressão: o valor final vai mudar.</p>}
    </section>
  );
}
