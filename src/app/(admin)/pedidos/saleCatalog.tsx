"use client";

/**
 * Pedidos → Cardápio de vendas: completa os itens e combos do cardápio com o
 * que os pedidos precisam (código, preço, setor). Grava só os dados de venda
 * de cada item; o cardápio do cliente não muda. Pode ser feito aos poucos.
 * Duas abas: Itens (com os "Outros", fora do cardápio) e Combos. As duas ficam
 * montadas (o que foi digitado não se perde ao trocar) e "Salvar tudo" vale para as duas.
 * Itens tem o índice das Regras (ao lado, ou faixa de atalhos no celular): uma entrada por categoria.
 *
 * Teclado: "/" busca, Enter salva o item, Esc desfaz o item, Ctrl+S salva tudo
 * ("/" e Ctrl+S dá para trocar: ajuda "?").
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import { LuChevronDown, LuEye, LuEyeOff, LuListOrdered, LuSearch, LuSparkles, LuTextCursorInput } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import {
  bulkActive,
  codeUsage,
  fillFromRange,
  numberRange,
  rangeConflict,
  optionCount,
  comboSaleProblems,
  comboSaleStatus,
  menuSaleProblems,
  menuSaleStatus,
  saleItemName,
  suggestMenuSale,
  type ComboSale,
  type MenuSale,
  type SaleStatus,
} from "@/pedidos/catalog";
import type { PickableOption } from "@/pedidos/comboChoices";
import { resolveSector, sectorLabel, type CodeRange, type PedidosConfig } from "@/pedidos/config";
import { byItemOrder, moveInOrder } from "@/pedidos/itemOrder";
import { INTERNAL_CATEGORY } from "@/pedidos/orders";
import { linkAddonList } from "@/pedidos/addons";
import { saveAddonLists, saveCodeRange, saveComboSale, saveItemOrder, saveItemSale, type CategoryOrder, type SaleCombo, type SaleItem } from "@/services/repositories/SaleCatalogRepository";
import { SettingsAnchor, SettingsLayout, type SettingsNavSection } from "../carcassonne/settings-layout";
import AddonLists from "./addonLists";
import InternalItems, { type ExtrasServices } from "./internalItems";
import NumberCodes from "./numberCodes";
import OptionLabelsPanel from "./optionLabelsPanel";
import SaleComboRow from "./saleComboRow";
import { inputClass } from "./saleInputs";
import SaleItemRow, { STATUS_LOOK } from "./saleItemRow";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type Catalog = { items: SaleItem[]; combos: SaleCombo[]; categories: CategoryOrder[] };

type Filter = SaleStatus | "todos" | "nao-salvo";
type View = "itens" | "combos";
/** Destinos do índice. */
const TOP_ANCHOR = "vendas-itens";
const OTHERS_ANCHOR = "vendas-outros";
const LISTS_ANCHOR = "vendas-opcoes";
const catAnchor = (cat: string) => `cat:${cat}`;
const VIEWS: { id: View; label: string }[] = [
  { id: "itens", label: "Itens" },
  { id: "combos", label: "Combos" },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export default function SaleCatalog({
  catalog,
  setCatalog,
  config,
  canEdit,
  onGoToSectors,
  extrasServices,
  active = true,
  seek = null,
}: {
  catalog: Catalog;
  setCatalog: Dispatch<SetStateAction<Catalog | null>>;
  config: PedidosConfig;
  canEdit: boolean;
  onGoToSectors: () => void;
  /** Itens internos (fora do cardápio). */
  extrasServices: ExtrasServices;
  /** Aba aberta (os atalhos só valem nela). */
  active?: boolean;
  /** Vindo de Setores → "Ver": busca o item (key muda a cada pedido). */
  seek?: { term: string; key: number } | null;
}) {
  const { addAlert } = useAlert();
  const [view, setView] = useState<View>("itens");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Cartão do topo (filtros e ações em massa): começa fechado
  const [topOpen, setTopOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, MenuSale>>({});
  const [comboDrafts, setComboDrafts] = useState<Record<string, ComboSale>>({});
  // Faixas de código reservadas ainda não salvas (categoria → faixa)
  const [rangeDrafts, setRangeDrafts] = useState<Record<string, CodeRange>>({});
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const searchRef = useRef<HTMLInputElement>(null);
  // Busca da aba Combos (separada: a dos itens não esconde combo)
  const [comboQ, setComboQ] = useState("");
  const comboSearchRef = useRef<HTMLInputElement>(null);
  // Setores → "Ver": mostra só esse item, sem filtro nem categoria escondendo
  useEffect(() => {
    if (!seek) return;
    setView("itens");
    setQ(seek.term);
    setCategory("");
    setFilter("todos");
  }, [seek]);

  const dirtyCount = Object.keys(drafts).length + Object.keys(comboDrafts).length + Object.keys(rangeDrafts).length;
  const ranges = useMemo(() => ({ ...config.codeRanges, ...rangeDrafts }), [config.codeRanges, rangeDrafts]);

  // ── Situação de cada item e combo (com o que ainda não foi salvo) ──
  const usage = useMemo(
    () =>
      codeUsage([
        ...catalog.items.flatMap((it) => ((drafts[it.id] ?? it.sale)?.options ?? []).map((o) => ({ code: o.code, ref: saleItemName(it.name, o) }))),
        ...catalog.combos.map((c) => ({ code: (comboDrafts[c.id] ?? c.sale)?.code ?? null, ref: c.name })),
      ]),
    [catalog, drafts, comboDrafts],
  );

  const rows = useMemo(
    () =>
      catalog.items.map((item) => {
        const sale = drafts[item.id] ?? item.sale;
        const problems = sale ? menuSaleProblems(sale, item.type, config, usage) : [];
        return { item, sale, problems, status: menuSaleStatus(sale, problems), dirty: item.id in drafts };
      }),
    [catalog, drafts, config, usage],
  );

  const pickable = useMemo<PickableOption[]>(
    () =>
      rows.flatMap(({ item, sale }) =>
        sale ? sale.options.map((o) => ({ itemId: item.id, optionId: o.id, name: saleItemName(item.name, o), item: item.name.trim(), label: o.label, category: item.type, code: o.code })) : [],
      ),
    [rows],
  );
  const optionExists = (itemId: string, optionId: string) => pickable.some((o) => o.itemId === itemId && o.optionId === optionId);

  const comboRows = catalog.combos.map((combo) => {
    const sale = comboDrafts[combo.id] ?? combo.sale;
    const problems = sale ? comboSaleProblems(sale, usage, optionExists) : [];
    return { combo, sale, problems, status: comboSaleStatus(sale, problems), dirty: combo.id in comboDrafts };
  });

  const comboWords = norm(comboQ).split(/\s+/).filter(Boolean);
  const visibleCombos = comboRows.filter(({ combo, sale }) => {
    const hay = norm(`${combo.name} ${combo.description ?? ""} ${sale?.code ?? ""}`);
    return comboWords.every((w) => hay.includes(w));
  });
  const comboReady = comboRows.filter((r) => r.status === "pronto").length;
  const comboGoal = comboRows.filter((r) => r.status !== "fora").length;

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { todos: rows.length, pronto: 0, faltando: 0, "nao-configurado": 0, fora: 0, "nao-salvo": 0 };
    for (const r of rows) {
      c[r.status]++;
      if (r.dirty) c["nao-salvo"]++;
    }
    return c;
  }, [rows]);
  const goal = rows.length - counts.fora;

  // Categorias na ordem do cardápio; as que não estão na ordem vão para o fim
  const categoryList = useMemo(() => {
    const order = new Map(catalog.categories.map((c) => [c.name, c.order]));
    return [...new Set(catalog.items.map((i) => i.type))].sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b, "pt-BR"));
  }, [catalog]);
  const subOrder = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of catalog.categories) for (const s of c.subtypes) m.set(`${c.name}›${s.name}`, s.order);
    return m;
  }, [catalog]);

  const words = norm(q).split(/\s+/).filter(Boolean);
  const visible = rows.filter(({ item, sale, status, dirty }) => {
    if (category && item.type !== category) return false;
    if (filter === "nao-salvo" ? !dirty : filter !== "todos" && status !== filter) return false;
    if (!words.length) return true;
    const codes = (sale?.options ?? []).map((o) => o.code ?? "").join(" ");
    const hay = norm(`${item.name} ${item.subtype} ${item.type} ${codes}`);
    return words.every((w) => hay.includes(w));
  });
  // Código sugerido: o próximo depois dos códigos já usados na mesma categoria
  const codeStart = useMemo(() => {
    const m = new Map<string, number>();
    for (const { item, sale } of rows) for (const o of sale?.options ?? []) if (o.code !== null) m.set(item.type, Math.max(m.get(item.type) ?? 0, o.code + 1));
    return m;
  }, [rows]);

  // Posição escolhida nas setas primeiro; o resto por subcategoria e nome
  const byListOrder = (cat: string) =>
    byItemOrder<(typeof rows)[number]>(
      config.itemOrder?.[cat],
      (r) => r.item.id,
      (a, b) =>
        (subOrder.get(`${cat}›${a.item.subtype}`) ?? 999) - (subOrder.get(`${cat}›${b.item.subtype}`) ?? 999) ||
        a.item.subtype.localeCompare(b.item.subtype, "pt-BR") ||
        a.item.name.localeCompare(b.item.name, "pt-BR"),
    );
  /** Setas: troca o item com o vizinho (entre os configurados da categoria inteira) e grava a ordem. */
  const moveItem = (cat: string, id: string, dir: -1 | 1) => {
    const next = moveInOrder(catItems(cat).map((r) => r.item.id), id, dir);
    if (!next) return;
    saveItemOrder(cat, next).catch((e) => {
      console.error("Erro ao gravar a ordem:", e);
      addAlert("Não deu para mudar a posição. Confira a internet.");
    });
  };
  const groups = categoryList
    .map((cat) => ({ cat, rows: visible.filter((r) => r.item.type === cat).sort(byListOrder(cat)) }))
    .filter((g) => g.rows.length);

  // Índice: todas as categorias e "Outros"; ponto nas que têm mudança não salva
  const nav: SettingsNavSection[] = [
    {
      id: TOP_ANCHOR,
      title: "Categorias",
      description: "",
      icon: <LuListOrdered size={14} />,
      items: [...categoryList.map((c) => ({ id: catAnchor(c), label: c })), { id: OTHERS_ANCHOR, label: INTERNAL_CATEGORY }, { id: LISTS_ANCHOR, label: "Opções dos extras" }],
    },
  ];
  const navDirty: Record<string, boolean> = {};
  for (const r of rows) if (r.dirty) navDirty[catAnchor(r.item.type)] = true;
  for (const c of Object.keys(rangeDrafts)) navDirty[catAnchor(c)] = true;
  /** Categoria que a busca ou o filtro escondeu: mostra tudo de novo antes de ir até ela. */
  const showForNav = (id: string) => {
    if (id === TOP_ANCHOR || id === OTHERS_ANCHOR || id === LISTS_ANCHOR || groups.some((g) => catAnchor(g.cat) === id)) return;
    setQ("");
    setCategory("");
    setFilter("todos");
  };

  // Numerar a categoria inteira (sem olhar busca/filtro), na ordem da lista
  const catItems = (cat: string) => rows.filter((r) => r.item.type === cat && r.sale).sort(byListOrder(cat));
  const rangeFor = (cat: string, start: number, end: number) =>
    numberRange(
      catItems(cat).map((r) => ({ id: r.item.id, sale: r.sale })),
      start,
      end,
      rows.filter((r) => r.item.type !== cat).map((r) => ({ id: r.item.id, name: r.item.name, sale: r.sale })),
      catalog.combos.map((c) => ({ id: c.id, name: c.name, sale: comboDrafts[c.id] ?? c.sale })),
    );
  const numberCategory = (cat: string, start: number, end: number) => {
    const r = rangeFor(cat, start, end);
    setDrafts((prev) => ({ ...prev, ...r.items }));
    if (Object.keys(r.combos).length) setComboDrafts((prev) => ({ ...prev, ...r.combos }));
    const saved = config.codeRanges[cat];
    if (!saved || saved.start !== start || saved.end !== end) setRangeDrafts((prev) => ({ ...prev, [cat]: { start, end } }));
    const lost = r.cleared.length ? ` Sem código e indisponível: ${r.cleared.join(", ")}.` : "";
    addAlert(`${cat}: faixa ${start} a ${end}.${lost} Confira e use Salvar tudo.`);
  };

  /**
   * Item entrando numa categoria com faixa ("Configurar", preencher pelo
   * cardápio) ou ganhando um tamanho novo: as variações novas pegam o próximo
   * código livre da faixa. Variação que já existia não muda (pode estar sendo editada).
   */
  const withRangeCodes = (itemId: string, cat: string, prev: MenuSale | null, next: MenuSale, pending: Record<string, MenuSale> = {}): MenuSale => {
    const range = ranges[cat];
    if (!range) return next;
    const oldIds = new Set(prev?.options.map((o) => o.id) ?? []);
    if (prev && next.options.every((o) => oldIds.has(o.id))) return next;
    const used = new Set<number>();
    for (const r of rows) if (r.item.id !== itemId) for (const o of (pending[r.item.id] ?? r.sale)?.options ?? []) if (o.code !== null) used.add(o.code);
    for (const c of catalog.combos) {
      const code = (comboDrafts[c.id] ?? c.sale)?.code;
      if (code != null) used.add(code);
    }
    for (const o of next.options) if (oldIds.has(o.id) && o.code !== null) used.add(o.code);
    const fresh = { ...next, options: next.options.filter((o) => !oldIds.has(o.id)) };
    const filled = fillFromRange(fresh, range, used);
    if (filled.missing) addAlert(`A faixa de ${cat} (${range.start} a ${range.end}) está cheia: ${filled.missing === 1 ? "um tamanho ficou" : `${filled.missing} tamanhos ficaram`} sem código.`);
    const byId = new Map(filled.sale.options.map((o) => [o.id, o]));
    return { ...next, options: next.options.map((o) => byId.get(o.id) ?? o) };
  };

  // ── Gravar ──

  const mark = (id: string, on: boolean) =>
    setSaving((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const dropDraft = (id: string) =>
    setDrafts((prev) => {
      const { [id]: _drop, ...rest } = prev;
      void _drop;
      return rest;
    });
  const dropComboDraft = (id: string) =>
    setComboDrafts((prev) => {
      const { [id]: _drop, ...rest } = prev;
      void _drop;
      return rest;
    });

  const saveItem = async (id: string, sale: MenuSale | null, quiet = false) => {
    mark(id, true);
    try {
      await saveItemSale(id, sale);
      setCatalog((prev) => prev && { ...prev, items: prev.items.map((it) => (it.id === id ? { ...it, sale } : it)) });
      dropDraft(id);
      return true;
    } catch (error) {
      console.error("Erro ao salvar os dados de venda:", error);
      if (!quiet) addAlert("Não foi possível salvar. Confira a internet e a permissão Editar o cardápio de vendas.");
      return false;
    } finally {
      mark(id, false);
    }
  };

  const saveCombo = async (id: string, sale: ComboSale | null) => {
    mark(id, true);
    try {
      await saveComboSale(id, sale);
      setCatalog((prev) => prev && { ...prev, combos: prev.combos.map((c) => (c.id === id ? { ...c, sale } : c)) });
      dropComboDraft(id);
      return true;
    } catch (error) {
      console.error("Erro ao salvar o combo:", error);
      addAlert("Não foi possível salvar o combo.");
      return false;
    } finally {
      mark(id, false);
    }
  };

  const saveAll = async () => {
    const itemIds = Object.keys(drafts);
    const comboIds = Object.keys(comboDrafts);
    const total = itemIds.length + comboIds.length + Object.keys(rangeDrafts).length;
    if (!total || bulk) return;
    let done = 0;
    let failed = 0;
    setBulk({ done, total });
    for (const id of itemIds) {
      if (!(await saveItem(id, drafts[id], true))) failed++;
      setBulk({ done: ++done, total });
    }
    for (const id of comboIds) {
      if (!(await saveCombo(id, comboDrafts[id]))) failed++;
      setBulk({ done: ++done, total });
    }
    for (const [cat, range] of Object.entries(rangeDrafts)) {
      try {
        await saveCodeRange(cat, range);
        setRangeDrafts((prev) => {
          const { [cat]: _drop, ...rest } = prev;
          void _drop;
          return rest;
        });
      } catch (error) {
        console.error("Erro ao salvar a faixa de códigos:", error);
        failed++;
      }
      setBulk({ done: ++done, total });
    }
    setBulk(null);
    addAlert(failed ? `${total - failed} salvos; ${failed} não foram (tente de novo).` : `${total} ${total === 1 ? "item salvo" : "itens salvos"}.`);
  };

  const suggestAll = () => {
    const targets = visible.filter((r) => !r.sale);
    if (!targets.length) return;
    // Um de cada vez: cada item novo já conta os códigos dados aos anteriores
    const added: Record<string, MenuSale> = {};
    for (const { item } of targets) {
      added[item.id] = withRangeCodes(item.id, item.type, null, suggestMenuSale(item), added);
    }
    setDrafts((prev) => ({ ...prev, ...added }));
    setFilter("nao-salvo");
    addAlert(`${targets.length} ${targets.length === 1 ? "item preenchido" : "itens preenchidos"} com os preços do cardápio. Falta o código; confira e salve.`);
  };

  // Pôr/tirar dos pedidos tudo o que a lista mostra (filtro, busca e categoria): vira mudança a salvar
  const offShown = visible.filter((r) => r.sale && !r.sale.active);
  const onShown = visible.filter((r) => r.sale?.active);
  const [confirmOff, setConfirmOff] = useState(false);
  // Nomes das opções em massa (com as mudanças não salvas)
  const [showLabels, setShowLabels] = useState(false);
  // Acompanhamentos do cardápio, para sugerir nas listas dos extras (molhos já escritos em algum item)
  const sideNames = useMemo(() => [...new Set(catalog.items.flatMap((it) => it.sideDish.map((s) => s.trim())))].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR")), [catalog]);
  const labelItems = useMemo(() => catalog.items.map((it) => ({ id: it.id, sale: drafts[it.id] ?? it.sale })), [catalog, drafts]);
  useEffect(() => setConfirmOff(false), [filter, q, category]);
  const setShownActive = (on: boolean) => {
    const changed = bulkActive((on ? offShown : onShown).map((r) => ({ id: r.item.id, sale: r.sale })), on);
    const n = Object.keys(changed).length;
    if (!n) return;
    setDrafts((prev) => ({ ...prev, ...changed }));
    setConfirmOff(false);
    setFilter("nao-salvo");
    const noCode = on ? Object.values(changed).filter((s) => s.options.some((o) => o.code === null)).length : 0;
    const what = n === 1 ? "1 item" : `${n} itens`;
    addAlert(
      on
        ? `${what} para aparecer ao lançar${noCode ? ` (${noCode} ainda sem código: só aparece com código)` : ""}. Falta salvar.`
        : `${what} fora dos pedidos. Falta salvar.`,
    );
  };

  // Ctrl+S salva tudo; "/" vai para a busca; aviso ao sair com coisa não salva
  useShortcut("vendas.salvar", () => void saveAll(), active);
  useShortcut("vendas.busca", () => (view === "combos" ? comboSearchRef : searchRef).current?.focus(), active);
  const saveKey = useShortcutLabel("vendas.salvar");
  const searchKey = useShortcutLabel("vendas.busca");
  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  const unconfiguredShown = visible.filter((r) => !r.sale).length;
  const pct = goal ? Math.round((counts.pronto / goal) * 100) : 0;
  const FILTERS: Filter[] = ["todos", "pronto", "faltando", "nao-configurado", "fora", ...(counts["nao-salvo"] ? (["nao-salvo"] as Filter[]) : [])];
  const filterLabel = (f: Filter) => (f === "todos" ? "Todos" : f === "nao-salvo" ? "Não salvos" : STATUS_LOOK[f].label);

  const viewTotal: Record<View, number> = { itens: rows.length, combos: comboRows.length };
  const viewDirty: Record<View, number> = { itens: Object.keys(drafts).length + Object.keys(rangeDrafts).length, combos: Object.keys(comboDrafts).length };
  /** Setas, Home e End trocam de aba. */
  const tabKeys = (e: KeyboardEvent, i: number) => {
    const last = VIEWS.length - 1;
    const next = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next === null) return;
    e.preventDefault();
    setView(VIEWS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="Cardápio de vendas" className="flex rounded-xl border border-primary-gold/20 bg-secondary-black/50 p-0.5">
          {VIEWS.map((v, i) => {
            const on = view === v.id;
            return (
              <button
                key={v.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`vendas-tab-${v.id}`}
                aria-selected={on}
                aria-controls={`vendas-panel-${v.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setView(v.id)}
                onKeyDown={(e) => tabKeys(e, i)}
                className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-sm font-semibold transition-colors ${on ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"}`}
              >
                {v.label} <span className="text-xs font-normal opacity-70 tabular-nums">{viewTotal[v.id]}</span>
                {viewDirty[v.id] > 0 && (
                  <span title="Com mudanças não salvas" className={`h-2 w-2 rounded-full ${on ? "bg-sky-700" : "bg-sky-300"}`}>
                    <span className="sr-only">com mudanças não salvas</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {canEdit && dirtyCount > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDrafts({});
                setComboDrafts({});
                setRangeDrafts({});
              }}
              disabled={!!bulk}
              className="min-h-10 cursor-pointer rounded-lg px-2.5 text-xs text-primary-gold/70 hover:text-primary-gold disabled:opacity-40"
            >
              Descartar mudanças
            </button>
            <button
              type="button"
              onClick={() => void saveAll()}
              disabled={!!bulk}
              title="Salva as mudanças dos itens e dos combos"
              className="min-h-10 cursor-pointer rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-60"
            >
              {bulk ? `Salvando ${bulk.done} de ${bulk.total}…` : `Salvar tudo (${dirtyCount})`} <span className="font-normal opacity-60">{saveKey}</span>
            </button>
          </div>
        )}
      </div>

      <div id="vendas-panel-itens" role="tabpanel" aria-labelledby="vendas-tab-itens" hidden={view !== "itens"}>
        <SettingsLayout label="Categorias do cardápio de vendas" sections={nav} dirty={navDirty} onNavigate={showForNav} jumpItems>
          <div className="flex flex-col gap-4">
            <section data-settings-anchor={TOP_ANCHOR} className="flex scroll-mt-28 flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
              {/* Começa fechado: só o título, o progresso e o que está valendo (filtro, não salvos); abre para filtros e ações */}
              <h2>
                <button type="button" onClick={() => setTopOpen((v) => !v)} aria-expanded={topOpen} aria-controls="vendas-topo" className="flex w-full cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-primary-gold/60">
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-base font-semibold text-primary-gold">Itens</span>
                      {!topOpen && (
                        <span className="text-xs font-normal text-primary-gold/60">
                          <strong className="text-primary-gold">{counts.pronto}</strong> de {goal} prontos · {pct}%
                        </span>
                      )}
                      {!topOpen && filter !== "todos" && <span className="rounded-full border border-primary-gold/40 px-2 py-px text-[11px] font-normal text-primary-gold/85">Mostrando: {filterLabel(filter)}</span>}
                    </span>
                    {!topOpen && (
                      <span className="block h-1 overflow-hidden rounded-full bg-primary-gold/10">
                        <span className="block h-full rounded-full bg-emerald-400/80 transition-all" style={{ width: `${pct}%` }} />
                      </span>
                    )}
                  </span>
                  <LuChevronDown size={18} aria-hidden className={`shrink-0 text-primary-gold/60 transition-transform ${topOpen ? "rotate-180" : ""}`} />
                </button>
              </h2>
              {topOpen && (
              <div id="vendas-topo" className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <p className="text-sm leading-relaxed text-primary-gold/70">
                  Código, preço e setor de cada item para lançar os pedidos. Nada aqui muda o cardápio que o cliente vê, e item sem dados de venda continua no cardápio normalmente.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between text-xs text-primary-gold/60">
                  <span>
                    <strong className="text-primary-gold">{counts.pronto}</strong> de {goal} itens prontos para lançar
                  </span>
                  <span>{goal ? Math.round((counts.pronto / goal) * 100) : 0}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-primary-gold/10">
                  <div className="h-full rounded-full bg-emerald-400/80 transition-all" style={{ width: `${goal ? (counts.pronto / goal) * 100 : 0}%` }} />
                </div>
              </div>
              <div role="radiogroup" aria-label="Mostrar" className="flex flex-wrap gap-1.5">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={filter === f}
                    onClick={() => setFilter(f)}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                      filter === f ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/50"
                    }`}
                  >
                    {filterLabel(f)} <span className="opacity-60">{counts[f]}</span>
                  </button>
                ))}
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-3">
                  <button
                    type="button"
                    onClick={suggestAll}
                    disabled={!unconfiguredShown}
                    className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/80 transition-colors hover:bg-primary-gold/10 disabled:cursor-default disabled:opacity-40"
                    title="Cria variações e preços a partir do texto do cardápio (sem salvar)"
                  >
                    <LuSparkles size={13} /> Preencher pelo cardápio ({unconfiguredShown} {unconfiguredShown === 1 ? "não configurado" : "não configurados"} na lista)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShownActive(true)}
                    disabled={!offShown.length}
                    className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200/90 transition-colors hover:bg-emerald-400/10 disabled:cursor-default disabled:opacity-40"
                    title="Marca “Aparece na hora de lançar” em todos os itens fora dos pedidos que a lista mostra (sem salvar)"
                  >
                    <LuEye size={13} /> Pôr nos pedidos ({offShown.length} da lista)
                  </button>
                  <button
                    type="button"
                    onClick={() => (confirmOff ? setShownActive(false) : setConfirmOff(true))}
                    onBlur={() => setConfirmOff(false)}
                    disabled={!onShown.length}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:cursor-default disabled:opacity-40 ${
                      confirmOff ? "border-red-400/60 bg-red-400/10 text-red-200" : "border-primary-gold/20 text-primary-gold/60 hover:bg-primary-gold/10"
                    }`}
                    title="Desmarca “Aparece na hora de lançar” em todos os itens da lista (sem salvar)"
                  >
                    <LuEyeOff size={13} /> {confirmOff ? `Confirmar: tirar ${onShown.length} dos pedidos` : `Tirar dos pedidos (${onShown.length} da lista)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLabels((v) => !v)}
                    aria-expanded={showLabels}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                      showLabels ? "border-primary-gold/60 bg-primary-gold/10 text-primary-gold" : "border-primary-gold/20 text-primary-gold/60 hover:bg-primary-gold/10"
                    }`}
                    title="Troca o nome de uma opção (ex.: “Broto (4 pedaços)” → “Broto”) em todos os itens"
                  >
                    <LuTextCursorInput size={13} /> Nomes das opções
                  </button>
                </div>
              )}
              </div>
              )}
            </section>

            {canEdit && showLabels && (
              <OptionLabelsPanel
                items={labelItems}
                onClose={() => setShowLabels(false)}
                onApply={(changed, renamed) => {
                  const n = Object.keys(changed).length;
                  setDrafts((prev) => ({ ...prev, ...changed }));
                  setShowLabels(false);
                  if (n) setFilter("nao-salvo");
                  addAlert(n ? `${renamed} ${renamed === 1 ? "nome trocado" : "nomes trocados"} em ${n} ${n === 1 ? "item" : "itens"}. Falta salvar.` : "Nenhum item mudou.");
                }}
              />
            )}

            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[12rem] flex-1">
                <LuSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-primary-gold/60" />
                <input
                  ref={searchRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
                  placeholder={`Buscar por nome ou código ( ${searchKey} )`}
                  className={`${inputClass} w-full py-2 pl-9`}
                />
              </div>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} py-2`} aria-label="Categoria">
                <option value="">Todas as categorias</option>
                {categoryList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {groups.length === 0 && <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/65">Nenhum item com esse filtro.</p>}

            {groups.map(({ cat, rows: list }) => {
              const catSector = resolveSector(config.sectors, config.categorySectors[cat]);
              return (
                <section key={cat} data-settings-anchor={catAnchor(cat)} className="flex scroll-mt-28 flex-col gap-2 @4xl/settings:scroll-mt-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-primary-gold/85">{cat}</h3>
                      {canEdit &&
                        (() => {
                          const items = catItems(cat);
                          const codes = items.flatMap((r) => r.sale?.options ?? []).flatMap((o) => (o.code === null ? [] : [o.code]));
                          const firstCode = codes.length ? Math.min(...codes) : undefined;
                          return (
                            <NumberCodes
                              key={cat}
                              category={cat}
                              total={optionCount(items)}
                              itemCount={items.length}
                              unconfigured={rows.filter((x) => x.item.type === cat && !x.sale).length}
                              suggest={firstCode ?? codeStart.get(cat) ?? 1}
                              range={ranges[cat] ?? null}
                              conflict={(start, end) => rangeConflict(ranges, cat, start, end)}
                              preview={(start, end) => rangeFor(cat, start, end).cleared}
                              onApply={(start, end) => numberCategory(cat, start, end)}
                            />
                          );
                        })()}
                    </span>
                    <button type="button" onClick={onGoToSectors} className="cursor-pointer text-[11px] text-primary-gold/60 hover:text-primary-gold hover:underline">
                      {catSector ? `Setor da categoria: ${sectorLabel(catSector)}` : "Categoria sem setor (definir em Setores)"}
                    </button>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {list.map((r) => (
                      <SaleItemRow
                        key={r.item.id}
                        item={r.item}
                        sale={r.sale}
                        dirty={r.dirty}
                        saving={saving.has(r.item.id)}
                        problems={r.problems}
                        status={r.status}
                        categorySector={catSector}
                        sectors={config.sectors}
                        usage={usage}
                        addonLists={config.addonLists}
                        suggestFrom={ranges[cat]?.start ?? codeStart.get(cat)}
                        canEdit={canEdit}
                        onChange={(sale) => {
                          const next = withRangeCodes(r.item.id, cat, r.sale, sale);
                          setDrafts((prev) => ({ ...prev, [r.item.id]: next }));
                        }}
                        onSave={() => r.sale && void saveItem(r.item.id, r.sale)}
                        onDiscard={() => dropDraft(r.item.id)}
                        onRemove={() => void saveItem(r.item.id, null)}
                        move={
                          canEdit && r.sale
                            ? (() => {
                                const ids = catItems(cat).map((x) => x.item.id);
                                const i = ids.indexOf(r.item.id);
                                return { up: i > 0 ? () => moveItem(cat, r.item.id, -1) : null, down: i >= 0 && i < ids.length - 1 ? () => moveItem(cat, r.item.id, 1) : null };
                              })()
                            : undefined
                        }
                      />
                    ))}
                  </ul>
                </section>
              );
            })}

            <SettingsAnchor id={OTHERS_ANCHOR}>
              <InternalItems services={extrasServices} config={config} usage={usage} canEdit={canEdit} />
            </SettingsAnchor>
            <SettingsAnchor id={LISTS_ANCHOR}>
              <AddonLists
                lists={config.addonLists ?? []}
                items={labelItems}
                suggestions={sideNames}
                canEdit={canEdit}
                onSave={saveAddonLists}
                onLink={(label, list, on) => {
                  const changed = linkAddonList(labelItems, label, list.id, on);
                  const n = Object.keys(changed).length;
                  if (!n) return;
                  setDrafts((prev) => ({ ...prev, ...changed }));
                  addAlert(`${label}: ${on ? "ligado a" : "desligado de"} ${list.name} em ${n === 1 ? "1 item" : `${n} itens`}. Falta salvar (Salvar tudo).`);
                }}
              />
            </SettingsAnchor>
          </div>
        </SettingsLayout>
      </div>

      <section id="vendas-panel-combos" role="tabpanel" aria-labelledby="vendas-tab-combos" hidden={view !== "combos"} className="mx-auto flex w-full max-w-3xl flex-col gap-3">
        <div className="flex flex-col gap-0.5 px-1">
          <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-base font-semibold text-primary-gold">Combos</span>
            {comboGoal > 0 && (
              <span className="text-xs font-normal text-primary-gold/60">
                <strong className="text-primary-gold">{comboReady}</strong> de {comboGoal} prontos
              </span>
            )}
          </h2>
          <p className="text-xs leading-relaxed text-primary-gold/60">
            Cada parte do combo é &ldquo;um destes itens&rdquo; (na hora do pedido, escolhe-se qual) ou o Passaporte, que é a entrada da comanda. Cada item sai na impressora do setor dele.
          </p>
        </div>
        {comboRows.length > 0 && (
          <div className="relative">
            <LuSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-primary-gold/60" />
            <input
              ref={comboSearchRef}
              value={comboQ}
              onChange={(e) => setComboQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setComboQ(""), e.currentTarget.blur())}
              placeholder={`Buscar combo por nome ou código ( ${searchKey} )`}
              aria-label="Buscar combo"
              className={`${inputClass} w-full py-2 pl-9`}
            />
          </div>
        )}
        {visibleCombos.length === 0 && (
          <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/65">
            {comboRows.length ? "Nenhum combo com essa busca." : "Nenhum combo no Cardápio. Os combos criados lá aparecem aqui para configurar."}
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {visibleCombos.map((r) => (
            <SaleComboRow
              key={r.combo.id}
              combo={r.combo}
              sale={r.sale}
              dirty={r.dirty}
              saving={saving.has(r.combo.id)}
              problems={r.problems}
              status={r.status}
              usage={usage}
              options={pickable}
              canEdit={canEdit}
              onChange={(sale) => setComboDrafts((prev) => ({ ...prev, [r.combo.id]: sale }))}
              onSave={() => r.sale && void saveCombo(r.combo.id, r.sale)}
              onDiscard={() => dropComboDraft(r.combo.id)}
              onRemove={() => void saveCombo(r.combo.id, null)}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
