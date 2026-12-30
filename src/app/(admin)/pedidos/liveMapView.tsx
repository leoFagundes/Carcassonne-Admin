"use client";

/**
 * Ao vivo → Mapa (Regras → Ao vivo → Mapa das mesas): a planta do pub (2D,
 * a mesma do Mapa, com a arrumação do dia) com a situação de cada mesa.
 * Tocar numa mesa mostra, ao lado (no celular, embaixo), as comandas dela e o
 * que tem em cada uma. Só mostra: nada muda na planta.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowRightLeft, LuCake, LuChevronDown, LuClock, LuLayers, LuList, LuMapPinOff, LuReceiptText, LuUserRound, LuX } from "react-icons/lu";
import PlanCanvas from "@/components/floorplan/planCanvas";
import type { TableTint } from "@/components/floorplan/shapes2d";
import { applyDay, emptyDay } from "@/floorplan/day";
import { startLevel } from "@/floorplan/publicMap";
import { SEED_PLAN } from "@/floorplan/seed";
import type { DayPlan, FloorPlan } from "@/floorplan/types";
import { idleLabel, idleMinutes } from "@/pedidos/idle";
import { itemSummary, liveMapView, MAP_STATE_META, shortBRL, tableNumberOf, type MapTableInfo, type MapTableState } from "@/pedidos/liveMap";
import { liveValueParts, liveValueText, type LiveValue } from "@/pedidos/liveTotal";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { workdayDate } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import FloorPlanRepository from "@/services/repositories/FloorPlanRepository";
import type { LiveServices } from "./liveComandas";

const LEVEL_KEY = "aovivo-mapa-andar";
const FRESH_COLOR = "#6ee7b7";
const FREE_COLOR = "#b98a5a";

const since = (ms: number | null, now: number) => {
  if (ms === null) return "agora";
  const min = Math.max(0, Math.floor((now - ms) / 60_000));
  if (min < 1) return "agora";
  return min < 60 ? `há ${min} min` : `há ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
};

type Props = {
  comandas: Comanda[];
  services: LiveServices;
  now: number;
  /** Comanda com a conta impressa (esperando o pagamento). */
  printed: (c: Comanda) => boolean;
  /** Comanda esquecida (regra ligada e sem pedido há muito tempo). */
  idle: (c: Comanda) => boolean;
  /** Acabou de receber pedido. */
  fresh: (c: Comanda) => boolean;
  idleOn: boolean;
  /** O valor mostrado (entrada ou consumo), o mesmo da Lista. */
  valueOf: (list: Comanda[]) => LiveValue;
  /** Mesa escolhida de fora (Enter na busca). */
  focus: { table: number; key: number } | null;
  /** Fechar a conta desta comanda (quem fecha contas). */
  onClose?: (c: Comanda) => void;
  /** Mesa com 2+ comandas: Contas da mesa. */
  onMesa?: (list: Comanda[], table: number) => void;
  /** A mesa inteira muda de lugar (pergunta a mesa nova). */
  onMoveMesa?: (table: number) => void;
  onShowInList: (c: Comanda) => void;
  /** Tudo da comanda (envios, impressões, cancelar, transferir…), o mesmo da Lista. */
  detail: (c: Comanda) => React.ReactNode;
};

