"use client";

/**
 * Arrastar no Ao vivo (Lista e Mesas): segurar e arrastar uma comanda (ou a
 * mesa, em Mesas) para juntar ou separar contas. No celular: segurar ~0,25 s;
 * no computador: clicar e arrastar. Os alvos válidos ganham contorno; o alvo
 * sob o dedo diz o que vai acontecer. Soltar no vazio não muda nada.
 * A regra fica em @/pedidos/dragContas; aqui só o arrastar e o visual.
 */
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { LuGripVertical, LuLock } from "react-icons/lu";
import { isHome, planDrop, type DragItem, type DropPlan, type DropTarget, type OpenComanda } from "@/pedidos/dragContas";
import type { ContaLock } from "@/pedidos/contaLock";
import type { PendingConta } from "@/pedidos/pendingConta";

type Ctx = { active: DragItem | null; over: string | null; plan: (t: DropTarget) => DropPlan | null; enabled: boolean; /** Os números das comandas (o desenho das escolhas). */ numbersOf: (ids: string[]) => number[]; activeIds: string[]; /** O lugar de onde saiu: soltar ali não muda nada. */ home: (t: DropTarget) => boolean };
const DragCtx = createContext<Ctx>({ active: null, over: null, plan: () => null, enabled: false, numbersOf: () => [], activeIds: [], home: () => false });

const keyOf = (t: DropTarget) => JSON.stringify(t);
const itemKey = (i: DragItem) => (i.kind === "comanda" ? `c:${i.id}` : i.kind === "conta" ? `k:${i.pendingId}` : `m:${i.table}`);

/** O alvo mais de dentro sob o ponteiro (a comanda ganha da conta, que ganha da mesa). */
const innermost: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const area = (id: string | number) => {
    const r = args.droppableRects.get(id);
    return r ? r.width * r.height : Infinity;
  };
  return [...hits].sort((a, b) => area(a.id) - area(b.id)).slice(0, 1);
};

/** A tela pode mudar no meio do arrastar (chega comanda, o cabeçalho encolhe): os alvos são medidos de novo enquanto o ponteiro anda. */
const MEASURING = { droppable: { strategy: MeasuringStrategy.WhileDragging, frequency: 120 } };

/** Depois de arrastar, o clique que o navegador solta no fim não abre nada. */
function swallowNextClick() {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 50);
}

/** Até esta distância (px) do ponto em que pegou, ainda não saiu do lugar. */
const NEAR = 48;
/** O que rola em volta do elemento (para acompanhar o lugar de saída se a tela rolar no meio do arrastar). */
function scrollerOf(el: Element | null): Element | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return document.scrollingElement;
}

/** Marca o cartão de uma mesa: soltar ali dentro sem um lugar válido embaixo (na própria posição, por exemplo) não muda nada. */
export const MESA_CARD = { "data-mesa-card": "" };
const overCard = (p: { x: number; y: number } | null) => !!p && document.elementsFromPoint(p.x, p.y).some((el) => el.closest("[data-mesa-card]"));

