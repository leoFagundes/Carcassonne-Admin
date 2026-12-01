"use client";

import React, { useMemo, useState } from "react";
import { LuChevronDown, LuFilter, LuGlobe, LuLibrary, LuMapPin, LuPackageOpen, LuPencil, LuPlus, LuSearch, LuTags, LuTrash2, LuTriangleAlert, LuX } from "react-icons/lu";
import {
  formatLocation,
  hasRule,
  ruleSummary,
  searchGames,
  shelfColors,
  shelfCount,
  typeColor,
  type CatalogGame,
  type CategoryRule,
  type GameLocation,
  type ShelfCategory,
  type ShelfContent,
  type SlotLabel,
} from "@/floorplan/shelves";
import { Btn, PanelHeader, PanelTabs, Section, useRememberedTab, type PanelTab } from "./ui";
import { CategoryForm, type ShelfRef } from "./shelfPanel";
import RuleEditor from "./ruleEditor";
import ColorPicker from "./colorPicker";

type GamesTab = "armarios" | "categorias" | "site";
const GAMES_TABS: readonly GamesTab[] = ["armarios", "categorias", "site"];
/** Categorias da Coleção mostradas antes do "ver todas". */
const TOP_TYPES = 12;

export default function GamesPanel({
  shelves,
  contents,
  catalog,
  located,
  unplaced,
  types,
  customs,
  filter,
  setFilter,
  loadingCatalog,
  onOpen,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  siteSection,
}: {
  shelves: ShelfRef[];
  contents: Map<string, ShelfContent>;
  catalog: CatalogGame[];
  located: Map<string, GameLocation[]>;
  unplaced: CatalogGame[];
  types: { name: string; count: number }[];
  customs: ShelfCategory[];
  filter: SlotLabel | null;
  setFilter: (f: SlotLabel | null) => void;
  loadingCatalog: boolean;
  /** Abre o armário (e, se vier, o espaço e o jogo em destaque). */
  onOpen: (shelfId: string, slotId?: string, gameId?: string) => void;
  onCreateCategory: (name: string, color: string, rule?: CategoryRule) => void;
  onUpdateCategory: (c: ShelfCategory) => void;
  onDeleteCategory: (id: string) => void;
  /** Aba "Site": o que os clientes veem (só com a permissão). */
  siteSection?: React.ReactNode;
}) {
  const [tab, setTab] = useRememberedTab<GamesTab>("jogos", "armarios", GAMES_TABS);
  const [catQ, setCatQ] = useState("");
  const [allTypes, setAllTypes] = useState(false);
  // As mais usadas primeiro; buscando, todas as que batem
  const shownTypes = useMemo(() => {
    const words = catQ.trim().toLowerCase();
    if (words) return types.filter((t) => t.name.toLowerCase().includes(words));
    return allTypes ? types : types.slice(0, TOP_TYPES);
  }, [types, catQ, allTypes]);
  const [q, setQ] = useState("");
  const [showUnplaced, setShowUnplaced] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const results = useMemo(() => (q.trim() ? searchGames(catalog, q, 8) : []), [catalog, q]);
  const avulsos = useMemo(() => {
    if (!q.trim()) return [];
    const words = q.trim().toLowerCase();
    return [...located.entries()].filter(([k]) => k.startsWith("nome:") && k.slice(5).includes(words)).slice(0, 5);
  }, [located, q]);
  const placedCount = catalog.length - unplaced.length;
  const duplicates = useMemo(
    () => catalog.filter((g) => (located.get(g.id)?.length ?? 0) > 1).map((g) => ({ g, where: located.get(g.id)! })),
    [catalog, located],
  );
  const isFilter = (l: SlotLabel) => !!filter && filter.kind === l.kind && (l.kind === "type" ? l.name === (filter as { name: string }).name : l.id === (filter as { id: string }).id);

  const tabs: PanelTab<GamesTab>[] = [
    { id: "armarios", label: "Armários", icon: <LuLibrary size={14} />, badge: duplicates.length, alert: duplicates.length > 0 },
    { id: "categorias", label: "Categorias", icon: <LuTags size={14} /> },
    ...(siteSection ? [{ id: "site" as const, label: "Site", icon: <LuGlobe size={14} /> }] : []),
  ];
  const shown = tab === "site" && !siteSection ? "armarios" : tab;

  return (
    <div className="flex flex-col gap-3">
      <PanelHeader icon={<LuLibrary size={20} />} title="Jogos" subtitle="Onde fica cada jogo: procure, abra um armário e organize as prateleiras." />
      <PanelTabs label="Jogos" value={shown} onChange={setTab} tabs={tabs} />

      {filter && (
        <div className="flex items-center gap-2 rounded-xl border border-white/40 bg-white/[0.06] px-3 py-2 text-xs text-primary-gold/85">
          <LuFilter size={13} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            Acesos no mapa: <strong className="text-primary-gold">{filter ? (filter.kind === "custom" ? customs.find((c) => c.id === filter.id)?.name ?? "Categoria" : filter.name) : ""}</strong>
          </span>
          <button type="button" onClick={() => setFilter(null)} className="flex items-center gap-1 font-semibold text-primary-gold/70 hover:text-primary-gold">
            <LuX size={13} /> Apagar
          </button>
        </div>
      )}

      {shown === "armarios" && (
        <>
      <Section title="Onde está o jogo?" icon={<LuSearch size={15} />} hint="Procure pelo nome e toque no lugar para abrir o armário.">
        <label className="relative flex items-center">
          <LuSearch size={14} className="pointer-events-none absolute left-2.5 text-primary-gold/40" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={loadingCatalog ? "Carregando a Coleção…" : "Nome do jogo (ex.: Catan)"}
            aria-label="Procurar jogo"
            className="w-full rounded-lg border border-primary-gold/20 bg-primary-black/70 py-1.5 pl-8 pr-2 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/60"
          />
        </label>
        {q.trim() && (
          <ul className="flex flex-col gap-1">
            {results.map((g) => {
              const where = located.get(g.id) ?? [];
              return (
                <li key={g.id} className="flex items-start gap-2 rounded-lg border border-primary-gold/10 bg-primary-black/40 px-2 py-1.5 text-xs">
                  {g.image ? (
                    <img src={g.image} alt="" className="h-10 w-7 shrink-0 rounded-[3px] object-cover" loading="lazy" />
                  ) : (
                    <span className="h-10 w-7 shrink-0 rounded-[3px] bg-[#3a2a1e]" />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-semibold text-primary-gold/90">{g.name}</span>
                    {where.length ? (
                      where.map((l) => (
                        <button
                          key={`${l.shelfId}${l.slotId}`}
                          type="button"
                          onClick={() => onOpen(l.shelfId, l.slotId, g.id)}
                          className="flex items-center gap-1 text-left text-[11px] font-semibold text-emerald-300 underline-offset-2 hover:underline"
                        >
                          <LuMapPin size={11} className="shrink-0" /> {formatLocation(l)}
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-amber-200/80">Sem lugar ainda</span>
                    )}
                  </span>
                </li>
              );
            })}
            {avulsos.map(([k, where]) => (
              <li key={k} className="rounded-lg border border-primary-gold/10 bg-primary-black/40 px-2 py-1.5 text-xs">
                <span className="font-semibold text-primary-gold/90">{k.slice(5)}</span> <span className="text-primary-gold/45">(avulso)</span>
                {where.map((l) => (
                  <button key={`${l.shelfId}${l.slotId}`} type="button" onClick={() => onOpen(l.shelfId, l.slotId)} className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:underline">
                    <LuMapPin size={11} /> {formatLocation(l)}
                  </button>
                ))}
              </li>
            ))}
            {!results.length && !avulsos.length && <li className="text-xs text-primary-gold/50">Nenhum jogo com esse nome.</li>}
          </ul>
        )}
        <p className="text-[11px] text-primary-gold/55">
          <strong className="text-primary-gold">{placedCount}</strong> de {catalog.length} jogos da Coleção guardados em {shelves.length}{" "}
          {shelves.length === 1 ? "armário" : "armários"}.
        </p>
      </Section>

      <Section title={`Armários de jogos (${shelves.length})`} icon={<LuLibrary size={15} />} hint="Toque num armário para abrir de frente e organizar.">
        {shelves.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-primary-gold/55">
            Nenhum armário de jogos na planta ainda. Em <strong>Planta</strong>, adicione um (Móveis → Armário de jogos) ou escolha uma
            estante e toque em &quot;Transformar em armário de jogos&quot;.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {shelves.map((s) => {
              const c = contents.get(s.el.id);
              const cols = shelfColors(c, customs);
              return (
                <li key={s.el.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(s.el.id)}
                    className="flex w-full items-center gap-2 rounded-lg border border-primary-gold/10 bg-primary-black/40 px-2 py-1.5 text-left text-xs transition-colors hover:border-primary-gold/40"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-semibold text-primary-gold/90">{s.name}</span>
                      <span className="truncate text-[11px] text-primary-gold/45">{s.room}</span>
                    </span>
                    <span className="flex gap-0.5">
                      {cols.slice(0, 5).map((col) => (
                        <span key={col} className="h-2.5 w-2.5 rounded-full" style={{ background: col }} />
                      ))}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-primary-gold/70">{shelfCount(c)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {duplicates.length > 0 && (
        <Section title="Em mais de um lugar">
          <ul className="flex flex-col gap-1">
            {duplicates.map(({ g, where }) => (
              <li key={g.id} className="flex items-start gap-1.5 text-[11px] text-amber-100/85">
                <LuTriangleAlert size={12} className="mt-0.5 shrink-0 text-amber-300" />
                <span>
                  <strong className="text-amber-200">{g.name}</strong>: {where.map(formatLocation).join(" e ")}. Se for uma cópia só, tire de um
                  dos lugares.
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={`Sem lugar (${unplaced.length})`} icon={<LuPackageOpen size={15} />}>
        <button type="button" onClick={() => setShowUnplaced(!showUnplaced)} className="flex items-center gap-1 self-start text-[11px] font-semibold text-primary-gold/70 hover:text-primary-gold">
          <LuChevronDown size={13} className={`transition-transform ${showUnplaced ? "rotate-180" : ""}`} /> {showUnplaced ? "Esconder a lista" : "Ver os jogos da Coleção que ainda não têm lugar"}
        </button>
        {showUnplaced && (
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {unplaced.map((g) => (
              <li key={g.id} className="flex items-center gap-2 text-xs text-primary-gold/75">
                {g.image ? (
                  <img src={g.image} alt="" className="h-7 w-5 shrink-0 rounded-[2px] object-cover" loading="lazy" />
                ) : (
                  <span className="h-7 w-5 shrink-0 rounded-[2px] bg-[#3a2a1e]" />
                )}
                <span className="truncate">{g.name}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
        </>
      )}

      {shown === "categorias" && (
        <>
      <Section title="Acender no mapa" icon={<LuFilter size={15} />} hint="Toque numa categoria: os armários que têm ela acendem no mapa.">
        {types.length > TOP_TYPES && (
          <label className="relative flex items-center">
            <LuSearch size={13} className="pointer-events-none absolute left-2.5 text-primary-gold/40" />
            <input
              value={catQ}
              onChange={(e) => setCatQ(e.target.value)}
              placeholder="Procurar categoria"
              aria-label="Procurar categoria"
              className="w-full rounded-lg border border-primary-gold/20 bg-primary-black/70 py-1 pl-8 pr-2 text-xs text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/60"
            />
          </label>
        )}
        <div className="flex flex-wrap gap-1">
          {customs.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={isFilter({ kind: "custom", id: c.id })}
              onClick={() => setFilter(isFilter({ kind: "custom", id: c.id }) ? null : { kind: "custom", id: c.id })}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                isFilter({ kind: "custom", id: c.id }) ? "border-white text-white" : "border-primary-gold/20 text-primary-gold/75 hover:text-primary-gold"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
            </button>
          ))}
          {shownTypes.map((t) => (
            <button
              key={t.name}
              type="button"
              aria-pressed={isFilter({ kind: "type", name: t.name })}
              onClick={() => setFilter(isFilter({ kind: "type", name: t.name }) ? null : { kind: "type", name: t.name })}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                isFilter({ kind: "type", name: t.name }) ? "border-white text-white" : "border-primary-gold/15 text-primary-gold/60 hover:text-primary-gold"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: typeColor(t.name) }} /> {t.name}
              <span className="text-[9.5px] opacity-50">{t.count}</span>
            </button>
          ))}
        </div>
        {!catQ.trim() && types.length > TOP_TYPES && (
          <button type="button" onClick={() => setAllTypes(!allTypes)} className="self-start text-[11px] font-semibold text-primary-gold/60 hover:text-primary-gold">
            {allTypes ? "Mostrar só as mais usadas" : `Ver todas as ${types.length} categorias da Coleção`}
          </button>
        )}
      </Section>

      <Section title="Suas categorias" icon={<LuTags size={15} />} hint="Etiquetas criadas por você para prateleiras e gavetas (ex.: “Para crianças”).">

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] leading-snug text-primary-gold/45">Aparecem antes das categorias da Coleção na hora de escolher a etiqueta.</span>
          <ul className="flex flex-col gap-1">
            {customs.map((c) => (
              <li key={c.id} className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/40 px-2 py-1 text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-primary-gold/85">{c.name}</span>
                  {confirmDel === c.id ? (
                    <>
                      <Btn tone="ghost" onClick={() => setConfirmDel(null)}>
                        Não
                      </Btn>
                      <Btn
                        tone="danger"
                        onClick={() => {
                          setConfirmDel(null);
                          onDeleteCategory(c.id);
                        }}
                      >
                        Excluir
                      </Btn>
                    </>
                  ) : (
                    <>
                      <Btn tone="ghost" title="Renomear, trocar a cor ou mudar o filtro" onClick={() => setEditing(editing === c.id ? null : c.id)}>
                        <LuPencil size={13} />
                      </Btn>
                      <Btn tone="ghost" title="Excluir a categoria (os espaços ficam sem etiqueta)" onClick={() => setConfirmDel(c.id)}>
                        <LuTrash2 size={13} />
                      </Btn>
                    </>
                  )}
                </span>
                {editing === c.id && (
                  <span className="flex flex-col gap-1.5">
                    <input
                      defaultValue={c.name}
                      maxLength={40}
                      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.name && onUpdateCategory({ ...c, name: e.target.value.trim() })}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      className="w-full rounded-lg border border-primary-gold/20 bg-primary-black/70 px-2 py-1 text-sm text-primary-gold outline-none focus:border-primary-gold/60"
                      aria-label="Nome da categoria"
                    />
                    <ColorPicker value={c.color} onChange={(col) => col !== c.color && onUpdateCategory({ ...c, color: col })} size={20} />
                    <RuleEditor
                      rule={c.rule}
                      catalog={catalog}
                      types={types}
                      onChange={(rule) => {
                        const { rule: _old, ...rest } = c;
                        void _old;
                        onUpdateCategory(rule ? { ...rest, rule } : rest);
                      }}
                    />
                  </span>
                )}
                {editing !== c.id && hasRule(c.rule) && (
                  <span className="flex items-start gap-1 text-[10.5px] leading-snug text-primary-gold/55">
                    <LuFilter size={11} className="mt-px shrink-0" /> {ruleSummary(c.rule)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {creating ? (
            <CategoryForm
              catalog={catalog}
              types={types}
              onCancel={() => setCreating(false)}
              onCreate={(n, col, rule) => {
                onCreateCategory(n, col, rule);
                setCreating(false);
              }}
            />
          ) : (
            <Btn onClick={() => setCreating(true)} className="self-start">
              <LuPlus size={13} /> Nova categoria
            </Btn>
          )}
        </div>
      </Section>

        </>
      )}

      {shown === "site" && siteSection}
    </div>
  );
}
