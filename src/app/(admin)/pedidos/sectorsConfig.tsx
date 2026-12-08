"use client";

/**
 * Pedidos → Setores: os setores de impressão do pub (Bar, Cozinha…) e qual
 * setor cada categoria do cardápio usa. O item pode ter setor próprio, que
 * vale mais que o da categoria. Cada impressora, no programa de impressão,
 * atende um ou mais setores.
 */
import { useEffect, useMemo, useState } from "react";
import { LuPlus, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_PEDIDOS_CONFIG, findSector, MAX_SECTORS, NO_PRINT, resolveSector, sanitizePedidosConfig, type PedidosConfig } from "@/pedidos/config";
import { savePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import type { Catalog } from "./saleCatalog";
import { inputClass } from "./saleInputs";

const same = (a: PedidosConfig, b: PedidosConfig) => JSON.stringify(sanitizePedidosConfig(a)) === JSON.stringify(sanitizePedidosConfig(b));

/** `config`: null enquanto não chegou do banco (a aba fica montada desde o começo). */
export default function SectorsConfig({ config: loaded, catalog, canEdit: canEditRaw }: { config: PedidosConfig | null; catalog: Catalog | null; canEdit: boolean }) {
  const config = loaded ?? DEFAULT_PEDIDOS_CONFIG;
  const canEdit = canEditRaw && loaded !== null;
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<PedidosConfig>(config);
  const [newSector, setNewSector] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  // Só para de acompanhar o banco depois que alguém mexe aqui. (Comparar com o
  // banco não basta: a aba monta antes de os setores chegarem e o rascunho vazio
  // parecia "edição", então nunca atualizava e mostrava tudo sem setor.)
  const [touched, setTouched] = useState(false);
  const dirty = touched && !same(draft, config);
  useEffect(() => {
    if (!touched) setDraft(config);
  }, [config, touched]);
  const edit = (fn: (d: PedidosConfig) => PedidosConfig) => {
    setTouched(true);
    setDraft(fn);
  };

  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(null), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  const categories = useMemo(() => {
    if (!catalog) return Object.keys(draft.categorySectors);
    const order = new Map(catalog.categories.map((c) => [c.name, c.order]));
    const names = new Set([...catalog.items.map((i) => i.type), ...Object.keys(draft.categorySectors)]);
    return [...names].sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b, "pt-BR"));
  }, [catalog, draft.categorySectors]);

  const itemCount = (category: string) => catalog?.items.filter((i) => i.type === category).length ?? 0;
  /** Itens com setor próprio, por setor. */
  const ownSector = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of catalog?.items ?? []) {
      const s = it.sale?.sector;
      if (s) m.set(s.toLowerCase(), (m.get(s.toLowerCase()) ?? 0) + 1);
    }
    return m;
  }, [catalog]);
  const usage = (sector: string) => ({
    categories: Object.values(draft.categorySectors).filter((s) => s.toLowerCase() === sector.toLowerCase()).length,
    items: ownSector.get(sector.toLowerCase()) ?? 0,
  });

  const addSector = () => {
    const name = newSector.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (findSector(draft.sectors, name)) return addAlert(`O setor ${name} já existe.`);
    if (draft.sectors.length >= MAX_SECTORS) return addAlert(`No máximo ${MAX_SECTORS} setores.`);
    edit((d) => ({ ...d, sectors: [...d.sectors, name.slice(0, 40)] }));
    setNewSector("");
  };

  const removeSector = (sector: string) => {
    if (draft.sectors.length <= 1) return addAlert("Precisa ficar pelo menos um setor.");
    const u = usage(sector);
    if ((u.categories || u.items) && confirmRemove !== sector) return setConfirmRemove(sector);
    setConfirmRemove(null);
    edit((d) => ({
      ...d,
      sectors: d.sectors.filter((s) => s !== sector),
      categorySectors: Object.fromEntries(Object.entries(d.categorySectors).filter(([, s]) => s !== sector)),
    }));
  };

  const setCategory = (category: string, sector: string) =>
    edit((d) => {
      const next = { ...d.categorySectors };
      if (sector) next[category] = sector;
      else delete next[category];
      return { ...d, categorySectors: next };
    });

  const save = async () => {
    setSaving(true);
    try {
      await savePedidosConfig(draft);
      setTouched(false);
      addAlert("Setores salvos.");
    } catch (error) {
      console.error("Erro ao salvar os setores:", error);
      addAlert("Não foi possível salvar. Confira a internet e a permissão Editar o cardápio de vendas.");
    } finally {
      setSaving(false);
    }
  };

  const withoutSector = categories.filter((c) => !resolveSector(draft.sectors, draft.categorySectors[c]) && itemCount(c) > 0);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-primary-gold">Setores de impressão</h2>
          <p className="text-sm leading-relaxed text-primary-gold/55">
            Cada item do pedido sai na impressora do setor dele. No programa de impressão, cada impressora atende um ou mais setores.
          </p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {draft.sectors.map((s) => {
            const u = usage(s);
            const asking = confirmRemove === s;
            return (
              <li key={s} className="flex items-center gap-1.5 rounded-full border border-primary-gold/25 bg-primary-black/40 py-1 pl-3 pr-1 text-sm text-primary-gold">
                <span>{s}</span>
                <span className="text-[11px] text-primary-gold/45">
                  {u.categories} {u.categories === 1 ? "categoria" : "categorias"}
                  {u.items ? ` · ${u.items} com setor próprio` : ""}
                </span>
                {canEdit &&
                  (asking ? (
                    <button
                      type="button"
                      onClick={() => removeSector(s)}
                      className="cursor-pointer rounded-full bg-invalid-color/80 px-2 py-0.5 text-[11px] font-semibold text-white"
                    >
                      Tirar mesmo?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => removeSector(s)}
                      aria-label={`Tirar o setor ${s}`}
                      className="cursor-pointer rounded-full p-1 text-primary-gold/45 hover:bg-primary-gold/10 hover:text-primary-gold"
                    >
                      <LuX size={13} />
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
        {confirmRemove && (
          <p className="text-[11px] text-[#ffcf9e]/85">
            {confirmRemove} está em uso. As categorias dele ficam sem setor e os itens com esse setor próprio passam a avisar que a impressora não existe mais.
          </p>
        )}
        {canEdit && draft.sectors.length < MAX_SECTORS && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addSector();
            }}
            className="flex gap-2"
          >
            <input value={newSector} onChange={(e) => setNewSector(e.target.value)} maxLength={40} placeholder="Novo setor (ex.: Chapa)" className={`${inputClass} min-w-0 flex-1`} />
            <button
              type="submit"
              disabled={!newSector.trim()}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-primary-gold/30 px-3 text-xs text-primary-gold/80 hover:bg-primary-gold/10 disabled:cursor-default disabled:opacity-40"
            >
              <LuPlus size={13} /> Adicionar
            </button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-primary-gold">Setor de cada categoria</h2>
          <p className="text-sm leading-relaxed text-primary-gold/55">
            Vale para todos os itens da categoria. Um item que precise de outro setor (ex.: porção que sai no Bar) escolhe o dele no Cardápio de vendas:
            a escolha do item vale mais que a da categoria.
          </p>
          <p className="text-sm leading-relaxed text-primary-gold/55">
            <strong className="font-semibold text-primary-gold/75">Não imprimir</strong>: o item entra na comanda e na conta, só não sai no papel (ex.: refrigerante que o próprio garçom pega).
          </p>
          {withoutSector.length > 0 && (
            <p className="text-xs text-[#ffcf9e]/85">
              {withoutSector.length} {withoutSector.length === 1 ? "categoria sem setor" : "categorias sem setor"}: os itens delas só ficam prontos com setor próprio.
            </p>
          )}
        </div>
        {catalog === null && <div className="h-24 animate-pulse rounded-xl bg-primary-gold/5" />}
        <ul className="flex flex-col divide-y divide-primary-gold/10">
          {categories.map((c) => {
            const current = resolveSector(draft.sectors, draft.categorySectors[c]) ?? "";
            return (
              <li key={c} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 text-sm text-primary-gold/85">
                  {c} <span className="text-[11px] text-primary-gold/40">{itemCount(c)} itens</span>
                </span>
                <select
                  value={current}
                  onChange={(e) => setCategory(c, e.target.value)}
                  disabled={!canEdit}
                  aria-label={`Setor de ${c}`}
                  className={`${inputClass} ${current ? "" : "text-[#ffcf9e]/85"}`}
                >
                  <option value="">Sem setor</option>
                  {draft.sectors.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value={NO_PRINT}>Não imprimir (o garçom pega)</option>
                </select>
              </li>
            );
          })}
        </ul>
      </section>

      {canEdit && dirty && (
        <div className="sticky bottom-2 flex items-center justify-end gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/95 px-4 py-2.5 shadow-lg backdrop-blur">
          <span className="mr-auto text-xs text-primary-gold/60">Mudanças não salvas</span>
          <button type="button" onClick={() => setTouched(false)} disabled={saving} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/55 hover:text-primary-gold">
            Descartar
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black hover:brightness-105 disabled:opacity-60"
          >
            {saving ? "Salvando…" : "Salvar setores"}
          </button>
        </div>
      )}
    </div>
  );
}