export function LiveDnd({
  enabled,
  open,
  pendings,
  overlay,
  lockOf,
  onLocked,
  onDrop,
  onDragging,
  outside,
  children,
}: {
  enabled: boolean;
  open: OpenComanda[];
  pendings: PendingConta[];
  /** O que acompanha o dedo. */
  overlay: (item: DragItem) => ReactNode;
  /** Preso no lugar (item dividido, pagamento lançado): dá para pegar, mas não solta em lugar nenhum, e a etiqueta diz por quê. */
  lockOf: (item: DragItem) => ContaLock | null;
  /** Tentou mover o que está preso. */
  onLocked: (item: DragItem) => void;
  onDrop: (item: DragItem, target: DropTarget, plan: Extract<DropPlan, { ok: true }>) => void;
  /** Comanda ou conta solta fora de qualquer alvo (Mesas): pergunta a mesa nova. Sem: soltar fora não muda nada. */
  outside?: { label: string; onDrop: (item: Extract<DragItem, { kind: "comanda" | "conta" }>) => void } | null;
  /** Começou/terminou de arrastar (a tela esconde o que fica embaixo, onde aparece a faixa de separar). */
  onDragging?: (on: boolean) => void;
  children: ReactNode;
}) {
  const [active, setActive] = useState<DragItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [overTarget, setOverTarget] = useState<DropTarget | null>(null);
  // Onde está o dedo (ou o mouse), para saber se soltou dentro de um cartão de mesa
  const point = useRef<{ x: number; y: number } | null>(null);
  const [inCard, setInCard] = useState(true);
  // O lugar de onde saiu, na tela. Ao começar a arrastar aparecem faixas novas e a lista desce: sem
  // guardar isto, soltar sem ter saído do lugar cairia no que passou a ficar embaixo do dedo. Vale até
  // o dedo se afastar: depois, vale o que está na tela
  const from = useRef<{ left: number; top: number; right: number; bottom: number; box: Element | null; scroll: number; at: { x: number; y: number } | null } | null>(null);
  const atStart = useCallback((p: { x: number; y: number } | null) => {
    const r = from.current;
    if (!r || !p) return false;
    const up = (r.box?.scrollTop ?? 0) - r.scroll;
    r.at ??= p;
    const near = Math.hypot(p.x - r.at.x, p.y - r.at.y) <= NEAR && p.x >= r.left && p.x <= r.right && p.y >= r.top - up && p.y <= r.bottom - up;
    if (!near) from.current = null;
    return near;
  }, []);
  const collide = useCallback<CollisionDetection>((args) => (atStart(args.pointerCoordinates) ? [] : innermost(args)), [atStart]);
  const wantsPoint = !!active;
  useEffect(() => {
    if (!wantsPoint) return;
    const move = (e: MouseEvent | TouchEvent) => {
      const p = "touches" in e ? (e.touches[0] ?? e.changedTouches[0]) : e;
      if (!p) return;
      point.current = { x: p.clientX, y: p.clientY };
      setInCard(atStart(point.current) || overCard(point.current));
    };
    window.addEventListener("mousemove", move, { capture: true, passive: true });
    window.addEventListener("touchmove", move, { capture: true, passive: true });
    return () => {
      window.removeEventListener("mousemove", move, { capture: true });
      window.removeEventListener("touchmove", move, { capture: true });
    };
  }, [wantsPoint, atStart]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  // Desligado (sem permissão de fechar, ou gravando): o contexto fica, mas nada arrasta (useDragItem desliga)
  const lock = active ? lockOf(active) : null;
  const locked = !!lock;
  const plan = useCallback((t: DropTarget) => (active && !locked ? planDrop(active, t, { open, pendings }) : null), [active, locked, open, pendings]);
  const numbersOf = useCallback((ids: string[]) => open.filter((c) => ids.includes(c.id)).map((c) => c.number), [open]);
  const activeIds = useMemo(
    () => (active?.kind === "comanda" ? [active.id] : active?.kind === "conta" ? (pendings.find((p) => p.id === active.pendingId)?.comandaIds ?? []) : []),
    [active, pendings],
  );
  const home = useCallback((t: DropTarget) => !!active && isHome(active, t, activeIds, pendings), [active, activeIds, pendings]);
  const value = useMemo(() => ({ active, over, plan, enabled, numbersOf, activeIds, home }), [active, over, plan, enabled, numbersOf, activeIds, home]);
  const overPlan = overTarget ? plan(overTarget) : null;
  const overLabel = overPlan?.ok ? overPlan.label : "";
  const nothing = (!!overPlan && !overPlan.ok) || inCard;
  // Em cima das escolhas da conta, a área já diz o que acontece: a etiqueta só a cobriria
  const onChoice = !!over && /#(entrar|separada)$/.test(over);

  const nameOf = (i: DragItem | undefined) => {
    if (!i) return "";
    if (i.kind === "mesa") return `a mesa ${i.table}`;
    if (i.kind === "conta") {
      const p = pendings.find((x) => x.id === i.pendingId);
      return `a conta ${open.filter((c) => p?.comandaIds.includes(c.id)).map((c) => c.number).join(" + ")}`;
    }
    return `a comanda ${open.find((c) => c.id === i.id)?.number ?? ""}`;
  };
  const start = (e: DragStartEvent) => {
    point.current = null;
    setInCard(true);
    const src = e.activatorEvent.target instanceof Element ? e.activatorEvent.target.closest("[data-drag-src]") : null;
    const r = src?.getBoundingClientRect();
    const box = scrollerOf(src);
    from.current = r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, box, scroll: box?.scrollTop ?? 0, at: null } : null;
    setActive((e.active.data.current?.item as DragItem | undefined) ?? null);
    onDragging?.(true);
    navigator.vibrate?.(15);
  };
  const end = (e: DragEndEvent) => {
    const item = active;
    setActive(null);
    setOver(null);
    setOverTarget(null);
    onDragging?.(false);
    swallowNextClick();
    const target = e.over?.data.current?.target as DropTarget | undefined;
    if (item && lockOf(item)) return onLocked(item);
    // Fora das mesas: pergunta a mesa nova. Na própria posição (ou num cartão que não recebe): nada muda
    if (item && item.kind !== "mesa" && !e.over && outside) {
      if (point.current && !atStart(point.current) && !overCard(point.current)) outside.onDrop(item);
      return;
    }
    if (!item || !target) return;
    const p = planDrop(item, target, { open, pendings });
    if (p.ok) onDrop(item, target, p);
  };

  return (
    <DragCtx.Provider value={value}>
      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        measuring={MEASURING}
        onDragStart={start}
        onDragOver={(e) => {
          setOver(e.over ? String(e.over.id) : null);
          setOverTarget((e.over?.data.current?.target as DropTarget | undefined) ?? null);
        }}
        onDragEnd={end}
        onDragCancel={() => (setActive(null), setOver(null), setOverTarget(null), onDragging?.(false))}
        accessibility={{
          screenReaderInstructions: { draggable: "Segure e arraste para juntar ou separar contas." },
          announcements: {
            onDragStart: ({ active: a }) => `Arrastando ${nameOf(a.data.current?.item as DragItem | undefined)}.`,
            onDragOver: ({ over: o }) => {
              if (lock) return `${lock.why} ${lock.how}`;
              const t = o?.data.current?.target as DropTarget | undefined;
              const p = t && active ? planDrop(active, t, { open, pendings }) : null;
              return p?.ok ? `${p.label}.` : "Fora de um lugar para soltar.";
            },
            onDragEnd: ({ over: o, active: a }) => (o ? "Solto." : outside && !atStart(point.current) && !overCard(point.current) && ((a.data.current?.item as DragItem | undefined)?.kind ?? "mesa") !== "mesa" ? "Solto fora: escolha a mesa nova." : "Solto fora: nada mudou."),
            onDragCancel: () => "Cancelado: nada mudou.",
          },
        }}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {active ? (
            // O que vai acontecer fica em cima do que está sendo arrastado (o dedo cobre o alvo)
            <div className="pointer-events-none flex cursor-grabbing flex-col items-start gap-1.5">
              {lock ? (
                <span className="flex max-w-[min(85vw,20rem)] items-start sm:w-max gap-2 rounded-xl border border-orange-300/50 bg-[#2a1c12] px-3 py-2 text-xs font-semibold leading-snug text-orange-100 shadow-lg">
                  <LuLock size={14} className="mt-px shrink-0" aria-hidden /> {lock.why}
                </span>
              ) : (
              <span className={`${onChoice ? "invisible " : ""}max-w-[85vw] truncate rounded-full px-2.5 py-1 text-xs font-bold shadow-lg ${overLabel ? "bg-primary-gold text-primary-black" : "border border-primary-gold/30 bg-secondary-black/95 text-primary-gold/75"}`}>
                {overLabel || (nothing ? "Soltar aqui não muda nada" : active.kind !== "mesa" && outside && !over ? outside.label : "Solte sobre uma comanda, conta ou mesa")}
              </span>
              )}
              <div className="rotate-[-2deg] drop-shadow-2xl">{overlay(active)}</div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </DragCtx.Provider>
  );
}

export const useLiveDrag = () => useContext(DragCtx);

/** Torna arrastável: devolve ref e eventos para pôr no elemento. Sem arrastar (desligado), nada muda. */
export function useDragItem(item: DragItem | null, disabled = false) {
  const { enabled } = useContext(DragCtx);
  const none = useId();
  if (!item) disabled = true;
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: item ? itemKey(item) : `nada-${none}`, data: { item }, disabled: disabled || !enabled });
  return {
    ref: setNodeRef,
    // Sem os atributos de teclado do dnd-kit: o botão continua sendo botão (Enter abre)
    handlers: enabled && !disabled ? { ...listeners, "data-drag-src": "" } : undefined,
    isDragging,
    /** Classe para o elemento: sem seleção de texto e sem menu do toque longo. */
    dragClass: enabled && !disabled ? "select-none [-webkit-touch-callout:none] touch-manipulation" : "",
  };
}

