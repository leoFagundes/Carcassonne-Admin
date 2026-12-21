"use client";

/**
 * Atalhos de teclado (Pedidos e Lançar): escuta a janela inteira, com o foco
 * em qualquer lugar, e vale só na camada de cima (página, fechar conta ou a
 * gaveta aberta: ver layers). Valem para o pub todo (guardados no site): a
 * ajuda ("?" ou o botão Atalhos) mostra todos, e quem edita o cardápio de
 * vendas troca. Uma cópia fica no navegador para abrir já certo (e sem internet).
 */
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LuGlobe, LuKeyboard, LuRotateCcw, LuTriangleAlert } from "react-icons/lu";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { saveShortcuts, subscribeShortcuts } from "@/services/repositories/ShortcutsRepository";
import {
  AREA_LABEL,
  comboFromEvent,
  comboLabel,
  comboProblem,
  conflictWith,
  reassign,
  unassigned,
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
import ShortcutPresets from "./shortcutPresets";
import { isTopLayer, LayerContext } from "../lancar/layers";

/** Cópia dos atalhos do pub neste navegador (abre já certo, mesmo sem internet). */
const CACHE_KEY = "carcassonne.atalhos.pub";
/** Atalhos de antes (cada computador tinha os seus): dá para levar para o pub. */
const LEGACY_KEY = "carcassonne.atalhos";
const DEFAULTS = resolveBindings({});

// ── Atalhos do pub: lidos do site, ao vivo (vale para as duas telas) ──

let overrides: Partial<Bindings> = {};
let snapshot: Bindings = DEFAULTS;
let meta: { by: string; updatedAt: number | null } = { by: "", updatedAt: null };
let loaded = false;
/** Trocando um atalho na ajuda: nenhum atalho dispara. */
let capturing = false;
const listeners = new Set<() => void>();
let stopSite: (() => void) | null = null;

function apply(next: Partial<Bindings>) {
  overrides = next;
  snapshot = resolveBindings(next);
  listeners.forEach((l) => l());
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    overrides = sanitizeBindings(JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? "{}"));
  } catch {
    overrides = {};
  }
  snapshot = resolveBindings(overrides);
}

function remember(next: Partial<Bindings>) {
  try {
    if (Object.keys(next).length) window.localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // Navegador sem espaço ou bloqueado: só não guarda a cópia
  }
}

/** Grava no site para o pub todo; volta ao que era se não der. Devolve o erro (ou null). */
async function commit(next: Partial<Bindings>, by: string): Promise<string | null> {
  const before = overrides;
  apply(next);
  try {
    await saveShortcuts(next, by);
    remember(next);
    return null;
  } catch (error) {
    console.error("Erro ao salvar os atalhos:", error);
    apply(before);
    return "Não deu para salvar no site. Confira a internet (e se as regras do banco já foram publicadas).";
  }
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  if (!stopSite)
    stopSite = subscribeShortcuts(
      (doc) => {
        meta = { by: doc.by, updatedAt: doc.updatedAt };
        remember(doc.bindings);
        apply(doc.bindings);
      },
      // Sem acesso ou sem internet: fica com a cópia deste navegador
      (error) => console.warn("Atalhos do pub indisponíveis:", error.message),
    );
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stopSite?.();
      stopSite = null;
    }
  };
}

/** Atalhos que este computador tinha antes de valerem para o pub (null: nenhum). */
function legacyBindings(): Partial<Bindings> | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    const b = raw ? sanitizeBindings(JSON.parse(raw)) : {};
    return Object.keys(b).length ? b : null;
  } catch {
    return null;
  }
}
const dropLegacy = () => {
  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // nada a fazer
  }
};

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

const labelOf = (id: ShortcutId) => SHORTCUTS.find((s) => s.id === id)?.label ?? id;

