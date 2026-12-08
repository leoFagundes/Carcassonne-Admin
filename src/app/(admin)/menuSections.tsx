"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LuChevronDown } from "react-icons/lu";
import type { AdminMenuGroup, AdminPage } from "@/utils/adminMenu";

const OPEN_GROUPS_KEY = "admin-menu-grupos";

/**
 * Itens do menu lateral por categoria. Cabeçalho que abre e fecha (quando a
 * categoria deixa), guardado neste aparelho; sem nada guardado, vale o
 * "começa aberta". Entrar numa página de categoria fechada abre a categoria.
 */
export default function MenuSections({
  sections,
  pathname,
  ready,
  renderItem,
  needsAttention,
}: {
  sections: { top: AdminPage[]; groups: { group: AdminMenuGroup; pages: AdminPage[] }[] };
  pathname: string;
  /** Permissões e categorias carregadas (antes disso não abre nada sozinho). */
  ready: boolean;
  renderItem: (page: AdminPage) => ReactNode;
  /** A página pede atenção (bolinha no cabeçalho da categoria fechada). */
  needsAttention: (path: string) => boolean;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) || "{}");
      if (saved && typeof saved === "object") setOpenGroups(saved);
    } catch {
      // guardado inválido: começa pelo padrão de cada categoria
    }
    setLoaded(true);
  }, []);

  const isOpen = (g: AdminMenuGroup) => !g.collapsible || (openGroups[g.id] ?? g.startOpen);
  const toggle = (g: AdminMenuGroup) => {
    const next = { ...openGroups, [g.id]: !isOpen(g) };
    setOpenGroups(next);
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  };

  const active = sections.groups.find(({ pages }) => pages.some((p) => pathname === p.path || pathname.startsWith(`${p.path}/`)))?.group;
  const closedActiveId = active && !isOpen(active) ? active.id : null;
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    // Uma vez por página: depois dá para fechar a categoria normalmente
    if (openedFor.current === pathname || !ready || !loaded) return;
    openedFor.current = pathname;
    if (closedActiveId) setOpenGroups((s) => ({ ...s, [closedActiveId]: true }));
  }, [pathname, closedActiveId, ready, loaded]);

  return (
    <>
      {sections.top.map(renderItem)}
      {sections.groups.map(({ group, pages }, index) => {
        const open = isOpen(group);
        const bodyId = `menu-grupo-${group.id}`;
        const attention = !open && pages.some((p) => needsAttention(p.path));
        const label = (
          <>
            <span className="truncate">{group.name}</span>
            {attention && <span role="img" aria-label="Tem aviso" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff9a3c] animate-pulse" />}
            <span aria-hidden className="h-px min-w-3 flex-1 bg-gradient-to-r from-primary-gold/15 to-transparent" />
          </>
        );
        return (
          <div key={group.id} className={index > 0 || sections.top.length > 0 ? "mt-2.5" : ""}>
            {group.collapsible ? (
              <button
                type="button"
                onClick={() => toggle(group)}
                aria-expanded={open}
                aria-controls={bodyId}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary-gold/35 outline-none transition-colors hover:text-primary-gold/70 focus-visible:ring-1 focus-visible:ring-primary-gold/50"
              >
                {label}
                <LuChevronDown size={13} aria-hidden className={`shrink-0 transition-transform duration-300 ${open ? "" : "-rotate-90"}`} />
              </button>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary-gold/35">{label}</div>
            )}
            <div id={bodyId} inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
              <div className="flex min-h-0 flex-col gap-1 overflow-hidden">{pages.map(renderItem)}</div>
            </div>
          </div>
        );
      })}
    </>
  );
}
