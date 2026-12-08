"use client";

/**
 * Consulta rápida da comanda (tela do garçom), só para ler: mesa, quem abriu,
 * a prévia da conta (mesmo cálculo do fechamento: entrada do dia, combos
 * automáticos, desconto por consumo e serviço) e os envios. Se não está aberta,
 * diz se fechou hoje. Enter = lançar nesta comanda; Esc fecha.
 */
import { useEffect, useMemo, useState } from "react";
import { LuChevronDown, LuPackage, LuPlus } from "react-icons/lu";
import { workdayStartMs, WORKDAY_TURN_HOUR, type ClosingRules } from "@/pedidos/closingRules";
import { comandaPreview, lastClosedToday } from "@/pedidos/lookup";
import { comandaKey, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { businessDate } from "@/caixa/dates";
import { formatBRL } from "@/rental/money";
import { TREINO, type findClosedSince, type subscribeComandaOrders, type subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import type { subscribeClosingRules } from "@/services/repositories/ContaRepository";
import BottomSheet from "./bottomSheet";
import LaunchedList from "./launchedList";
import { isFromPreviousDay, staleComandaMessage } from "@/pedidos/workday";

export type LookupServices = {
  subscribeOpenComanda: typeof subscribeOpenComanda;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  findClosedSince: typeof findClosedSince;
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
  /** Lançar nesta comanda (aberta = já sabe a mesa). */
  onLaunch: (number: number, isOpen: boolean) => void;
  /** "Pedir de novo": copia um envio para a comanda que está sendo lançada. */
  onRepeat?: (order: ComandaOrder) => void;
  onClose: () => void;
};

export default function ComandaLookup({ number, services, onLaunch, onRepeat, onClose }: Props) {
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
  const [showOrders, setShowOrders] = useState(false);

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

  // Não está aberta: fechou hoje?
  useEffect(() => {
    if (open !== null) return;
    let alive = true;
    setClosed(undefined);
    services
      .findClosedSince(workdayStartMs(businessDate(new Date(), WORKDAY_TURN_HOUR)))
      .then((list) => alive && setClosed(lastClosedToday(list.filter((c) => c.number === number && c.treino === TREINO), Date.now())))
      .catch((e) => {
        console.error("Erro ao procurar a comanda fechada:", e);
        if (alive) setClosed(null);
      });
    return () => {
      alive = false;
    };
  }, [open, number, services]);

  const bill = useMemo(() => (open && orders && rules ? comandaPreview(open, orders, rules) : null), [open, orders, rules]);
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
          <button type="button" onClick={onClose} className="h-12 cursor-pointer rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/75 hover:text-primary-gold">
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
        <div className="flex flex-col gap-2 text-sm text-primary-gold/75">
          {closed ? (
            <p>
              Fechada hoje às <strong className="text-primary-gold">{hour(closed.closedAt)}</strong>
              {closed.closedByName ? ` por ${closed.closedByName}` : ""} · mesa {closed.table} · consumo {formatBRL(closed.totalCents)}.
            </p>
          ) : (
            <p>Nada aberto com esse número hoje.</p>
          )}
          <p className="text-xs text-primary-gold/50">Para lançar nela, a comanda abre de novo e pede a mesa.</p>
        </div>
      ) : open && bill ? (
        <div className="flex flex-col gap-3">
          {isFromPreviousDay(open, now) && (
            <p role="alert" className="rounded-lg border border-invalid-color/40 bg-invalid-color/10 px-3 py-2 text-sm text-invalid-color">
              {staleComandaMessage(open)}
            </p>
          )}
          <p className="text-xs text-primary-gold/55">
            Abriu: {open.openedByName || "garçom"}, {hour(open.openedAt)}
            {open.orderCount > 1 && ` · último pedido: ${open.lastWaiterName || "garçom"}, ${since(open.lastOrderAt, now)}`}
          </p>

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
                    {r.detail && <span className="text-xs text-primary-gold/50">{r.detail}</span>}
                    {r.type === "combo" && <span className="text-xs text-emerald-300/80">Combo automático · economia de {formatBRL(r.discountCents)}</span>}
                    {r.auto === "consumo" && <span className="text-xs text-emerald-300/80">Desconto por consumo · −{formatBRL(r.discountCents)}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-primary-gold/85">{formatBRL(r.netCents)}</span>
                </li>
              ))}
            {bill.rows.length === 0 && <li className="py-3 text-sm text-primary-gold/50">Nada lançado ainda.</li>}
          </ul>

          <div className="flex flex-col gap-0.5 rounded-xl border border-primary-gold/15 bg-secondary-black/50 px-3 py-2.5">
            <div className="flex justify-between text-sm text-primary-gold/70">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatBRL(bill.subtotalCents)}</span>
            </div>
            <div className="flex justify-between text-sm text-primary-gold/70">
              <span>Serviço {String(bill.serviceBps / 100).replace(".", ",")}%</span>
              <span className="tabular-nums">{formatBRL(bill.serviceCents)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between border-t border-primary-gold/10 pt-1.5">
              <span className="font-semibold text-primary-gold">Prévia da conta</span>
              <span className="text-2xl font-bold tabular-nums text-primary-gold">{formatBRL(bill.totalCents)}</span>
            </div>
            <span className="text-[11px] text-primary-gold/45">O valor final sai no fechamento (descontos e cortesias do gerente).</span>
          </div>

          {orders && orders.length > 0 && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setShowOrders((v) => !v)}
                aria-expanded={showOrders}
                className="flex h-10 cursor-pointer items-center gap-1.5 self-start rounded-lg px-1 text-xs text-primary-gold/60 hover:text-primary-gold"
              >
                <LuChevronDown size={14} className={`transition-transform ${showOrders ? "rotate-180" : ""}`} />
                {orders.length === 1 ? "1 envio" : `${orders.length} envios`} (quem lançou e quando)
              </button>
              {showOrders && <LaunchedList orders={orders} onRepeat={onRepeat} />}
            </div>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}
