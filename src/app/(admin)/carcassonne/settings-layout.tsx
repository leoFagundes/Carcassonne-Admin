"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SettingsDirtyContext } from "./settings-ui";
import { pickActive } from "@/utils/scrollSpy";

/**
 * Molde das páginas de configuração (Geral, Reservas, Aluguel, Pedidos):
 * blocos por assunto lidos de cima para baixo, com um índice ao lado quando
 * há espaço e uma faixa de atalhos quando não há (celular, janela de
 * Reservas). O espaço é medido pela largura da área, não da tela, então o
 * mesmo molde serve na página inteira e dentro de uma janela.
 *
 * Cada item do índice leva a um elemento marcado com `data-settings-anchor`
 * (use <SettingsAnchor> ou o atributo direto). O ponto amarelo de "não salvo"
 * vem de `dirty` (páginas com um Salvar só) ou dos painéis com `id` que
 * avisam pelo SettingsDirtyContext (páginas com um Salvar por quadro).
 */

export type SettingsNavItem = { id: string; label: string };
export type SettingsNavSection = {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  items: SettingsNavItem[];
};

/** Marca um trecho como destino do índice. */
export function SettingsAnchor({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  return (
    <div data-settings-anchor={id} className={`scroll-mt-28 @4xl/settings:scroll-mt-4 ${className}`}>
      {children}
    </div>
  );
}

/** Um bloco da página: cabeçalho com ícone, título e uma frase, e os quadros embaixo. */
export function SettingsBlock({ section, children }: { section: SettingsNavSection; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`${section.id}-titulo`}
      data-settings-anchor={section.id}
      className="flex scroll-mt-28 flex-col gap-4 @4xl/settings:scroll-mt-4"
    >
      <header className="flex items-start gap-3 border-b border-primary-gold/10 px-1 pb-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-gold/20 bg-primary-gold/[0.06] text-primary-gold/80">
          {section.icon}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={`${section.id}-titulo`} className="text-sm font-semibold uppercase tracking-widest text-primary-gold/85">
            {section.title}
          </h2>
          <p className="text-xs leading-relaxed text-primary-gold/45">{section.description}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

/** Alteração não salva: ponto amarelo. */
function DirtyDot({ label }: { label: string }) {
  return <span role="img" className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow-400" title={label} aria-label={label} />;
}

export function SettingsLayout({
  label,
  sections,
  dirty: dirtyProp,
  onNavigate,
  stickyTop = "top-2",
  top,
  jumpItems = false,
  children,
  className = "",
}: {
  /** Nome da página para leitor de tela (ex.: "Partes das configurações de reserva"). */
  label: string;
  sections: SettingsNavSection[];
  /** Itens com alteração não salva (páginas com um Salvar só). */
  dirty?: Record<string, boolean>;
  /** Antes de rolar até um item (ex.: abrir uma regra recolhida). */
  onNavigate?: (id: string) => void;
  /** Onde a faixa de atalhos para ao rolar (ex.: abaixo do cabeçalho de uma janela). */
  stickyTop?: string;
  /** Acima dos blocos, na coluna do conteúdo (avisos, "também disponível em"). */
  top?: ReactNode;
  /** Faixa de atalhos com os itens (ex.: as categorias do cardápio) em vez dos blocos. */
  jumpItems?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const strip = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [reported, setReported] = useState<Record<string, boolean>>({});
  const allItems = useMemo(
    () => sections.flatMap((section) => section.items.map((item) => ({ ...item, section: section.id }))),
    [sections],
  );
  const [active, setActive] = useState<string>(allItems[0]?.id ?? "");

  const report = useCallback(
    (id: string, value: boolean) => setReported((prev) => (!!prev[id] === value ? prev : { ...prev, [id]: value })),
    [],
  );
  const isDirty = (id: string) => !!dirtyProp?.[id] || !!reported[id];

  const find = (id: string) => root.current?.querySelector<HTMLElement>(`[data-settings-anchor="${CSS.escape(id)}"]`);
  // Item clicado no índice: fica em destaque mesmo que a página não role até ele, até a pessoa rolar
  const pinned = useRef<string | null>(null);
  const goTo = (id: string) => {
    onNavigate?.(id);
    pinned.current = id;
    setActive(id);
    // Espera o item abrir (regra recolhida) antes de rolar
    requestAnimationFrame(() => find(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  // Item em destaque no índice: o que está na linha de leitura (no fim da página, a linha desce: utils/scrollSpy)
  const itemKey = allItems.map((item) => item.id).join("|");
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ids = itemKey.split("|");
    // Quem rola: a primeira caixa com rolagem acima do índice, ou a página
    const scroller = (): HTMLElement | null => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const y = getComputedStyle(p).overflowY;
        if ((y === "auto" || y === "scroll" || y === "overlay") && p.scrollHeight > p.clientHeight) return p;
      }
      return null;
    };
    let frame = 0;
    const update = () => {
      frame = 0;
      if (pinned.current) return;
      const box = scroller();
      const viewTop = box ? box.getBoundingClientRect().top : 0;
      const height = box ? box.clientHeight : window.innerHeight;
      const maxScroll = box ? box.scrollHeight - box.clientHeight : document.documentElement.scrollHeight - window.innerHeight;
      const remaining = maxScroll - (box ? box.scrollTop : window.scrollY);
      const items = ids.flatMap((id) => {
        const target = el.querySelector(`[data-settings-anchor="${CSS.escape(id)}"]`);
        return target ? [{ id, top: target.getBoundingClientRect().top - viewTop }] : [];
      });
      const next = pickActive(items, height, remaining, maxScroll);
      if (next) setActive(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // Rolagem feita pela pessoa solta o item clicado no índice
    const release = () => {
      pinned.current = null;
    };
    const releaseKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) release();
    };
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("pointerdown", release, { capture: true });
    window.addEventListener("keydown", releaseKey);
    // Regra que abre ou fecha muda as posições sem rolar
    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      window.removeEventListener("pointerdown", release, { capture: true });
      window.removeEventListener("keydown", releaseKey);
      resize.disconnect();
    };
  }, [itemKey]);

  // Faixa com muitos itens: o que está em destaque fica à vista (rola só a faixa, não a página)
  useEffect(() => {
    const box = strip.current;
    const on = jumpItems ? box?.querySelector<HTMLElement>('[aria-current="location"]') : null;
    if (box && on) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [active, jumpItems]);

  const unsaved = allItems.filter((item) => isDirty(item.id));
  const activeSection = allItems.find((item) => item.id === active)?.section;
  const jumps: { id: string; title: string; icon?: ReactNode; on: boolean; dirty: string | null }[] = jumpItems
    ? allItems.map((item) => ({ id: item.id, title: item.label, on: active === item.id, dirty: isDirty(item.id) ? "Alterações não salvas" : null }))
    : sections.map((section) => ({
        id: section.id,
        title: section.title,
        icon: section.icon,
        on: activeSection === section.id,
        dirty: section.items.some((item) => isDirty(item.id)) ? "Alterações não salvas neste bloco" : null,
      }));

  return (
    <SettingsDirtyContext.Provider value={report}>
      <div ref={root} className={`@container/settings w-full ${className}`}>
        <div className="mx-auto flex w-full max-w-6xl items-start gap-6">
          {/* Índice: fica parado enquanto a página rola (só com espaço ao lado) */}
          <nav
            aria-label={label}
            className={`settings-index sticky ${stickyTop} hidden max-h-[calc(100dvh-2rem)] w-56 shrink-0 flex-col gap-4 overflow-y-auto rounded-xl border border-primary-gold/10 bg-secondary-black/40 p-2 backdrop-blur-md @4xl/settings:flex`}
          >
            {sections.map((section) => (
              <div key={section.id} className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => goTo(section.id)}
                  className={`flex cursor-pointer items-center gap-2 px-2 py-1 text-left text-[11px] font-semibold uppercase tracking-widest transition-colors ${
                    activeSection === section.id ? "text-primary-gold" : "text-primary-gold/50 hover:text-primary-gold/85"
                  }`}
                >
                  {section.icon}
                  {section.title}
                </button>
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goTo(item.id)}
                    aria-current={active === item.id ? "location" : undefined}
                    className={`ml-3 flex cursor-pointer items-center justify-between gap-2 rounded-r-md border-l-2 py-1 pl-3 pr-2 text-left text-xs transition-colors ${
                      active === item.id
                        ? "border-primary-gold bg-primary-gold/[0.08] text-primary-gold"
                        : "border-primary-gold/10 text-primary-gold/60 hover:border-primary-gold/40 hover:text-primary-gold/90"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {isDirty(item.id) && <DirtyDot label="Alterações não salvas" />}
                  </button>
                ))}
              </div>
            ))}
            {unsaved.length > 0 && (
              <div className="flex flex-col gap-1 rounded-lg border border-yellow-400/25 bg-yellow-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-yellow-200/90">
                <span className="font-semibold">
                  {unsaved.length === 1 ? "1 parte sem salvar" : `${unsaved.length} partes sem salvar`}
                </span>
                <button
                  type="button"
                  onClick={() => goTo(unsaved[0].id)}
                  className="self-start cursor-pointer text-left underline underline-offset-2 hover:text-yellow-100"
                >
                  Ir para {unsaved[0].label}
                </button>
              </div>
            )}
          </nav>

          <div className="flex min-w-0 max-w-3xl flex-1 flex-col gap-10">
            {/* Atalhos (sem espaço ao lado): pílula flutuante, no mesmo estilo das abas */}
            <div className={`sticky ${stickyTop} z-20 -mb-6 flex justify-center @4xl/settings:hidden`}>
              <nav
                ref={strip}
                aria-label={label}
                className="settings-jump relative flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-primary-gold/20 bg-secondary-black/80 p-1 shadow-lg shadow-black/30 backdrop-blur-md [scrollbar-width:none]"
              >
                {jumps.map((jump) => (
                  <button
                    key={jump.id}
                    type="button"
                    onClick={() => goTo(jump.id)}
                    aria-current={jump.on ? "location" : undefined}
                    className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      jump.on
                        ? "border-primary-gold/50 bg-primary-gold/15 text-primary-gold"
                        : "border-transparent text-primary-gold/65 hover:text-primary-gold"
                    }`}
                  >
                    {jump.icon}
                    {jump.title}
                    {jump.dirty && <DirtyDot label={jump.dirty} />}
                  </button>
                ))}
              </nav>
            </div>

            {top}
            {children}
          </div>
        </div>
      </div>
    </SettingsDirtyContext.Provider>
  );
}
