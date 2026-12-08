"use client";

/**
 * Pedidos → Cardápio de vendas: completa os itens e combos do cardápio com o
 * que os pedidos precisam (código, preço, setor). Grava só os dados de venda
 * de cada item; o cardápio do cliente não muda. Pode ser feito aos poucos.
 *
 * Teclado: "/" busca, Enter salva o item, Esc desfaz o item, Ctrl+S salva tudo
 * ("/" e Ctrl+S dá para trocar: ajuda "?").
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { LuSearch, LuSparkles } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import {
  codeUsage,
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
import { resolveSector, sectorLabel, type PedidosConfig } from "@/pedidos/config";
import { saveComboSale, saveItemSale, type CategoryOrder, type SaleCombo, type SaleItem } from "@/services/repositories/SaleCatalogRepository";
import InternalItems, { type ExtrasServices } from "./internalItems";
import SaleComboRow, { type PickableOption } from "./saleComboRow";
import { inputClass } from "./saleInputs";
import SaleItemRow, { STATUS_LOOK } from "./saleItemRow";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type Catalog = { items: SaleItem[]; combos: SaleCombo[]; categories: CategoryOrder[] };

type Filter = SaleStatus | "todos" | "nao-salvo";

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
}) {
  const { addAlert } = useAlert();
  const [drafts, setDrafts] = useState<Record<string, MenuSale>>({});
  const [comboDrafts, setComboDrafts] = useState<Record<string, ComboSale>>({});
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const searchRef = useRef<HTMLInputElement>(null);

  const dirtyCount = Object.keys(drafts).length + Object.keys(comboDrafts).length;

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
        sale ? sale.options.map((o) => ({ itemId: item.id, optionId: o.id, name: saleItemName(item.name, o), category: item.type, code: o.code })) : [],
      ),
    [rows],
  );
  const optionExists = (itemId: string, optionId: string) => pickable.some((o) => o.itemId === itemId && o.optionId === optionId);

  const comboRows = catalog.combos.map((combo) => {
    const sale = comboDrafts[combo.id] ?? combo.sale;
    const problems = sale ? comboSaleProblems(sale, usage, optionExists) : [];
    return { combo, sale, problems, status: comboSaleStatus(sale, problems), dirty: combo.id in comboDrafts };
  });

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

  const groups = categoryList
    .map((cat) => ({
      cat,
      rows: visible
        .filter((r) => r.item.type === cat)
        .sort(
          (a, b) =>
            (subOrder.get(`${cat}›${a.item.subtype}`) ?? 999) - (subOrder.get(`${cat}›${b.item.subtype}`) ?? 999) ||
            a.item.subtype.localeCompare(b.item.subtype, "pt-BR") ||
            a.item.name.localeCompare(b.item.name, "pt-BR"),
        ),
    }))
    .filter((g) => g.rows.length);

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
    const total = itemIds.length + comboIds.length;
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
    setBulk(null);
    addAlert(failed ? `${total - failed} salvos; ${failed} não foram (tente de novo).` : `${total} ${total === 1 ? "item salvo" : "itens salvos"}.`);
  };

  const suggestAll = () => {
    const targets = visible.filter((r) => !r.sale);
    if (!targets.length) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const { item } of targets) next[item.id] = suggestMenuSale(item);
      return next;
    });
    setFilter("nao-salvo");
    addAlert(`${targets.length} ${targets.length === 1 ? "item preenchido" : "itens preenchidos"} com os preços do cardápio. Falta o código; confira e salve.`);
  };

  // Ctrl+S salva tudo; "/" vai para a busca; aviso ao sair com coisa não salva
  useShortcut("vendas.salvar", () => void saveAll(), active);
  useShortcut("vendas.busca", () => searchRef.current?.focus(), active);
  const saveKey = useShortcutLabel("vendas.salvar");
  const searchKey = useShortcutLabel("vendas.busca");
  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  const unconfiguredShown = visible.filter((r) => !r.sale).length;
  const FILTERS: Filter[] = ["todos", "pronto", "faltando", "nao-configurado", "fora", ...(counts["nao-salvo"] ? (["nao-salvo"] as Filter[]) : [])];
  const filterLabel = (f: Filter) => (f === "todos" ? "Todos" : f === "nao-salvo" ? "Não salvos" : STATUS_LOOK[f].label);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-primary-gold">Cardápio de vendas</h2>
          <p className="text-sm leading-relaxed text-primary-gold/55">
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
            {dirtyCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void saveAll()}
                  disabled={!!bulk}
                  className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-60"
                >
                  {bulk ? `Salvando ${bulk.done} de ${bulk.total}…` : `Salvar tudo (${dirtyCount})`} <span className="font-normal opacity-60">{saveKey}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrafts({});
                    setComboDrafts({});
                  }}
                  disabled={!!bulk}
                  className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/55 hover:text-primary-gold disabled:opacity-40"
                >
                  Descartar mudanças
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <LuSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-primary-gold/40" />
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

      {groups.length === 0 && <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/50">Nenhum item com esse filtro.</p>}

      {groups.map(({ cat, rows: list }) => {
        const catSector = resolveSector(config.sectors, config.categorySectors[cat]);
        return (
          <section key={cat} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h3 className="text-sm font-semibold text-primary-gold/85">{cat}</h3>
              <button type="button" onClick={onGoToSectors} className="cursor-pointer text-[11px] text-primary-gold/45 hover:text-primary-gold hover:underline">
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
                  suggestFrom={codeStart.get(cat)}
                  canEdit={canEdit}
                  onChange={(sale) => setDrafts((prev) => ({ ...prev, [r.item.id]: sale }))}
                  onSave={() => r.sale && void saveItem(r.item.id, r.sale)}
                  onDiscard={() => dropDraft(r.item.id)}
                  onRemove={() => void saveItem(r.item.id, null)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      {catalog.combos.length > 0 && (
        <section className="flex flex-col gap-2 border-t border-primary-gold/10 pt-4">
          <div className="flex flex-col gap-0.5 px-1">
            <h3 className="text-sm font-semibold text-primary-gold/85">Combos</h3>
            <p className="text-[11px] leading-relaxed text-primary-gold/45">
              Cada parte do combo é &ldquo;um destes itens&rdquo;: na hora do pedido, escolhe-se qual. Cada item sai na impressora do setor dele.
            </p>
          </div>
          <ul className="flex flex-col gap-1.5">
            {comboRows.map((r) => (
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
      )}

      <InternalItems services={extrasServices} config={config} usage={usage} canEdit={canEdit} />
    </div>
  );
}
