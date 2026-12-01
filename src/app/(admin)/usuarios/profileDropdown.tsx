"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LuBan, LuCheck, LuChevronDown, LuCrown, LuLock, LuSettings2, LuShieldCheck, LuTriangleAlert } from "react-icons/lu";
import { ALL_PERMISSIONS, NO_ACCESS, type PermissionProfile } from "@/permissions/catalog";

/** Como mostrar o acesso de alguém (perfil, acesso total, master ou perfil apagado). */
export function accessLook(profileId: string | null | undefined, profiles: PermissionProfile[], master = false) {
  if (master) return { name: "Master", detail: "Acesso máximo, sempre", color: "#e6c56b", kind: "master" as const };
  if (!profileId) return { name: "Acesso total", detail: "Sem perfil: pode tudo", color: "", kind: "total" as const };
  if (profileId === NO_ACCESS) return { name: "Sem acesso", detail: "Só a Ajuda, até ganhar um perfil", color: "", kind: "none" as const };
  const p = profiles.find((x) => x.id === profileId);
  if (!p) return { name: "Perfil apagado", detail: "Sem acesso até ganhar outro perfil", color: "#f87171", kind: "missing" as const };
  return { name: p.name, detail: `${p.permissions.length} de ${ALL_PERMISSIONS.length} permissões`, color: p.color, kind: "profile" as const };
}

function Dot({ color, kind }: { color: string; kind: ReturnType<typeof accessLook>["kind"] }) {
  if (kind === "master") return <LuCrown size={14} className="shrink-0 text-primary-gold" />;
  if (kind === "total") return <LuShieldCheck size={14} className="shrink-0 text-primary-gold/70" />;
  if (kind === "none") return <LuBan size={14} className="shrink-0 text-primary-gold/45" />;
  if (kind === "missing") return <LuTriangleAlert size={14} className="shrink-0 text-invalid-color" />;
  return <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-black/30" style={{ background: color }} />;
}

type Option = { id: string | null; name: string; detail: string; color: string; kind: "none" | "total" | "profile" };

/**
 * Escolha do perfil de uma pessoa: um botão com o perfil atual (cor, nome e
 * quantas permissões) que abre a lista. Travado, vira só uma etiqueta.
 */
export default function ProfileDropdown({
  value,
  profiles,
  onChange,
  locked,
  lockedReason,
  label,
  onManage,
}: {
  value: string | null | undefined;
  profiles: PermissionProfile[];
  onChange: (id: string | null) => void;
  locked?: boolean;
  /** Por que não dá para trocar (aparece ao passar o mouse). */
  lockedReason?: string;
  label: string;
  /** Link "Gerenciar perfis" no fim da lista. */
  onManage?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const look = accessLook(value, profiles);

  const options: Option[] = [
    { id: NO_ACCESS, name: "Sem acesso", detail: "Não abre nada além da Ajuda (padrão de quem é aprovado)", color: "", kind: "none" },
    { id: null, name: "Acesso total", detail: "Sem perfil: pode tudo, como antes dos perfis", color: "", kind: "total" },
    ...profiles.map((p) => ({
      id: p.id,
      name: p.name,
      detail: p.description || `${p.permissions.length} de ${ALL_PERMISSIONS.length} permissões`,
      color: p.color,
      kind: "profile" as const,
    })),
  ];
  const selectedIdx = Math.max(0, options.findIndex((o) => o.id === (value ?? null)));

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (o: Option) => {
    setOpen(false);
    if (o.id !== (value ?? null)) onChange(o.id);
  };

  if (locked) {
    return (
      <span
        title={lockedReason}
        className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/40 px-3 text-left sm:w-[230px]"
      >
        <Dot color={look.color} kind={look.kind} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[13px] font-semibold text-primary-gold">{look.name}</span>
          <span className="truncate text-[10px] text-primary-gold/45">{look.detail}</span>
        </span>
        <LuLock size={12} className="shrink-0 text-primary-gold/35" />
      </span>
    );
  }

  return (
    <div ref={wrap} className="relative w-full sm:w-[230px]">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setActive(selectedIdx);
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
              setActive(selectedIdx);
              setOpen(true);
            } else setActive((a) => (e.key === "ArrowDown" ? Math.min(a + 1, options.length - 1) : Math.max(a - 1, 0)));
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className={`flex h-10 w-full items-center gap-2 rounded-xl border px-3 text-left transition-colors ${
          open ? "border-primary-gold/70 bg-primary-gold/10" : look.kind === "missing" ? "border-invalid-color/50 bg-invalid-color/[0.06]" : "border-primary-gold/25 bg-primary-black/60 hover:border-primary-gold/55"
        }`}
      >
        <Dot color={look.color} kind={look.kind} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className={`truncate text-[13px] font-semibold ${look.kind === "missing" ? "text-invalid-color" : "text-primary-gold"}`}>{look.name}</span>
          <span className="truncate text-[10px] text-primary-gold/45">{look.detail}</span>
        </span>
        <LuChevronDown size={15} className={`shrink-0 text-primary-gold/55 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-1.5 w-full min-w-[270px] overflow-hidden rounded-xl border border-primary-gold/30 bg-[#15120f] shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
          <ul id={listId} role="listbox" aria-label={label} className="max-h-[300px] overflow-y-auto p-1">
            {options.map((o, i) => {
              const selected = i === selectedIdx;
              return (
                <li
                  key={o.id ?? "total"}
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 ${i === active ? "bg-primary-gold/10" : ""}`}
                >
                  <Dot color={o.color} kind={o.kind} />
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className={`truncate text-[13px] font-semibold ${selected ? "text-primary-gold" : "text-primary-gold/85"}`}>{o.name}</span>
                    <span className="truncate text-[11px] text-primary-gold/45">{o.detail}</span>
                  </span>
                  {selected && <LuCheck size={15} strokeWidth={3} className="shrink-0 text-primary-gold" />}
                </li>
              );
            })}
          </ul>
          {onManage && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onManage();
              }}
              className="flex w-full items-center gap-2 border-t border-primary-gold/10 px-3.5 py-2.5 text-left text-xs font-semibold text-primary-gold/65 transition-colors hover:bg-primary-gold/[0.06] hover:text-primary-gold"
            >
              <LuSettings2 size={13} /> {profiles.length ? "Criar ou editar perfis" : "Criar o primeiro perfil"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
