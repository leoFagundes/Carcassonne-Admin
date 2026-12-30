"use client";

/**
 * Arrastar no Ao vivo (Lista e Mesas): segurar e arrastar uma comanda (ou a
 * mesa, em Mesas) para juntar ou separar contas. No celular: segurar ~0,25 s;
 * no computador: clicar e arrastar. Os alvos válidos ganham contorno; o alvo
 * sob o dedo diz o que vai acontecer. Soltar no vazio não muda nada.
 * A regra fica em @/pedidos/dragContas; aqui só o arrastar e o visual.
 */
import { createContext, useCallback, useContext, useId, useMemo, useState, type ReactNode } from "react";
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
import { LuGripVertical, LuLink, LuPlus } from "react-icons/lu";
import { planDrop, type DragItem, type DropPlan, type DropTarget, type OpenComanda } from "@/pedidos/dragContas";
import type { PendingConta } from "@/pedidos/pendingConta";

type Ctx = { active: DragItem | null; over: string | null; plan: (t: DropTarget) => DropPlan | null; enabled: boolean };
const DragCtx = createContext<Ctx>({ active: null, over: null, plan: () => null, enabled: false });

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

export function LiveDnd({
  enabled,
  open,
  pendings,
  overlay,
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
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  // Desligado (sem permissão de fechar, ou gravando): o contexto fica, mas nada arrasta (useDragItem desliga)
  const plan = useCallback((t: DropTarget) => (active ? planDrop(active, t, { open, pendings }) : null), [active, open, pendings]);
  const value = useMemo(() => ({ active, over, plan, enabled }), [active, over, plan, enabled]);
  const overPlan = overTarget ? plan(overTarget) : null;
  const overLabel = overPlan?.ok ? overPlan.label : "";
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
    if (item && item.kind !== "mesa" && !e.over && outside) return outside.onDrop(item);
    if (!item || !target) return;
    const p = planDrop(item, target, { open, pendings });
    if (p.ok) onDrop(item, target, p);
  };

  return (
    <DragCtx.Provider value={value}>
      <DndContext
        sensors={sensors}
        collisionDetection={innermost}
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
              const t = o?.data.current?.target as DropTarget | undefined;
              const p = t && active ? planDrop(active, t, { open, pendings }) : null;
              return p?.ok ? `${p.label}.` : "Fora de um lugar para soltar.";
            },
            onDragEnd: ({ over: o, active: a }) => (o ? "Solto." : outside && ((a.data.current?.item as DragItem | undefined)?.kind ?? "mesa") !== "mesa" ? "Solto fora: escolha a mesa nova." : "Solto fora: nada mudou."),
            onDragCancel: () => "Cancelado: nada mudou.",
          },
        }}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {active ? (
            // O que vai acontecer fica em cima do que está sendo arrastado (o dedo cobre o alvo)
            <div className="pointer-events-none flex cursor-grabbing flex-col items-start gap-1.5">
              <span className={`${onChoice ? "invisible " : ""}max-w-[85vw] truncate rounded-full px-2.5 py-1 text-xs font-bold shadow-lg ${overLabel ? "bg-primary-gold text-primary-black" : "border border-primary-gold/30 bg-secondary-black/95 text-primary-gold/75"}`}>
                {overLabel || (active.kind !== "mesa" && outside && !over ? outside.label : "Solte sobre uma comanda, conta ou mesa")}
              </span>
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
    handlers: enabled && !disabled ? listeners : undefined,
    isDragging,
    /** Classe para o elemento: sem seleção de texto e sem menu do toque longo. */
    dragClass: enabled && !disabled ? "select-none [-webkit-touch-callout:none] touch-manipulation" : "",
  };
}

/** Estado de um alvo enquanto arrasta. */
/** `suffix`: dois alvos com o mesmo efeito (ex.: o contorno do grupo e o "+ Nova conta") precisam de ids diferentes. */
export function useDropTarget(target: DropTarget | null, disabled = false, suffix = "") {
  const { active, over, plan } = useContext(DragCtx);
  const none = useId();
  const id = target ? keyOf(target) + suffix : `nada-${none}`;
  const p = active && target && !disabled ? plan(target) : null;
  const { setNodeRef } = useDroppable({ id, data: { target }, disabled: !p?.ok });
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

/**
 * De fora, em cima de uma conta: as escolhas cobrem a conta inteira (alvo grande
 * para o dedo) sem mexer no resto da tela. Conta junta: entrar nela ou ficar
 * no mesmo grupo com a conta separada. Conta de um grupo (`joinOnly`): só
 * entrar (a conta nova tem a faixa dela, embaixo).
 */
export function JoinChoice({ pendingId, ids, name, joinOnly = false, compact = false }: { pendingId: string; ids: string[]; name: string; joinOnly?: boolean; compact?: boolean }) {
  const { active, over } = useContext(DragCtx);
  const inside = active?.kind === "comanda" ? ids.includes(active.id) : active?.kind === "conta" && active.pendingId === pendingId;
  const join = useDropTarget({ kind: "conta", pendingId }, inside, "#entrar");
  const sub = useDropTarget({ kind: "sub", pendingId }, inside || joinOnly, "#separada");
  if (!active || inside || (!join.valid && !sub.valid)) return null;
  const on = join.isOver || sub.isOver || over === keyOf({ kind: "conta", pendingId });
  const half = (s: typeof join, icon: ReactNode, title: string, hint: string) =>
    s.valid && (
      <div
        ref={s.ref}
        className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 px-1.5 text-center transition-colors ${
          s.isOver ? "border-primary-gold bg-primary-gold text-primary-black" : "border-dashed border-primary-gold/55 text-primary-gold"
        }`}
      >
        <span className={`flex items-center gap-1.5 font-bold leading-tight ${compact ? "text-[11px]" : "text-sm"}`}>
          <span className={compact ? "max-sm:hidden" : ""}>{icon}</span> {title}
        </span>
        {!compact && <span className={`text-[11px] leading-tight ${s.isOver ? "text-primary-black/75" : "text-primary-gold/70"}`}>{hint}</span>}
      </div>
    );
  return (
    <div
      aria-hidden
      className={`absolute inset-0 z-10 grid auto-cols-fr grid-flow-col rounded-[inherit] bg-primary-black/90 backdrop-blur-[2px] transition-opacity motion-reduce:transition-none ${compact ? "gap-1 p-1" : "gap-2 p-2"} ${on ? "opacity-100" : "opacity-0"}`}
    >
      {half(join, <LuLink size={14} />, joinOnly ? `Entrar na ${name}` : "Entrar nesta conta", "todas pagam juntas")}
      {half(sub, <LuPlus size={14} />, "Conta separada", "no mesmo grupo, paga à parte")}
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
      + Conta separada neste grupo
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
