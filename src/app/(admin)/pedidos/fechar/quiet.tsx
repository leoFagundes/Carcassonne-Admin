"use client";

/**
 * Peças do Fechar conta: a etiqueta do atalho (só aparece segurando Alt) e o
 * menu para o que se usa de vez em quando. Teclado no menu: ↑ ↓ escolhem,
 * Enter aciona, Esc ou Tab fecham e o foco volta para o botão.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { LuCheck } from "react-icons/lu";
import PopoverMenu from "@/components/popoverMenu";

/** Etiqueta do atalho, por cima do canto do botão: não ocupa espaço nem empurra nada. O botão precisa ser `relative`. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd aria-hidden className="pointer-events-none absolute -right-1 -top-2.5 z-10 hidden whitespace-nowrap rounded bg-primary-gold px-1 py-px font-sans text-[10px] font-bold leading-tight text-primary-black shadow group-data-[alt]/fechar:block">
      {children}
    </kbd>
  );
}

/** Botão que abre um menu. `children` recebe como fechar. */
export function QuietMenu({ label, button, className, children, width = 300, shortcut }: { label: string; button: ReactNode; className: string; children: (close: () => void) => ReactNode; width?: number; shortcut?: string }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [])];
  useEffect(() => {
    if (!open) return;
    const f = requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(f);
  }, [open]);
  const back = () => {
    setOpen(false);
    opener.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      return back();
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus();
  };
  return (
    <PopoverMenu
      open={open}
      onOpenChange={setOpen}
      label={label}
      width={width}
      placement="top-start"
      anchor={
        <button ref={opener} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)} className={`relative ${className}`}>
          {button}
          {shortcut && <Key>{shortcut}</Key>}
        </button>
      }
    >
      {/* Foco foi para outro lugar (um atalho abriu uma janela): o menu fecha */}
      <div ref={list} onKeyDown={onKey} onBlur={(e) => e.relatedTarget && e.relatedTarget !== opener.current && !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)} className="flex flex-col gap-0.5">
        {children(back)}
      </div>
    </PopoverMenu>
  );
}

/** Linha de marcar dentro do menu. */
export function MenuCheck({ on, label, hint, onToggle }: { on: boolean; label: string; hint?: string; onToggle: () => void }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} onClick={onToggle} className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-primary-gold/90 hover:bg-primary-gold/10">
      <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/40"}`}>
        {on && <LuCheck size={13} strokeWidth={3} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        {label}
        {hint && <span className="text-[11px] text-primary-gold/65">{hint}</span>}
      </span>
    </button>
  );
}

/** Linha de ação dentro do menu. */
export function MenuAction({ icon, label, hint, right, active = false, onClick }: { icon: ReactNode; label: string; hint?: string; right?: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-primary-gold/10 ${active ? "text-sky-100" : "text-primary-gold/90"}`}>
      <span aria-hidden className="flex w-5 shrink-0 justify-center text-primary-gold/70">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        {label}
        {hint && <span className="text-[11px] text-primary-gold/65">{hint}</span>}
      </span>
      {right && <span className="shrink-0 text-[11px] text-primary-gold/70">{right}</span>}
    </button>
  );
}