/** Estado de um alvo enquanto arrasta. */
/** `suffix`: dois alvos com o mesmo efeito (ex.: o contorno do grupo e o "+ Nova conta") precisam de ids diferentes. */
export function useDropTarget(target: DropTarget | null, disabled = false, suffix = "") {
  const { active, over, plan, home } = useContext(DragCtx);
  const none = useId();
  const id = target ? keyOf(target) + suffix : `nada-${none}`;
  const p = active && target && !disabled ? plan(target) : null;
  const { setNodeRef } = useDroppable({ id, data: { target }, disabled: !p?.ok && !(p && target && home(target)) });
  const isOver = over === id;
  return {
    ref: setNodeRef,
    /** Arrastando e este alvo aceita. */
    valid: !!p?.ok,
    /** Arrastando e este alvo não aceita (fica apagado). */
    invalid: !!active && !!p && !p.ok,
    isOver: isOver && !!p?.ok,
    /** O que acontece ao soltar aqui. */
    label: p?.ok ? p.label : "",
    /** Por que não aceita (vai no title). */
    reason: p && !p.ok ? p.reason : "",
  };
}

/** Classes do contorno de um alvo: aceita (tracejado), por cima (cheio) ou não aceita (apagado). */
export function dropClass(s: { valid: boolean; invalid: boolean; isOver: boolean }) {
  if (s.isOver) return "outline outline-2 outline-primary-gold outline-offset-2 bg-primary-gold/[0.08]";
  if (s.valid) return "outline-dashed outline-2 outline-primary-gold/55 outline-offset-2";
  if (s.invalid) return "opacity-40";
  return "";
}