/** Destaca rapidinho a linha que ficou sem atalho (e rola até ela). */
function flashRow(id: ShortcutId) {
  requestAnimationFrame(() => {
    const el = document.getElementById(`atalho-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    el.animate([{ boxShadow: "0 0 0 3px rgba(251,146,60,0.7)" }, { boxShadow: "0 0 0 3px rgba(251,146,60,0)" }], { duration: 1600, easing: "ease-out" });
  });
}

function Row({ id, label, combo, bindings, canEdit, by }: { id: ShortcutId; label: string; combo: string; bindings: Bindings; canEdit: boolean; by: string }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  /** Tecla que já é de outro: espera a confirmação. */
  const [pending, setPending] = useState<{ combo: string; other: ShortcutId } | null>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const empty = combo === "";
  const changed = combo !== DEFAULTS[id];

  useEffect(() => {
    if (pending) yesRef.current?.focus();
  }, [pending]);

  const save = (next: Partial<Bindings>) => void commit(next, by).then((e) => e && setError(e));
  /** Tenta dar `next` para este atalho: briga com outro? Pergunta antes. */
  const take = (next: string) => {
    const shape = comboProblem(next);
    if (shape) return setError(shape);
    setError("");
    const other = conflictWith(id, next, bindings);
    if (other) return setPending({ combo: next, other });
    save(reassign(overrides, id, next, bindings));
  };
  const confirm = () => {
    if (!pending) return;
    save(reassign(overrides, id, pending.combo, bindings));
    flashRow(pending.other);
    setPending(null);
  };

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
      // Formato que não serve: continua esperando outra tecla
      const shape = comboProblem(next);
      if (shape) return setError(shape);
      setListening(false);
      take(next);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      capturing = false;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [listening, id, bindings, by]);

  return (
    <li id={`atalho-${id}`} className={`flex flex-col gap-1 py-2 ${empty ? "-mx-2 my-1 rounded-lg border border-orange-400/40 bg-orange-400/[0.07] px-2" : ""}`}>
      <div className="flex items-center gap-2">
        <span className={`min-w-0 flex-1 text-sm ${empty ? "font-medium text-orange-200" : "text-primary-gold/85"}`}>{label}</span>
        {listening ? (
          <span className="rounded-md border border-dashed border-sky-300/60 px-2 py-0.5 text-xs text-sky-200" aria-live="polite">
            Aperte o novo atalho… (Esc cancela)
          </span>
        ) : empty ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-orange-300/70 px-2 py-0.5 text-xs font-semibold text-orange-200">
            <LuTriangleAlert size={12} /> Sem atalho
          </span>
        ) : (
          <kbd className={`${kbd} ${changed ? "border-sky-300/50 text-sky-200" : ""}`}>{comboLabel(combo)}</kbd>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => (setListening((v) => !v), setError(""), setPending(null))}
            aria-label={`${empty ? "Escolher um atalho para" : "Trocar o atalho de"} ${label}`}
            className={`h-8 cursor-pointer rounded-lg px-2 text-xs ${empty && !listening ? "font-semibold text-orange-200 hover:text-orange-100" : "text-primary-gold/60 hover:text-primary-gold"}`}
          >
            {listening ? "Cancelar" : empty ? "Escolher" : "Trocar"}
          </button>
        )}
        {canEdit && changed && !listening && (
          <button
            type="button"
            onClick={() => take(DEFAULTS[id])}
            aria-label={`Voltar ${label} ao padrão (${comboLabel(DEFAULTS[id])})`}
            title={`Padrão: ${comboLabel(DEFAULTS[id])}`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:text-primary-gold"
          >
            <LuRotateCcw size={13} />
          </button>
        )}
      </div>
      {empty && !listening && !pending && (
        <span className="text-xs text-orange-200/80">
          Ficou sem atalho: a tecla dele foi para outro.{canEdit ? ` Escolha uma tecla nova ou volte ao padrão (${comboLabel(DEFAULTS[id])}).` : ""}
        </span>
      )}
      {pending && (
        <div
          role="alertdialog"
          aria-label="Confirmar a troca do atalho"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            setPending(null);
          }}
          className="mt-1 flex flex-col gap-2.5 rounded-lg border border-orange-400/40 bg-orange-400/[0.08] p-3 text-xs text-orange-100"
        >
          <p className="leading-relaxed">
            <kbd className={kbd}>{comboLabel(pending.combo)}</kbd> já é o atalho de <strong>“{labelOf(pending.other)}”</strong>. Usar em “{label}” mesmo assim?{" "}
            <strong>“{labelOf(pending.other)}” fica sem atalho</strong> até alguém escolher outro.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              ref={yesRef}
              type="button"
              onClick={confirm}
              className="h-9 cursor-pointer rounded-lg bg-orange-300 px-3 text-xs font-semibold text-primary-black hover:bg-orange-200"
            >
              Sim, trocar
            </button>
            <button type="button" onClick={() => setPending(null)} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-orange-100/80 hover:text-orange-100">
              Cancelar
            </button>
          </div>
        </div>
      )}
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
  const { can, me } = usePermissions();
  const canEdit = can("pedidos.cardapio");
  const by = me.name || me.email || "Admin";
  const [legacy, setLegacy] = useState<Partial<Bindings> | null>(null);
  const [legacyError, setLegacyError] = useState("");
  useShortcut("geral.ajuda", () => setOpen((o) => !o));
  // Ao abrir: atalhos próprios deste computador (de antes) que diferem dos do pub
  useEffect(() => {
    if (!open) return;
    const old = legacyBindings();
    const differs = old && JSON.stringify(resolveBindings(old)) !== JSON.stringify(resolveBindings(overrides));
    if (old && !differs) dropLegacy();
    setLegacy(differs ? old : null);
    setLegacyError("");
  }, [open]);
  const lastChange =
    meta.updatedAt && meta.by
      ? `Última troca: ${meta.by}, ${new Date(meta.updatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.`
      : "";
  const shown: ShortcutArea[] = ["geral", ...areas.filter((a) => a !== "geral")];
  const missing = unassigned(bindings).filter((id) => shown.includes(SHORTCUTS.find((s) => s.id === id)!.area));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Atalhos de teclado (${comboLabel(bindings["geral.ajuda"])})${missing.length ? ` · ${missing.length} sem atalho` : ""}`}
        className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary-gold/20 px-3 text-xs text-primary-gold/60 transition-colors hover:border-primary-gold/50 hover:text-primary-gold sm:flex"
      >
        <LuKeyboard size={14} /> Atalhos <kbd className="font-mono text-[10px] opacity-70">{comboLabel(bindings["geral.ajuda"])}</kbd>
        {missing.length > 0 && <span className="h-2 w-2 rounded-full bg-orange-400" aria-hidden />}
      </button>
      {open && (
        <BottomSheet
          tall
          title="Atalhos de teclado"
          subtitle={`Funcionam com o foco em qualquer lugar da tela. Valem para o pub todo: trocou aqui, muda em todos os computadores.${canEdit ? "" : " Só quem edita o cardápio de vendas troca."}`}
          onClose={() => setOpen(false)}
        >
          <div className="flex flex-col gap-5 pb-1">
            {lastChange && (
              <p className="flex items-center gap-2 text-xs text-primary-gold/55">
                <LuGlobe size={13} className="shrink-0" /> {lastChange}
              </p>
            )}
            {missing.length > 0 && (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-orange-400/35 bg-orange-400/[0.07] p-3 text-xs text-orange-100">
                <LuTriangleAlert size={14} className="mt-0.5 shrink-0 text-orange-300" />
                <span>
                  {missing.length === 1 ? "1 ação ficou sem atalho" : `${missing.length} ações ficaram sem atalho`}: {missing.map(labelOf).join(", ")}. {missing.length === 1 ? "Está marcada" : "Estão marcadas"} em laranja na lista.
                </span>
              </p>
            )}
            {legacy && (
              <div role="status" className="flex flex-col gap-2 rounded-xl border border-sky-400/25 bg-sky-400/[0.06] p-3 text-xs text-sky-100/90">
                <p>
                  Este computador tinha atalhos próprios (
                  {Object.entries(legacy)
                    .map(([id, combo]) => `${SHORTCUTS.find((s) => s.id === id)?.label ?? id}: ${comboLabel(combo as string)}`)
                    .join("; ")}
                  ). Agora valem os do pub, iguais em todos os computadores.
                </p>
                <div className="flex flex-wrap gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        void commit({ ...overrides, ...legacy }, by).then((e) => {
                          if (e) return setLegacyError(e);
                          dropLegacy();
                          setLegacy(null);
                        })
                      }
                      className="h-8 cursor-pointer rounded-lg border border-sky-300/40 px-3 font-semibold text-sky-100 hover:border-sky-200/70"
                    >
                      Usar estes para o pub todo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (dropLegacy(), setLegacy(null))}
                    className="h-8 cursor-pointer rounded-lg px-3 text-sky-100/80 hover:text-sky-100"
                  >
                    {canEdit ? "Deixar como está no pub" : "Entendi"}
                  </button>
                </div>
                {legacyError && <span role="alert" className="text-orange-300">{legacyError}</span>}
              </div>
            )}
            <ShortcutPresets current={overrides} canEdit={canEdit} by={by} onUse={(next) => commit(next, by)} />
            {shown.map((area) => {
              const list = SHORTCUTS.filter((s) => s.area === area);
              const fixed = FIXED_SHORTCUTS.filter((f) => f.area === area);
              if (!list.length && !fixed.length) return null;
              return (
                <section key={area} className="flex flex-col">
                  <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70">{AREA_LABEL[area]}</h3>
                  <ul className="divide-y divide-primary-gold/10">
                    {list.map((s) => (
                      <Row key={s.id} id={s.id} label={s.label} combo={bindings[s.id]} bindings={bindings} canEdit={canEdit} by={by} />
                    ))}
                    {fixed.map((f) => (
                      <li key={`${f.keys}-${f.label}`} className="flex items-center gap-2 py-2">
                        <span className="min-w-0 flex-1 text-sm text-primary-gold/60">{f.label}</span>
                        <kbd className={`${kbd} opacity-70`}>{f.keys}</kbd>
                        <span className="w-[4.5rem] text-right text-[10px] text-primary-gold/60">fixo</span>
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
