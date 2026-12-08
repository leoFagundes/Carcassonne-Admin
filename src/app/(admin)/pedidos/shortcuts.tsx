"use client";

/**
 * Atalhos de teclado (Pedidos e Lançar): escuta a janela inteira, com o foco
 * em qualquer lugar, e vale só na camada de cima (página, fechar conta ou a
 * gaveta aberta: ver layers). Cada computador guarda os seus (no navegador);
 * a ajuda ("?" ou o botão Atalhos) mostra todos e deixa trocar.
 */
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LuKeyboard, LuRotateCcw } from "react-icons/lu";
import {
  AREA_LABEL,
  bindingProblem,
  comboFromEvent,
  comboLabel,
  FIXED_SHORTCUTS,
  resolveBindings,
  sanitizeBindings,
  SHORTCUTS,
  shouldFire,
  type Bindings,
  type ShortcutArea,
  type ShortcutId,
} from "@/pedidos/shortcuts";
import BottomSheet from "../lancar/bottomSheet";
import { isTopLayer, LayerContext } from "../lancar/layers";

const STORAGE_KEY = "carcassonne.atalhos";
const DEFAULTS = resolveBindings({});

// ── Guardado no navegador (vale para as duas telas e as outras abas) ──

let overrides: Partial<Bindings> = {};
let snapshot: Bindings = DEFAULTS;
let loaded = false;
/** Trocando um atalho na ajuda: nenhum atalho dispara. */
let capturing = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    overrides = sanitizeBindings(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    overrides = {};
  }
  snapshot = resolveBindings(overrides);
}