export default function LiveMapView({ comandas, services, now, printed, idle, fresh, idleOn, valueOf, focus, onClose, onMesa, onMoveMesa, onShowInList, detail }: Props) {
  const [plan, setPlan] = useState<FloorPlan | null>(null);
  const date = workdayDate(now);
  const [day, setDay] = useState<DayPlan>(() => emptyDay(date));
  const [level, setLevelState] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement>(null);

  const source = services.floorPlan ?? FloorPlanRepository;
  useEffect(() => source.subscribePlan((p) => setPlan(p ?? SEED_PLAN), () => setPlan(SEED_PLAN)), [source]);
  // A arrumação do dia de trabalho (mesas movidas, renomeadas, escondidas no Mapa)
  useEffect(() => source.subscribeDay(date, setDay), [source, date]);

  const base = plan ?? SEED_PLAN;
  const elements = useMemo(() => applyDay(base, day).elements.filter((e) => !e.hidden), [base, day]);
  const tables = useMemo(() => elements.filter((e) => e.kind === "table"), [elements]);
  const view = useMemo(() => liveMapView(tables, comandas, { printed, idle, fresh }), [tables, comandas, printed, idle, fresh]);
  const levels = useMemo(() => [...base.levels].sort((a, b) => b.order - a.order), [base]);

  // Andar: o último escolhido neste aparelho, ou o que tem mais mesas
  useEffect(() => {
    if (!plan || level) return;
    const saved = localStorage.getItem(LEVEL_KEY);
    setLevelState(saved && plan.levels.some((l) => l.id === saved) ? saved : startLevel(plan));
  }, [plan, level]);
  const setLevel = (id: string) => {
    setLevelState(id);
    localStorage.setItem(LEVEL_KEY, id);
  };
  const shownLevel = level ?? startLevel(base);

  const levelOfTable = (table: number) => {
    const id = view.elementsOf.get(table)?.[0];
    return id ? tables.find((t) => t.id === id)?.level ?? null : null;
  };
  const choose = (table: number | null) => {
    setSel(table);
    if (table === null) return;
    const lv = levelOfTable(table);
    if (lv && lv !== shownLevel) setLevel(lv);
    // No celular o quadro fica embaixo do mapa: rola até ele
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  useEffect(() => {
    if (focus) choose(focus.table);
    // só quando chega um pedido de foco novo
  }, [focus?.key]);

  const tints = useMemo(() => {
    const m = new Map<string, TableTint>();
    for (const [id, info] of view.byElement) m.set(id, { fill: MAP_STATE_META[info.state].fill, ink: MAP_STATE_META[info.state].ink });
    return m;
  }, [view]);
  const badges = useMemo(() => new Map([...view.byElement].map(([id, info]) => [id, info.comandas.length])), [view]);
  const notes = useMemo(() => new Map([...view.byElement].map(([id, info]) => [id, shortBRL(valueOf(info.comandas).cents)])), [view, valueOf]);
  const rings = useMemo(() => new Set([...view.byElement].filter(([, info]) => info.fresh).map(([id]) => id)), [view]);
  const selectedIds = useMemo(() => new Set(sel === null ? [] : view.elementsOf.get(sel) ?? []), [sel, view]);

  const legend = [
    { color: FREE_COLOR, label: "Livre" },
    ...(["aberta", "impressa", ...(idleOn ? ["esquecida" as const] : [])] as MapTableState[]).map((s) => ({ color: MAP_STATE_META[s].fill, label: s === "esquecida" ? "Esquecida" : MAP_STATE_META[s].label })),
    { color: FRESH_COLOR, label: "Chegou pedido" },
  ];

  const busy = [...view.byTable.values()].sort((a, b) => a.table - b.table);
  const total = valueOf(comandas);
  const selInfo = sel === null ? null : view.byTable.get(sel) ?? null;
  const selOnMap = sel !== null && view.elementsOf.has(sel);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {levels.length > 1 && (
            <div role="radiogroup" aria-label="Andar" className="flex h-9 rounded-lg border border-primary-gold/20 bg-primary-black/40 p-0.5">
              {levels.map((l) => {
                const on = l.id === shownLevel;
                const n = view.levelBusy.get(l.id) ?? 0;
                return (
                  <button
                    key={l.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setLevel(l.id)}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${on ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/65 hover:text-primary-gold/85"}`}
                  >
                    <LuLayers size={13} aria-hidden /> {l.name}
                    {n > 0 && <span className="rounded-full bg-sky-300/20 px-1.5 text-[10px] font-bold text-sky-100 tabular-nums">{n}</span>}
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-xs text-primary-gold/70">
            {busy.length} {busy.length === 1 ? "mesa" : "mesas"} com comanda · {comandas.length} {comandas.length === 1 ? "comanda" : "comandas"} · {liveValueText(total)}
            {view.offMap.length > 0 && <span className="text-orange-200"> · {view.offMap.length} fora do mapa</span>}
          </p>
        </div>
        <div className="h-[48dvh] min-h-[280px] lg:h-[calc(100dvh-15rem)] lg:min-h-[440px]">
          {!plan ? (
            <div className="flex h-full items-center justify-center rounded-2xl border border-primary-gold/15 bg-[#14110e] text-sm text-primary-gold/60" role="status">
              Carregando a planta…
            </div>
          ) : (
            <PlanCanvas
              elements={elements}
              level={shownLevel}
              mode="day"
              selected={selectedIds}
              tableTints={tints}
              tableBadges={badges}
              tableNotes={notes}
              tableRings={rings}
              legend={legend}
              isInteractive={(el) => el.kind === "table" && tableNumberOf(el.label) !== null}
              fitKey={`aovivo|${shownLevel}`}
              onTap={(id) => {
                const el = id ? tables.find((t) => t.id === id) : undefined;
                choose(el ? tableNumberOf(el.label) : null);
              }}
              onMoveStart={() => false}
              onMove={() => {}}
              onMoveEnd={() => {}}
              hint="Toque numa mesa para ver as comandas"
            />
          )}
        </div>
      </div>

      <aside
        ref={panelRef}
        aria-label={sel === null ? "Mesas com comanda" : `Mesa ${sel}`}
        onKeyDown={(e) => {
          if (e.key === "Escape" && sel !== null && !(e.target as HTMLElement).closest("input")) {
            e.preventDefault();
            setSel(null);
          }
        }}
        className="flex min-w-0 scroll-mt-3 flex-col gap-2.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-3 lg:max-h-[calc(100dvh-12.5rem)] lg:overflow-y-auto"
      >
        {sel === null ? (
          <TableList valueOf={valueOf} busy={busy} offMap={view.offMap} onPick={choose} />
        ) : (
          <>
            <header className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="flex flex-wrap items-baseline gap-x-2 text-primary-gold">
                  <span className="text-[10px] uppercase tracking-widest text-primary-gold/60">mesa</span>
                  <span className="font-mono text-2xl font-bold tabular-nums">{sel}</span>
                  {selInfo ? <StateChip state={selInfo.state} /> : <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-primary-gold/60 ring-1 ring-primary-gold/20">livre</span>}
                </h3>
                {selInfo && (
                  <p className="text-xs text-primary-gold/70">
                    {selInfo.comandas.length} {selInfo.comandas.length === 1 ? "comanda" : "comandas"} · {liveValueText(valueOf(selInfo.comandas))}
                  </p>
                )}
                {!selOnMap && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-orange-200/90"><LuMapPinOff size={12} aria-hidden /> Esta mesa não está desenhada no Mapa (ou tem outro nome lá).</p>}
              </div>
              <button
                type="button"
                onClick={() => setSel(null)}
                aria-label="Voltar para a lista de mesas (Esc)"
                title="Voltar para a lista de mesas (Esc)"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <LuX size={16} />
              </button>
            </header>
            {!selInfo ? (
              <p className="rounded-xl border border-dashed border-primary-gold/20 px-3 py-6 text-center text-sm text-primary-gold/65">Nenhuma comanda aberta nesta mesa.</p>
            ) : (
              <>
                {onMesa && selInfo.comandas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onMesa(selInfo.comandas, selInfo.table)}
                    className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/35 text-xs font-semibold text-primary-gold/85 hover:border-primary-gold hover:text-primary-gold"
                  >
                    <LuReceiptText size={14} aria-hidden /> Contas da mesa ({selInfo.comandas.length} comandas)
                  </button>
                )}
                {onMoveMesa && (
                  <button
                    type="button"
                    onClick={() => onMoveMesa(selInfo.table)}
                    title="Todas as comandas daqui passam para outra mesa"
                    className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/20 text-xs font-semibold text-primary-gold/75 hover:border-primary-gold hover:text-primary-gold"
                  >
                    <LuArrowRightLeft size={14} aria-hidden /> Mudar a mesa de lugar
                  </button>
                )}
                <ul className="flex flex-col gap-2">
                  {selInfo.comandas.map((c) => (
                    <ComandaCard
                      key={c.id}
                      comanda={c}
                      value={valueOf([c])}
                      services={services}
                      now={now}
                      printed={printed(c)}
                      idle={idle(c)}
                      fresh={fresh(c)}
                      onClose={onClose}
                      onShowInList={onShowInList}
                      detail={detail}
                    />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

function StateChip({ state }: { state: MapTableState }) {
  const m = MAP_STATE_META[state];
  return (
    <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: m.fill, color: m.ink }}>
      {state === "esquecida" ? "Esquecida" : m.label}
    </span>
  );
}

/** O valor, com o consumo e a entrada embaixo (`brief`, na lista estreita: só "com entrada"). */
function ValueTag({ value, size, brief }: { value: LiveValue; size: string; brief?: boolean }) {
  return (
    <span className="flex shrink-0 flex-col items-end leading-tight">
      <span className={`${size} text-primary-gold tabular-nums`}>{formatBRL(value.cents)}</span>
      {value.kind && <span className="max-w-32 text-right text-[11px] text-primary-gold/60 tabular-nums sm:max-w-none">{brief && value.kind === "soma" ? "com entrada" : liveValueParts(value)}</span>}
    </span>
  );
}

/** Sem mesa escolhida: as mesas com comanda, para escolher pelo teclado ou pelo toque. */
function TableList({ valueOf, busy, offMap, onPick }: { valueOf: Props["valueOf"]; busy: MapTableInfo<Comanda>[]; offMap: MapTableInfo<Comanda>[]; onPick: (t: number) => void }) {
  const off = new Set(offMap.map((m) => m.table));
  const row = (info: MapTableInfo<Comanda>) => (
    <li key={info.table}>
      <button
        type="button"
        onClick={() => onPick(info.table)}
        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors hover:border-primary-gold/50 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60 ${info.fresh ? "live-fresh border-emerald-300/60" : "border-primary-gold/15"}`}
      >
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: MAP_STATE_META[info.state].fill }} aria-hidden />
        <span className="w-12 shrink-0 font-mono text-lg font-bold text-primary-gold tabular-nums">{info.table}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-primary-gold/70">
          {info.comandas.length} {info.comandas.length === 1 ? "comanda" : "comandas"} · {info.comandas.map((c) => c.number).join(", ")}
          <span className="sr-only"> · {info.state === "esquecida" ? "esquecida" : MAP_STATE_META[info.state].label}</span>
        </span>
        <ValueTag value={valueOf(info.comandas)} size="text-sm font-semibold" brief />
      </button>
    </li>
  );
  if (!busy.length)
    return <p className="px-1 py-6 text-center text-sm text-primary-gold/65">Nenhuma mesa com comanda aberta. As mesas mudam de cor assim que um garçom lança.</p>;
  return (
    <>
      <h3 className="px-1 text-xs font-semibold uppercase tracking-widest text-primary-gold/65">Mesas com comanda</h3>
      <p className="-mt-1.5 px-1 text-[11px] text-primary-gold/55">Toque numa mesa (aqui ou no mapa) para ver as comandas e o que tem em cada uma.</p>
      <ul className="flex flex-col gap-1.5">{busy.filter((i) => !off.has(i.table)).map(row)}</ul>
      {offMap.length > 0 && (
        <>
          <h3 className="flex items-center gap-1.5 px-1 pt-1 text-xs font-semibold uppercase tracking-widest text-orange-200/90">
            <LuMapPinOff size={13} aria-hidden /> Fora do mapa
          </h3>
          <p className="-mt-1.5 px-1 text-[11px] text-primary-gold/55">Mesas que não estão desenhadas no Mapa (ou têm outro nome lá).</p>
          <ul className="flex flex-col gap-1.5">{offMap.map(row)}</ul>
        </>
      )}
    </>
  );
}

/** Uma comanda da mesa: número, cliente, total, situação e o que tem nela. */
function ComandaCard({
  comanda: c,
  value,
  services,
  now,
  printed,
  idle,
  fresh,
  onClose,
  onShowInList,
  detail,
}: {
  comanda: Comanda;
  value: LiveValue;
  services: LiveServices;
  now: number;
  printed: boolean;
  idle: boolean;
  fresh: boolean;
  onClose?: (c: Comanda) => void;
  onShowInList: (c: Comanda) => void;
  detail: (c: Comanda) => React.ReactNode;
}) {
  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(
    () =>
      services.subscribeComandaOrders(c.id, setOrders, (e) => {
        console.error("Erro ao ler os pedidos da comanda:", e);
        setFailed(true);
      }),
    [c.id, services],
  );
  const items = useMemo(() => (orders ? itemSummary(orders) : []), [orders]);

  return (
    <li className={`overflow-hidden rounded-xl border bg-primary-black/30 ${fresh ? "live-fresh border-emerald-300/60" : idle && !printed ? "border-orange-300/35" : "border-primary-gold/15"}`}>
      <div className="flex flex-col gap-2 px-3 py-2.5">
        <div className="flex items-start gap-2.5">
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono text-xl font-bold text-primary-gold tabular-nums">{c.number}</span>
              {c.aniversariante && (
                <span className="flex items-center gap-1 text-xs font-semibold text-pink-300">
                  <LuCake size={12} aria-hidden /> aniversariante
                </span>
              )}
              {c.customerName && (
                <span className="flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-primary-gold/90">
                  <LuUserRound size={12} aria-hidden className="shrink-0" /> {c.customerName}
                </span>
              )}
            </span>
            <span className="text-[11px] text-primary-gold/65">
              {c.orderCount === 0
                ? `sem pedido ainda · entregue ${since(c.openedAt, now)}${c.openedByName ? ` · ${c.openedByName}` : ""}`
                : `aberta ${since(c.openedAt, now)} · último envio ${since(c.lastOrderAt, now)}${c.lastWaiterName ? ` · ${c.lastWaiterName}` : ""}`}
            </span>
          </span>
          <ValueTag value={value} size="text-base font-bold" />
        </div>
        {(fresh || printed || idle) && (
          <span className="flex flex-wrap gap-1.5 text-[11px]">
            {fresh && <span className="live-fresh-chip rounded bg-emerald-400/15 px-1.5 py-0.5 font-semibold text-emerald-200">Chegou pedido</span>}
            {printed && <span className="rounded bg-amber-300/15 px-1.5 py-0.5 font-semibold text-amber-200">Conta impressa</span>}
            {idle && !printed && (
              <span className="flex items-center gap-1 rounded bg-orange-400/15 px-1.5 py-0.5 font-semibold text-orange-200">
                <LuClock size={11} aria-hidden /> sem pedido há {idleLabel(idleMinutes(c, now))}
              </span>
            )}
          </span>
        )}
        {failed ? (
          <p className="text-xs text-orange-300/90">Não deu para carregar os itens desta comanda.</p>
        ) : !orders ? (
          <div className="h-10 animate-pulse rounded-lg bg-primary-gold/5 motion-reduce:animate-none" role="status" aria-label="Carregando os itens…" />
        ) : items.length ? (
          <ul className="flex flex-col gap-0.5 text-[13px] text-primary-gold/85" aria-label={`Itens da comanda ${c.number}`}>
            {items.map((i) => (
              <li key={i.name} className="flex gap-1.5">
                <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-primary-gold">{i.qty}x</span>
                <span className="min-w-0">{i.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-primary-gold/60">Sem itens (só a entrada).</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-primary-gold/70 hover:bg-primary-gold/10 hover:text-primary-gold"
          >
            <LuChevronDown size={13} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} /> {open ? "Esconder detalhes" : "Envios e ações"}
          </button>
          <button
            type="button"
            onClick={() => onShowInList(c)}
            className="flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-primary-gold/70 hover:bg-primary-gold/10 hover:text-primary-gold"
          >
            <LuList size={13} aria-hidden /> Ver na lista
          </button>
          {onClose && (
            <button
              type="button"
              onClick={() => onClose(c)}
              className="ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#f0d382] to-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"
            >
              <LuReceiptText size={14} aria-hidden /> Abrir conta
            </button>
          )}
        </div>
      </div>
      {open && detail(c)}
    </li>
  );
}
