"use client";

/**
 * Pedidos → Setores: os setores de impressão do pub (Bar, Cozinha…) e qual
 * setor cada categoria do cardápio usa. O item pode ter setor próprio, que
 * vale mais que o da categoria. Cada impressora, no programa de impressão,
 * atende um ou mais setores.
 * Também é o painel de conferência: avisos do que está mal configurado, a
 * impressora de cada setor agora (com "Testar") e os itens que fogem do
 * setor da categoria (cada categoria abre os dela; "Ver" abre o item no
 * Cardápio de vendas).
 */
import { useEffect, useMemo, useState } from "react";
import { LuChevronDown, LuCircleCheck, LuPlus, LuPrinter, LuSend, LuTriangleAlert, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_PEDIDOS_CONFIG, findSector, MAX_SECTORS, NO_PRINT, resolveSector, sanitizePedidosConfig, sectorLabel, type PedidosConfig } from "@/pedidos/config";
import type { PrintAgentInfo } from "@/pedidos/printJobs";
import { printStatus, type SectorStatus } from "@/pedidos/printStatus";
import { sectorCards, sectorExceptions, sectorWarnings } from "@/pedidos/sectorsOverview";
import { savePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import type { Catalog } from "./saleCatalog";
import { inputClass } from "./saleInputs";

const same = (a: PedidosConfig, b: PedidosConfig) => JSON.stringify(sanitizePedidosConfig(a)) === JSON.stringify(sanitizePedidosConfig(b));

/** `config`: null enquanto não chegou do banco (a aba fica montada desde o começo). */
type Props = {
  config: PedidosConfig | null;
  catalog: Catalog | null;
  canEdit: boolean;
  /** Computadores do pub (null: sem acesso ou carregando). */
  agents: PrintAgentInfo[] | null;
  /** Comanda de teste no setor (a mesma da aba Impressão). */
  sendTestJob: (sector: string) => Promise<string>;
  /** "Ver": abre o item no Cardápio de vendas. */
  onOpenItem: (name: string) => void;
};

/** Selo da impressora do setor. */
const STATE_LOOK: Record<SectorStatus["state"], { label: string; cls: string }> = {
  ok: { label: "impressora ok", cls: "border-emerald-400/35 text-emerald-200" },
  problema: { label: "com problema", cls: "border-orange-300/45 text-orange-200" },
  pausado: { label: "pausada", cls: "border-orange-300/45 text-orange-200" },
  sem: { label: "sem impressora", cls: "border-invalid-color/45 text-invalid-color" },
};

export default function SectorsConfig({ config: loaded, catalog, canEdit: canEditRaw, agents, sendTestJob, onOpenItem }: Props) {
  const config = loaded ?? DEFAULT_PEDIDOS_CONFIG;
  const canEdit = canEditRaw && loaded !== null;
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<PedidosConfig>(config);
  const [newSector, setNewSector] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  // Categorias abertas (os itens dela que saem em outro setor)
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const toggleCat = (c: string) =>
    setOpenCats((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  // O "ligado" do programa depende da hora do último sinal
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, []);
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

  // Painel: com o rascunho (mudança não salva já aparece) e a impressora de cada setor agora
  const status = useMemo(() => (agents ? printStatus(agents, draft.sectors, now) : null), [agents, draft.sectors, now]);
  const items = useMemo(() => catalog?.items ?? [], [catalog]);
  const overview = useMemo(() => sectorCards(draft, categories, items, status), [draft, categories, items, status]);
  const warnings = useMemo(() => (catalog ? sectorWarnings(draft, categories, items, status) : []), [catalog, draft, categories, items, status]);
  const exceptions = useMemo(() => sectorExceptions(draft, categories, items), [draft, categories, items]);
  const exceptionsOf = useMemo(() => {
    const m = new Map<string, typeof exceptions>();
    for (const x of exceptions) m.set(x.category, [...(m.get(x.category) ?? []), x]);
    return m;
  }, [exceptions]);

  const test = async (sector: string) => {
    setTesting(sector);
    try {
      await sendTestJob(sector);
      addAlert(status?.online === false ? `Comanda de teste na fila de ${sector}: sai quando o programa de impressão abrir.` : `Comanda de teste enviada para ${sector}.`);
    } catch (error) {
      console.error("Erro ao enviar a comanda de teste:", error);
      addAlert("Não foi possível enviar a comanda de teste.");
    } finally {
      setTesting(null);
    }
  };

  /** Linha da impressora no cartão do setor. */
  const printerLine = (st: SectorStatus | null) => {
    if (!st) return null;
    if (status && !status.online) return "Programa de impressão desligado";
    if (st.state === "sem") return "Nenhuma impressora atende este setor";
    const where = [st.printer, st.computer].filter(Boolean).join(" · ");
    if (st.state === "problema") return `${where}${st.error ? ` · ${st.error.replace(/\.$/, "")}` : ""}`;
    if (st.state === "pausado") return `${where} · impressão pausada`;
    return where;
  };

  return (
    <div className="flex flex-col gap-4">
      {warnings.length > 0 ? (
        <section aria-labelledby="setores-avisos" className="flex flex-col gap-2 rounded-2xl border border-orange-300/40 bg-orange-300/[0.06] p-4 sm:p-5">
          <h2 id="setores-avisos" className="flex items-center gap-2 text-sm font-semibold text-orange-100">
            <LuTriangleAlert size={16} className="shrink-0 text-orange-300" aria-hidden />
            {warnings.length === 1 ? "1 ponto para conferir" : `${warnings.length} pontos para conferir`}
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-9 text-sm leading-relaxed text-orange-100/90 marker:text-orange-300/70">
            {warnings.map((w) => (
              <li key={w.text}>{w.text}</li>
            ))}
          </ul>
        </section>
      ) : (
        catalog &&
        status?.online && (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] px-4 py-2.5 text-sm text-emerald-100/90">
            <LuCircleCheck size={16} className="shrink-0 text-emerald-300" aria-hidden /> Tudo certo: cada setor tem impressora e recebe itens.
          </p>
        )
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-primary-gold">Setores de impressão</h2>
          <p className="text-sm leading-relaxed text-primary-gold/55">
            Cada item do pedido sai na impressora do setor dele. No programa de impressão, cada impressora atende um ou mais setores.
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {overview.cards.map((c) => {
            const s = c.sector;
            const asking = confirmRemove === s;
            const saved = !!findSector(config.sectors, s);
            const look = c.status ? STATE_LOOK[status?.online === false ? "sem" : c.status.state] : null;
            const line = printerLine(c.status);
            return (
              <li key={s} className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 truncate text-[15px] font-semibold text-primary-gold">{s}</span>
                  {look && status?.online !== false && <span className={`shrink-0 rounded-full border px-2 py-px text-[11px] ${look.cls}`}>{look.label}</span>}
                  <span className="ml-auto flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void test(s)}
                      disabled={!saved || testing !== null}
                      title={saved ? `Manda uma comanda de teste para a impressora de ${s}` : "Salve os setores antes de testar"}
                      className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-primary-gold/25 px-2.5 text-xs text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:cursor-default disabled:opacity-40"
                    >
                      <LuSend size={12} aria-hidden /> {testing === s ? "Enviando…" : "Testar"}
                    </button>
                    {canEdit &&
                      (asking ? (
                        <button type="button" onClick={() => removeSector(s)} className="h-8 cursor-pointer rounded-lg bg-invalid-color/80 px-2 text-[11px] font-semibold text-white">
                          Tirar mesmo?
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => removeSector(s)}
                          aria-label={`Tirar o setor ${s}`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:bg-primary-gold/10 hover:text-primary-gold"
                        >
                          <LuX size={14} />
                        </button>
                      ))}
                  </span>
                </div>
                {line && (
                  <p className={`flex items-center gap-1.5 text-xs ${c.status?.state === "ok" && status?.online ? "text-primary-gold/65" : "text-orange-200/90"}`}>
                    <LuPrinter size={12} className="shrink-0" aria-hidden /> {line}
                  </p>
                )}
                <p className="text-xs leading-relaxed text-primary-gold/80">{c.categories.length ? c.categories.join(", ") : <span className="text-primary-gold/45">Nenhuma categoria</span>}</p>
                <p className="text-[11px] text-primary-gold/50">
                  {c.items} {c.items === 1 ? "item sai aqui" : "itens saem aqui"}
                  {c.own ? ` · ${c.own} por setor próprio` : ""}
                </p>
              </li>
            );
          })}
        </ul>
        {(overview.noPrint.categories.length > 0 || overview.noPrint.items > 0) && (
          <p className="text-xs text-primary-gold/55">
            <strong className="font-semibold text-primary-gold/75">Não imprime</strong>
            {overview.noPrint.categories.length ? `: ${overview.noPrint.categories.join(", ")}` : ""} · {overview.noPrint.items} {overview.noPrint.items === 1 ? "item" : "itens"} (o garçom pega)
          </p>
        )}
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
        </div>
        {catalog === null && <div className="h-24 animate-pulse rounded-xl bg-primary-gold/5" />}
        <ul className="flex flex-col divide-y divide-primary-gold/10">
          {categories.map((c) => {
            const current = resolveSector(draft.sectors, draft.categorySectors[c]) ?? "";
            const out = exceptionsOf.get(c) ?? [];
            const open = openCats.has(c) && out.length > 0;
            const n = itemCount(c);
            return (
              <li key={c} className="flex flex-col py-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 text-sm text-primary-gold/85">
                    {c} <span className="whitespace-nowrap text-[11px] text-primary-gold/40">{n} {n === 1 ? "item" : "itens"}</span>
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
                </div>
                {out.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleCat(c)}
                    aria-expanded={open}
                    aria-controls={`setor-cat-${c}`}
                    title="Itens desta categoria que saem em outro setor (setor próprio no Cardápio de vendas)"
                    className={`mt-1.5 inline-flex h-7 cursor-pointer self-start whitespace-nowrap items-center gap-1 rounded-full border px-2.5 text-[11px] transition-colors ${
                      out.some((x) => x.missing) ? "border-orange-300/50 text-orange-200 hover:bg-orange-300/10" : "border-primary-gold/30 text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
                    }`}
                  >
                    {out.length} em outro setor
                    <LuChevronDown size={12} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                )}
                {open && (
                  <ul id={`setor-cat-${c}`} className="ml-1 mt-2 flex flex-col gap-0.5 border-l border-primary-gold/15 pl-3">
                    {out.map((x) => (
                      <li key={x.id} className="flex items-center gap-2 py-1">
                        <span className="min-w-0 flex-1 truncate text-sm text-primary-gold/85">{x.name}</span>
                        <span className="hidden shrink-0 text-[11px] text-primary-gold/45 sm:inline">sai em</span>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${x.missing ? "border-orange-300/50 text-orange-200" : "border-primary-gold/30 text-primary-gold/85"}`}>
                          {x.missing ? `${x.own} (não existe mais)` : sectorLabel(x.own)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenItem(x.name)}
                          title="Abrir o item no Cardápio de vendas"
                          className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-xs text-primary-gold/65 underline-offset-2 hover:text-primary-gold hover:underline"
                        >
                          Ver
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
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