function commit(next: Partial<Bindings>) {
  overrides = next;
  snapshot = resolveBindings(next);
  try {
    if (Object.keys(next).length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Navegador sem espaço ou bloqueado: vale só até fechar
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    loaded = false;
    load();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useBindings(): Bindings {
  return useSyncExternalStore(
    subscribe,
    () => (load(), snapshot),
    () => DEFAULTS,
  );
}

/** Nome do atalho para mostrar nos botões ("Alt+A"). */
export function useShortcutLabel(id: ShortcutId): string {
  return comboLabel(useBindings()[id]);
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.tagName === "INPUT") return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes((el as HTMLInputElement).type);
  return el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

/**
 * Roda `handler` quando o atalho é apertado (foco em qualquer lugar da tela), se
 * a camada de quem chamou é a de cima. A ajuda ("?") vale sempre.
 */
export function useShortcut(id: ShortcutId, handler: () => void, enabled = true) {
  const combo = useBindings()[id];
  const layer = useContext(LayerContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (capturing || e.isComposing || (id !== "geral.ajuda" && !isTopLayer(layer)) || !shouldFire(e, combo, isTyping(e.target))) return;
      e.preventDefault();
      if (!e.repeat) ref.current();
    };
    // Captura: dispara antes dos campos e janelas da tela
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [id, combo, enabled, layer]);
}

// ── Ajuda: lista e troca ──

const kbd = "inline-flex min-w-7 items-center justify-center rounded-md border border-primary-gold/30 bg-primary-black/60 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary-gold";

function Row({ id, label, combo, bindings }: { id: ShortcutId; label: string; combo: string; bindings: Bindings }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const changed = combo !== DEFAULTS[id];

  useEffect(() => {
    if (!listening) return;
    capturing = true;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        setListening(false);
        setError("");
        return;
      }
      const next = comboFromEvent(e);
      if (!next) return;
      const problem = bindingProblem(id, next, bindings);
      if (problem) return setError(problem);
      const rest = { ...overrides };
      if (next === DEFAULTS[id]) delete rest[id];
      else rest[id] = next;
      commit(rest);
      setError("");
      setListening(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      capturing = false;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [listening, id, bindings]);

  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-sm text-primary-gold/85">{label}</span>
        {listening ? (
          <span className="rounded-md border border-dashed border-sky-300/60 px-2 py-0.5 text-xs text-sky-200" aria-live="polite">
            Aperte o novo atalho… (Esc cancela)
          </span>
        ) : (
          <kbd className={`${kbd} ${changed ? "border-sky-300/50 text-sky-200" : ""}`}>{comboLabel(combo)}</kbd>
        )}
        <button
          type="button"
          onClick={() => (setListening((v) => !v), setError(""))}
          aria-label={`Trocar o atalho de ${label}`}
          className="h-8 cursor-pointer rounded-lg px-2 text-xs text-primary-gold/60 hover:text-primary-gold"
        >
          {listening ? "Cancelar" : "Trocar"}
        </button>
        {changed && !listening && (
          <button
            type="button"
            onClick={() => {
              const rest = { ...overrides };
              delete rest[id];
              const problem = bindingProblem(id, DEFAULTS[id], resolveBindings(rest));
              if (problem) return setError(`O padrão (${comboLabel(DEFAULTS[id])}) não dá: ${problem}`);
              commit(rest);
            }}
            aria-label={`Voltar ${label} ao padrão (${comboLabel(DEFAULTS[id])})`}
            title={`Padrão: ${comboLabel(DEFAULTS[id])}`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:text-primary-gold"
          >
            <LuRotateCcw size={13} />
          </button>
        )}
      </div>
      {error && (
        <span role="alert" className="text-xs text-orange-300">
          {error}
        </span>
      )}
    </li>
  );
}

/** Botão "Atalhos" + a ajuda. `areas`: o que vale nesta tela (Em todas as telas entra sempre). */
export default function ShortcutsHelp({ areas }: { areas: ShortcutArea[] }) {
  const [open, setOpen] = useState(false);
  const bindings = useBindings();
  useShortcut("geral.ajuda", () => setOpen((o) => !o));
  const shown: ShortcutArea[] = ["geral", ...areas.filter((a) => a !== "geral")];
  const anyChanged = SHORTCUTS.some((s) => bindings[s.id] !== s.default);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Atalhos de teclado (${comboLabel(bindings["geral.ajuda"])})`}
        className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary-gold/20 px-3 text-xs text-primary-gold/60 transition-colors hover:border-primary-gold/50 hover:text-primary-gold sm:flex"
      >
        <LuKeyboard size={14} /> Atalhos <kbd className="font-mono text-[10px] opacity-70">{comboLabel(bindings["geral.ajuda"])}</kbd>
      </button>
      {open && (
        <BottomSheet
          tall
          title="Atalhos de teclado"
          subtitle="Funcionam com o foco em qualquer lugar da tela. Os trocados ficam guardados neste computador."
          onClose={() => setOpen(false)}
          footer={
            anyChanged ? (
              <button
                type="button"
                onClick={() => commit({})}
                className="flex h-10 cursor-pointer items-center gap-1.5 self-start rounded-lg px-3 text-xs text-primary-gold/60 hover:text-primary-gold"
              >
                <LuRotateCcw size={13} /> Voltar todos ao padrão
              </button>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-5 pb-1">
            {shown.map((area) => {
              const list = SHORTCUTS.filter((s) => s.area === area);
              const fixed = FIXED_SHORTCUTS.filter((f) => f.area === area);
              if (!list.length && !fixed.length) return null;
              return (
                <section key={area} className="flex flex-col">
                  <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{AREA_LABEL[area]}</h3>
                  <ul className="divide-y divide-primary-gold/10">
                    {list.map((s) => (
                      <Row key={s.id} id={s.id} label={s.label} combo={bindings[s.id]} bindings={bindings} />
                    ))}
                    {fixed.map((f) => (
                      <li key={`${f.keys}-${f.label}`} className="flex items-center gap-2 py-2">
                        <span className="min-w-0 flex-1 text-sm text-primary-gold/60">{f.label}</span>
                        <kbd className={`${kbd} opacity-70`}>{f.keys}</kbd>
                        <span className="w-[4.5rem] text-right text-[10px] text-primary-gold/35">fixo</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </BottomSheet>
      )}
    </>
  );
}