/** Pé da conta presa: o motivo curto; tocar mostra o motivo inteiro e o que fazer. */
export function LockLine({ lock, onClick }: { lock: ContaLock; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${lock.why} ${lock.how}`}
      aria-label={`Presa: ${lock.why} ${lock.how}`}
      className="flex h-8 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg bg-orange-300/[0.08] px-2.5 text-left text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-300/15"
    >
      <LuLock size={13} className="shrink-0" aria-hidden />
      <span className="truncate">{lock.short}</span>
    </button>
  );
}

/** Alça para arrastar (cartão da mesa). */
export function DragGrip({ label }: { label: string }) {
  return (
    <span aria-hidden title={label} className="flex h-7 w-5 shrink-0 cursor-grab items-center justify-center text-primary-gold/60 active:cursor-grabbing">
      <LuGripVertical size={15} />
    </span>
  );
}

/** Faixa fixa embaixo: soltar aqui separa a comanda da conta. Só aparece quando dá. */
export function SeparateZone() {
  const { active } = useContext(DragCtx);
  const s = useDropTarget({ kind: "sozinha" });
  if (!active || !s.valid) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-4 z-40 flex justify-center">
      <div
        ref={s.ref}
        className={`pointer-events-auto flex h-14 w-full max-w-md items-center justify-center rounded-2xl border-2 border-dashed text-sm font-bold shadow-2xl backdrop-blur-md transition-colors ${
          s.isOver ? "border-orange-200 bg-orange-300/30 text-orange-50" : "border-orange-300/60 bg-secondary-black/90 text-orange-200"
        }`}
      >
        Soltar aqui: {s.label.toLowerCase()}
      </div>
    </div>
  );
}

/** Uma continha de papel com os números das comandas: o desenho de "quem paga com quem". */
function MiniBill({ numbers, compact }: { numbers: number[]; compact: boolean }) {
  if (compact) return <span className="h-4 w-3 rounded-[2px] border border-current bg-current/15" />;
  const shown = numbers.length > 3 ? numbers.slice(0, 2) : numbers;
  return (
    <span className="flex min-w-11 flex-col items-center rounded-[3px] bg-[#fbf8f0] px-1.5 py-1 font-mono text-[11px] sm:min-w-16 sm:text-sm sm:leading-[1.2] font-bold leading-[1.15] text-[#1a1714] shadow-md tabular-nums">
      {shown.map((n) => (
        <span key={n}>{n}</span>
      ))}
      {numbers.length > shown.length && <span>+{numbers.length - shown.length}</span>}
      <span className="mt-0.5 w-full border-t border-dashed border-[#1a1714]/50 pt-0.5 text-center font-sans text-[9px] font-semibold leading-none sm:text-[10px]">1 conta</span>
    </span>
  );
}

/**
 * De fora, em cima de uma conta: as escolhas cobrem a conta inteira (alvo grande
 * para o dedo) sem mexer no resto da tela, cada uma com o desenho de como as
 * contas ficam. Conta junta: pagar junto (uma conta só) ou pagar separado (outra
 * conta, no mesmo grupo). Conta de um grupo (`joinOnly`): só
 * entrar (a conta nova tem a faixa dela, embaixo).
 */
export function JoinChoice({ pendingId, ids, name, joinOnly = false, compact = false }: { pendingId: string; ids: string[]; name: string; joinOnly?: boolean; compact?: boolean }) {
  const { active, over, numbersOf, activeIds } = useContext(DragCtx);
  const inside = active?.kind === "comanda" ? ids.includes(active.id) : active?.kind === "conta" && active.pendingId === pendingId;
  const join = useDropTarget({ kind: "conta", pendingId }, inside, "#entrar");
  const sub = useDropTarget({ kind: "sub", pendingId }, inside || joinOnly, "#separada");
  if (!active || inside || (!join.valid && !sub.valid)) return null;
  const on = join.isOver || sub.isOver || over === keyOf({ kind: "conta", pendingId });
  const here = numbersOf(ids);
  const coming = numbersOf(activeIds);
  const half = (s: typeof join, bills: number[][], title: string, hint: string) =>
    s.valid && (
      <div
        ref={s.ref}
        className={`flex min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border-2 px-1.5 text-center transition-colors ${compact ? "" : "py-1.5 "}${
          s.isOver ? "border-primary-gold bg-primary-gold text-primary-black" : "border-dashed border-primary-gold/55 text-primary-gold"
        }`}
      >
        <span className={`flex items-center gap-1.5 font-bold leading-tight ${compact ? "text-[11px]" : "text-sm"}`}>
          {compact && (
            <span className="flex shrink-0 gap-0.5">
              {bills.map((b, i) => (
                <MiniBill key={i} numbers={b} compact />
              ))}
            </span>
          )}
          {title}
        </span>
        {!compact && (
          <>
            <span className="flex items-end gap-2">
              {bills.map((b, i) => (
                <MiniBill key={i} numbers={b} compact={false} />
              ))}
            </span>
            <span className={`text-xs leading-tight ${s.isOver ? "text-primary-black/80" : "text-primary-gold/80"}`}>{hint}</span>
          </>
        )}
      </div>
    );
  return (
    <div
      aria-hidden
      className={`absolute inset-0 z-10 grid auto-cols-fr grid-flow-col rounded-[inherit] bg-primary-black/90 backdrop-blur-[2px] transition-opacity motion-reduce:transition-none ${compact ? "gap-1 p-1" : "gap-2 p-2"} ${on ? "opacity-100" : "opacity-0"}`}
    >
      {half(join, [[...here, ...coming]], joinOnly ? `Pagar junto, na ${name}` : "Pagar junto", "uma conta só")}
      {half(sub, [here, coming], "Pagar separado", "duas contas, no mesmo grupo")}
    </div>
  );
}

/** "+ Conta separada" dentro do grupo (ou, com `from`, da conta junta que vira grupo: só para as comandas dela), só enquanto arrasta. */
export function NewContaZone({ target, from }: { target: Extract<DropTarget, { kind: "nova" | "sub" }>; from?: string[] }) {
  const { active } = useContext(DragCtx);
  const s = useDropTarget(target, !!from && !(active?.kind === "comanda" && from.includes(active.id)), "#zona");
  if (!active || !s.valid) return null;
  return (
    <div
      ref={s.ref}
      className={`flex h-12 items-center justify-center rounded-xl border-2 border-dashed text-xs font-bold transition-colors ${
        s.isOver ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/40 text-primary-gold/70"
      }`}
    >
      + Pagar separado: outra conta neste grupo
    </div>
  );
}

type DragDropState = ReturnType<typeof useDragItem> & { drop: ReturnType<typeof useDropTarget> };

/** Arrastável e/ou alvo, para usar dentro de listas (os hooks ficam num componente). */
export function DragDrop({ item, target, dragDisabled, only, children }: { item?: DragItem; target?: DropTarget; dragDisabled?: boolean; /** Só recebe comanda desta lista (a comanda de fora solta na conta em volta). */ only?: string[]; children: (s: DragDropState) => ReactNode }) {
  const drag = useDragItem(item ?? null, dragDisabled);
  const { active, plan } = useContext(DragCtx);
  const own = useDropTarget(target ?? null, !!only && !!active && !(active.kind === "comanda" && only.includes(active.id)));
  // Conta com pagamento não recebe, mas aceita outra conta no grupo: não apaga
  const subOk = own.invalid && target?.kind === "conta" && !!plan({ kind: "sub", pendingId: target.pendingId })?.ok;
  const drop = subOk ? { ...own, invalid: false, valid: true } : own;
  return <>{children({ ...drag, drop })}</>;
}
