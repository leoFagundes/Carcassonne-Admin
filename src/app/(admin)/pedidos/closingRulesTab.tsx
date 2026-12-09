"use client";

/**
 * Aba "Regras" (Pedidos): o que o fechamento da conta aplica sozinho.
 * Entrada por dia da semana, taxa de serviço, desconto na entrada por consumo,
 * aviso dos combos (agora no cadastro; os antigos daqui seguem valendo), modelos de desconto e a impressora da conta.
 * Quem edita: "Editar o cardápio de vendas". Os outros só veem.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuPackage, LuPercent, LuPlus, LuRadio, LuTicket, LuTrash2, LuWallet, LuX } from "react-icons/lu";
import { MAX_DISCOUNT_TEMPLATES, templateScope, type DiscountTemplate } from "@/pedidos/discountTemplates";
import { useAlert } from "@/contexts/alertProvider";
import { amountToInput, bpsToPercentInput, parsePercent } from "@/caixa/amounts";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/caixa/dates";
import { saleItemName } from "@/pedidos/catalog";
import { DEFAULT_CLOSING_RULES, IDLE_MINUTES, type AutoCombo, type AutoComboSlot, type ClosingRules, type ConsumoRule } from "@/pedidos/closingRules";
import { parseBRL } from "@/rental/money";
import { pickItemsFrom, type PickItem } from "@/pedidos/itemPicker";
import ItemPicker from "./itemPicker";
import type { Catalog } from "./saleCatalog";

const newId = () => Math.random().toString(36).slice(2, 10);
const MAX_SLOTS = 6;

const inputCls = "h-10 rounded-lg border bg-secondary-black/70 px-2.5 text-sm text-primary-gold outline-none focus:border-primary-gold disabled:opacity-60";

function MoneyField({ cents, onChange, label, disabled, className = "" }: { cents: number; onChange: (c: number) => void; label: string; disabled?: boolean; className?: string }) {
  const [text, setText] = useState(cents ? amountToInput(cents) : "0");
  useEffect(() => {
    // Valor mudou de fora (desfazer, banco): mostra o novo
    setText((t) => (parseBRL(t) === cents ? t : cents ? amountToInput(cents) : "0"));
  }, [cents]);
  const bad = parseBRL(text) === null;
  return (
    <input
      value={text}
      disabled={disabled}
      aria-label={label}
      aria-invalid={bad}
      inputMode="decimal"
      autoComplete="off"
      onChange={(e) => {
        setText(e.target.value);
        const c = parseBRL(e.target.value);
        if (c !== null) onChange(c);
      }}
      className={`${inputCls} text-right tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"} ${className}`}
    />
  );
}

function PercentField({ bps, onChange, label, disabled }: { bps: number; onChange: (b: number) => void; label: string; disabled?: boolean }) {
  const [text, setText] = useState(bpsToPercentInput(bps));
  useEffect(() => {
    setText((t) => (parsePercent(t) === bps ? t : bpsToPercentInput(bps)));
  }, [bps]);
  const bad = parsePercent(text) === null;
  return (
    <span className="flex items-center gap-1">
      <input
        value={text}
        disabled={disabled}
        aria-label={label}
        aria-invalid={bad}
        inputMode="decimal"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
          const b = parsePercent(e.target.value);
          if (b !== null) onChange(b);
        }}
        className={`${inputCls} w-20 text-right tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"}`}
      />
      <span className="text-sm text-primary-gold/60">%</span>
    </span>
  );
}

function MinutesField({ minutes, onChange, disabled }: { minutes: number; onChange: (m: number) => void; disabled?: boolean }) {
  const [text, setText] = useState(String(minutes));
  useEffect(() => setText((t) => (Number(t) === minutes ? t : String(minutes))), [minutes]);
  const n = Number(text);
  const bad = !Number.isInteger(n) || n < IDLE_MINUTES.min || n > IDLE_MINUTES.max;
  return (
    <input
      value={text}
      disabled={disabled}
      inputMode="numeric"
      autoComplete="off"
      aria-label="Minutos sem pedido para o alerta"
      aria-invalid={bad}
      onChange={(e) => {
        const v = e.target.value.replace(/D/g, "").slice(0, 3);
        setText(v);
        const m = Number(v);
        if (Number.isInteger(m) && m >= IDLE_MINUTES.min && m <= IDLE_MINUTES.max) onChange(m);
      }}
      className={`${inputCls} h-9 w-16 text-center tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"}`}
    />
  );
}

function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex cursor-pointer items-center gap-2.5 text-sm text-primary-gold/85 disabled:cursor-default"
    >
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-primary-gold" : "bg-primary-gold/20"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-primary-black transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function Card({ title, icon, hint, children }: { title: string; icon?: React.ReactNode; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
          {icon}
          {title}
        </h2>
        {hint && <p className="text-xs leading-relaxed text-primary-gold/50">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** "A cada R$ X de consumo, uma entrada ganha Y (R$ ou %) de desconto." */
function ConsumoSentence({ rule, onChange, disabled, prefix = "" }: { rule: ConsumoRule; onChange: (r: ConsumoRule) => void; disabled: boolean; prefix?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/75">
      A cada R$
      <MoneyField cents={rule.everyCents} onChange={(everyCents) => onChange({ ...rule, everyCents })} label={`${prefix}A cada quanto de consumo`} disabled={disabled} className="w-24" />
      de consumo, uma entrada ganha
      {rule.mode === "valor" ? (
        <MoneyField cents={rule.amount} onChange={(amount) => onChange({ ...rule, amount })} label={`${prefix}Desconto em reais`} disabled={disabled} className="w-24" />
      ) : (
        <PercentField bps={rule.amount} onChange={(amount) => onChange({ ...rule, amount })} label={`${prefix}Desconto em porcentagem`} disabled={disabled} />
      )}
      <select
        value={rule.mode}
        disabled={disabled}
        aria-label={`${prefix}Tipo do desconto`}
        onChange={(e) => onChange({ ...rule, mode: e.target.value === "percentual" ? "percentual" : "valor", amount: e.target.value === "percentual" ? 10000 : 1000 })}
        className={`${inputCls} border-primary-gold/25`}
      >
        <option value="valor">em reais</option>
        <option value="percentual">em %</option>
      </select>
      de desconto.
    </div>
  );
}

function SlotEditor({
  slot,
  names,
  pick,
  categories,
  disabled,
  onChange,
  onRemove,
}: {
  slot: AutoComboSlot;
  names: Map<number, string>;
  pick: PickItem[];
  categories: string[];
  disabled: boolean;
  onChange: (s: AutoComboSlot) => void;
  onRemove?: () => void;
}) {
  const toggleCode = (c: number) => onChange({ ...slot, codes: slot.codes.includes(c) ? slot.codes.filter((x) => x !== c) : [...slot.codes, c] });
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={slot.label} disabled={disabled} maxLength={40} aria-label="Nome da parte" onChange={(e) => onChange({ ...slot, label: e.target.value })} className={`${inputCls} min-w-0 flex-1 border-primary-gold/25`} />
        <label className="flex items-center gap-2 text-xs text-primary-gold/75">
          <input type="checkbox" checked={slot.entrada} disabled={disabled} onChange={(e) => onChange({ ...slot, entrada: e.target.checked, codes: e.target.checked ? [] : slot.codes })} className="h-4 w-4 accent-[#e6c56b]" />
          É a entrada
        </label>
        {onRemove && !disabled && (
          <button type="button" onClick={onRemove} aria-label="Tirar esta parte" className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:bg-invalid-color/10 hover:text-invalid-color">
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      {slot.entrada ? (
        <p className="text-xs text-primary-gold/50">Usa a entrada da comanda (o preço do dia).</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-1.5" aria-label="Itens que servem nesta parte">
            {slot.codes.map((c) => (
              <li key={c} className="flex h-8 items-center gap-1 rounded-full border border-primary-gold/25 pl-2.5 pr-1 text-xs text-primary-gold/85">
                <span className="font-mono text-primary-gold/50">{c}</span> {names.get(c) ?? "(código sem item)"}
                {!disabled && (
                  <button type="button" onClick={() => onChange({ ...slot, codes: slot.codes.filter((x) => x !== c) })} aria-label={`Tirar ${names.get(c) ?? c}`} className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary-gold/45 hover:text-invalid-color">
                    <LuX size={12} />
                  </button>
                )}
              </li>
            ))}
            {!slot.codes.length && <li className="text-xs text-orange-200/80">Nenhum item ainda.</li>}
          </ul>
          {!disabled && <ItemPicker items={pick} categories={categories} selected={slot.codes} onToggle={toggleCode} label={`Itens da parte ${slot.label || ""}`.trim()} />}
        </>
      )}
    </li>
  );
}

function ComboEditor({ combo, names, pick, categories, disabled, onChange, onRemove }: { combo: AutoCombo; names: Map<number, string>; pick: PickItem[]; categories: string[]; disabled: boolean; onChange: (c: AutoCombo) => void; onRemove: () => void }) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.03] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={combo.name} disabled={disabled} maxLength={60} placeholder="Nome (ex.: CarcaPromo)" aria-label="Nome do combo" onChange={(e) => onChange({ ...combo, name: e.target.value })} className={`${inputCls} min-w-0 flex-1 border-primary-gold/25 font-semibold`} />
        <span className="flex items-center gap-1 text-sm text-primary-gold/60">
          R$ <MoneyField cents={combo.priceCents} onChange={(priceCents) => onChange({ ...combo, priceCents })} label="Preço do combo" disabled={disabled} className="w-24" />
        </span>
        <Toggle on={combo.active} onChange={(active) => onChange({ ...combo, active })} label="Ativo" disabled={disabled} />
        {!disabled && (
          <button type="button" onClick={onRemove} aria-label={`Apagar o combo ${combo.name}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:bg-invalid-color/10 hover:text-invalid-color">
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {combo.slots.map((s, i) => (
          <SlotEditor
            key={s.id}
            slot={s}
            names={names}
            pick={pick}
            categories={categories}
            disabled={disabled}
            onChange={(next) => onChange({ ...combo, slots: combo.slots.map((x, j) => (j === i ? next : x)) })}
            onRemove={combo.slots.length > 1 ? () => onChange({ ...combo, slots: combo.slots.filter((_, j) => j !== i) }) : undefined}
          />
        ))}
      </ul>
      {!disabled && combo.slots.length < MAX_SLOTS && (
        <button
          type="button"
          onClick={() => onChange({ ...combo, slots: [...combo.slots, { id: newId(), label: "Parte", codes: [], entrada: false }] })}
          className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/70 hover:border-primary-gold/60 hover:text-primary-gold"
        >
          <LuPlus size={13} /> Outra parte
        </button>
      )}
    </li>
  );
}

function DiscountEditor({
  t,
  names,
  pick,
  categories,
  disabled,
  onChange,
  onRemove,
}: {
  t: DiscountTemplate;
  names: Map<number, string>;
  pick: PickItem[];
  categories: string[];
  disabled: boolean;
  onChange: (t: DiscountTemplate) => void;
  onRemove: () => void;
}) {
  const toggleCode = (c: number) => onChange({ ...t, codes: t.codes.includes(c) ? t.codes.filter((x) => x !== c) : [...t.codes, c] });
  const toggleCat = (c: string) => onChange({ ...t, categories: t.categories.includes(c) ? t.categories.filter((x) => x !== c) : [...t.categories, c] });
  // Categoria que saiu do cardápio continua aparecendo (para poder tirar)
  const shownCats = [...categories, ...t.categories.filter((c) => !categories.includes(c))];
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-sky-300/15 bg-sky-300/[0.03] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={t.name} disabled={disabled} maxLength={40} placeholder="Nome (ex.: Funcionário)" aria-label="Nome do modelo de desconto" onChange={(e) => onChange({ ...t, name: e.target.value })} className={`${inputCls} min-w-0 flex-1 border-primary-gold/25 font-semibold`} />
        <PercentField bps={t.bps} onChange={(bps) => onChange({ ...t, bps })} label={`Desconto do modelo ${t.name}`} disabled={disabled} />
        <Toggle on={t.active} onChange={(active) => onChange({ ...t, active })} label="Ativo" disabled={disabled} />
        {!disabled && (
          <button type="button" onClick={onRemove} aria-label={`Apagar o modelo ${t.name}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:bg-invalid-color/10 hover:text-invalid-color">
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      {shownCats.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/55">Categorias</span>
          <div className="flex flex-wrap gap-1.5">
            {shownCats.map((c) => {
              const on = t.categories.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  onClick={() => toggleCat(c)}
                  className={`h-8 cursor-pointer rounded-full border px-3 text-xs transition-colors disabled:cursor-default ${on ? "border-sky-300/60 bg-sky-300/15 text-sky-100" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/45"}`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-primary-gold/55">Itens específicos {t.categories.length > 0 && "(além das categorias marcadas)"}</span>
        {t.codes.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Itens do modelo">
            {t.codes.map((c) => (
              <li key={c} className="flex h-8 items-center gap-1 rounded-full border border-primary-gold/25 pl-2.5 pr-1 text-xs text-primary-gold/85">
                <span className="font-mono text-primary-gold/50">{c}</span> {names.get(c) ?? "(código sem item)"}
                {!disabled && (
                  <button type="button" onClick={() => onChange({ ...t, codes: t.codes.filter((x) => x !== c) })} aria-label={`Tirar ${names.get(c) ?? c}`} className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary-gold/45 hover:text-invalid-color">
                    <LuX size={12} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!disabled && <ItemPicker items={pick} categories={categories} selected={t.codes} onToggle={toggleCode} label={`Itens do modelo ${t.name || "de desconto"}`} />}
      </div>
      <p className="text-xs text-sky-100/70">
        Vale para: <strong className="font-semibold">{templateScope(t)}</strong>
        {!t.categories.length && !t.codes.length && " (sem categoria e sem item, o desconto vai na conta toda)"}
      </p>
    </li>
  );
}

/** O que impede salvar (null = pode). */
function problem(r: ClosingRules): string | null {
  for (const t of r.discounts) {
    if (!t.name.trim()) return "Dê um nome a cada modelo de desconto.";
    if (t.bps <= 0) return `Informe a porcentagem do modelo ${t.name}.`;
  }
  for (const c of r.combos) {
    if (!c.name.trim()) return "Dê um nome a cada combo automático.";
    if (c.priceCents <= 0) return `Informe o preço do combo ${c.name}.`;
    if (c.slots.some((s) => !s.entrada && !s.codes.length)) return `No combo ${c.name}, toda parte precisa de pelo menos um item (ou ser a entrada).`;
  }
  if (r.consumo.enabled && !r.consumo.byWeekday && r.consumo.amount <= 0) return "Informe o desconto por consumo.";
  if (r.consumo.enabled && r.consumo.byWeekday) {
    const i = r.consumo.days.findIndex((d) => d.enabled && d.amount <= 0);
    if (i >= 0) return `Informe o desconto por consumo de ${WEEKDAY_LONG[i]}.`;
  }
  return null;
}

type Props = {
  rules: ClosingRules | null;
  failed: boolean;
  canEdit: boolean;
  sectors: string[];
  catalog: Catalog | null;
  onSave: (r: ClosingRules) => Promise<void>;
};

export default function ClosingRulesTab({ rules, failed, canEdit, sectors, catalog, onSave }: Props) {
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<ClosingRules>(rules ?? DEFAULT_CLOSING_RULES);
  const [saving, setSaving] = useState(false);
  const base = rules ?? DEFAULT_CLOSING_RULES;
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const disabled = !canEdit || saving;

  // Mudou no banco e aqui não tem nada por salvar: mostra o novo
  const lastBase = useRef<ClosingRules>(base);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    if (!rules) return;
    if (JSON.stringify(draftRef.current) === JSON.stringify(lastBase.current)) setDraft(rules);
    lastBase.current = rules;
  }, [rules]);

  const names = useMemo(() => {
    const m = new Map<number, string>();
    for (const it of catalog?.items ?? []) for (const o of it.sale?.options ?? []) if (o.code !== null) m.set(o.code, saleItemName(it.name, o));
    return m;
  }, [catalog]);
  const pick = useMemo(() => pickItemsFrom(catalog?.items ?? []), [catalog]);
  // Categorias do cardápio de vendas, na ordem do cardápio
  const categories = useMemo(() => {
    const types = new Set((catalog?.items ?? []).filter((it) => it.sale).map((it) => it.type));
    const ordered = (catalog?.categories ?? []).map((c) => c.name).filter((n) => types.has(n));
    return [...ordered, ...[...types].filter((t) => !ordered.includes(t)).sort((a, b) => a.localeCompare(b, "pt-BR"))];
  }, [catalog]);

  const set = (patch: Partial<ClosingRules>) => setDraft((d) => ({ ...d, ...patch }));
  const save = async () => {
    const p = problem(draft);
    if (p) return addAlert(p);
    setSaving(true);
    try {
      await onSave(draft);
      addAlert("Regras do fechamento salvas.");
    } catch (e) {
      console.error("Erro ao salvar as regras:", e);
      addAlert("Não foi possível salvar. Confira a internet e a permissão Editar o cardápio de vendas.");
    } finally {
      setSaving(false);
    }
  };

  const setDay = (i: number, r: ConsumoRule) => setDraft((d) => ({ ...d, consumo: { ...d.consumo, days: d.consumo.days.map((x, j) => (j === i ? r : x)) } }));
  // Primeira vez por dia (dias nunca mexidos): cada dia começa com a regra de todo dia
  const switchToByDay = () =>
    setDraft((d) => {
      const untouched = JSON.stringify(d.consumo.days) === JSON.stringify(DEFAULT_CLOSING_RULES.consumo.days);
      const { everyCents, mode, amount } = d.consumo;
      const days = untouched ? d.consumo.days.map(() => ({ enabled: true, everyCents, mode, amount })) : d.consumo.days;
      return { ...d, consumo: { ...d.consumo, byWeekday: true, days } };
    });

  return (
    <div className="flex flex-col gap-4">
      {failed && <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">Não foi possível ler as regras. Confira a internet e se as regras do banco foram publicadas.</p>}
      {!canEdit && <p className="text-xs text-primary-gold/50">Só quem pode editar o cardápio de vendas muda as regras.</p>}

      <Card title="Entrada" icon={<LuTicket size={17} className="text-primary-gold/60" />} hint="Cobrada uma vez em cada comanda, pelo dia em que a comanda abriu (antes das 6h conta como o dia anterior).">
        <Toggle on={draft.entrada.enabled} onChange={(enabled) => set({ entrada: { ...draft.entrada, enabled } })} label="Cobrar entrada em toda comanda" disabled={disabled} />
        <label className="flex items-center gap-2 text-sm text-primary-gold/75">
          Nome na conta
          <input
            value={draft.entrada.label}
            disabled={disabled}
            maxLength={30}
            onChange={(e) => set({ entrada: { ...draft.entrada, label: e.target.value } })}
            className={`${inputCls} w-40 border-primary-gold/25`}
          />
        </label>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEKDAY_SHORT.map((d, i) => (
            <label key={d} className="flex flex-col gap-1 text-[11px] uppercase tracking-wider text-primary-gold/55">
              {d}
              <MoneyField
                cents={draft.entrada.byWeekday[i]}
                label={`Entrada de ${d}`}
                disabled={disabled || !draft.entrada.enabled}
                onChange={(c) => set({ entrada: { ...draft.entrada, byWeekday: draft.entrada.byWeekday.map((v, j) => (j === i ? c : v)) } })}
              />
            </label>
          ))}
        </div>
      </Card>

      <Card title="Taxa de serviço" hint="Entra sozinha em toda conta; no fechamento dá para tirar quando o cliente recusa.">
        <label className="flex items-center gap-3 text-sm text-primary-gold/75">
          Porcentagem
          <PercentField bps={draft.service.bps} onChange={(bps) => set({ service: { ...draft.service, bps } })} label="Taxa de serviço" disabled={disabled} />
        </label>
        <label className="flex items-center gap-2 text-sm text-primary-gold/75">
          <input type="checkbox" checked={draft.service.onEntrada} disabled={disabled} onChange={(e) => set({ service: { ...draft.service, onEntrada: e.target.checked } })} className="h-4 w-4 accent-[#e6c56b]" />
          Cobrar serviço também sobre a entrada
        </label>
      </Card>

      <Card title="Desconto na entrada por consumo" hint="Vale para a conta toda: comandas juntas somam o consumo. Consumo = itens pelo preço do cardápio, sem as entradas; cortesias e cancelados não contam. Por dia da semana, vale o dia em que a primeira comanda abriu.">
        <Toggle on={draft.consumo.enabled} onChange={(enabled) => set({ consumo: { ...draft.consumo, enabled } })} label="Dar desconto na entrada por consumo" disabled={disabled} />
        <fieldset className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-primary-gold/80" disabled={disabled || !draft.consumo.enabled}>
          <legend className="sr-only">Quando vale</legend>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="radio" name="consumo-dias" checked={!draft.consumo.byWeekday} onChange={() => set({ consumo: { ...draft.consumo, byWeekday: false } })} className="h-4 w-4 accent-[#e6c56b]" />
            Mesma regra todo dia
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="radio" name="consumo-dias" checked={draft.consumo.byWeekday} onChange={switchToByDay} className="h-4 w-4 accent-[#e6c56b]" />
            Uma regra para cada dia da semana
          </label>
        </fieldset>
        {draft.consumo.byWeekday ? (
          <ul className="flex flex-col gap-2" aria-label="Desconto por consumo em cada dia">
            {WEEKDAY_LONG.map((name, i) => {
              const day = draft.consumo.days[i];
              const off = disabled || !draft.consumo.enabled;
              return (
                <li key={name} className={`flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3 ${day.enabled ? "" : "opacity-70"}`}>
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium capitalize text-primary-gold/90">
                    <input type="checkbox" checked={day.enabled} disabled={off} onChange={(e) => setDay(i, { ...day, enabled: e.target.checked })} className="h-4 w-4 accent-[#e6c56b]" />
                    {name}
                    {!day.enabled && <span className="text-xs font-normal normal-case text-primary-gold/45">sem desconto</span>}
                  </label>
                  {day.enabled && <ConsumoSentence rule={day} onChange={(r) => setDay(i, r)} disabled={off} prefix={`${name}: `} />}
                </li>
              );
            })}
          </ul>
        ) : (
          <ConsumoSentence rule={draft.consumo} onChange={(r) => set({ consumo: { ...draft.consumo, ...r, enabled: draft.consumo.enabled } })} disabled={disabled || !draft.consumo.enabled} />
        )}
      </Card>

      <Card
        title="Combos automáticos"
        icon={<LuPackage size={17} className="text-emerald-300/70" />}
        hint="Os combos ficam no cadastro: em Vendas, no fim da lista, cada combo tem “Juntar sozinho no fechamento”. Marcado, quando a conta tem um item de cada parte, junta no preço do combo (só se sair mais barato). Sem marcar, dá para montar na mão no fechamento. Item com desconto ou cortesia não entra."
      >
        {draft.combos.length > 0 && (
          <p className="text-xs leading-relaxed text-amber-200/80">
            Combos antigos, de antes do cadastro: continuam valendo. O ideal é marcar o combo do cadastro e remover daqui.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {draft.combos.map((c, i) => (
            <ComboEditor
              key={c.id}
              combo={c}
              names={names}
              pick={pick}
              categories={categories}
              disabled={disabled}
              onChange={(next) => set({ combos: draft.combos.map((x, j) => (j === i ? next : x)) })}
              onRemove={() => set({ combos: draft.combos.filter((_, j) => j !== i) })}
            />
          ))}
        </ul>
      </Card>

      <Card
        title="Modelos de desconto"
        icon={<LuPercent size={16} className="text-sky-200/70" />}
        hint="Ex.: Funcionário 20% em Bebidas. No fechamento, quem pode dar desconto aplica com um toque: o desconto entra em cada item que se encaixa (item que já tem ajuste fica como está) e dá para tirar do mesmo jeito."
      >
        <ul className="flex flex-col gap-3">
          {draft.discounts.map((t, i) => (
            <DiscountEditor
              key={t.id}
              t={t}
              names={names}
              pick={pick}
              categories={categories}
              disabled={disabled}
              onChange={(next) => set({ discounts: draft.discounts.map((x, j) => (j === i ? next : x)) })}
              onRemove={() => set({ discounts: draft.discounts.filter((_, j) => j !== i) })}
            />
          ))}
        </ul>
        {!draft.discounts.length && <p className="text-sm text-primary-gold/50">Nenhum modelo de desconto.</p>}
        {canEdit && draft.discounts.length < MAX_DISCOUNT_TEMPLATES && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => set({ discounts: [...draft.discounts, { id: newId(), name: "", bps: 1000, categories: [], codes: [], active: true }] })}
            className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-2 text-xs text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
          >
            <LuPlus size={13} /> Novo modelo de desconto
          </button>
        )}
      </Card>

      <Card
        title="Ao vivo"
        icon={<LuRadio size={16} className="text-emerald-300/70" />}
        hint="Opções da aba Ao vivo. As duas começam desligadas."
      >
        <div className="flex flex-col gap-1">
          <Toggle on={draft.cancelNotice} onChange={(cancelNotice) => set({ cancelNotice })} label="Aviso de item cancelado" disabled={disabled} />
          <p className="pl-[50px] text-xs leading-relaxed text-primary-gold/50">
            Ao cancelar um item já lançado, sai um papel &quot;CANCELAR&quot; na impressora do setor que prepara (com o item, a quantidade e o motivo). Item que não imprime não gera aviso.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Toggle on={draft.idleAlert.enabled} onChange={(enabled) => set({ idleAlert: { ...draft.idleAlert, enabled } })} label="Alerta de comanda esquecida" disabled={disabled} />
          <div className="flex flex-wrap items-center gap-2 pl-[50px] text-xs leading-relaxed text-primary-gold/50">
            Destaca a comanda aberta sem pedido novo há
            <MinutesField
              minutes={draft.idleAlert.minutes}
              onChange={(minutes) => set({ idleAlert: { ...draft.idleAlert, minutes } })}
              disabled={disabled || !draft.idleAlert.enabled}
            />
            minutos (de {IDLE_MINUTES.min} a {IDLE_MINUTES.max}). Ajuda a lembrar de cobrar quem já foi embora.
          </div>
        </div>
      </Card>

      <Card
        title="Pagamento"
        icon={<LuWallet size={16} className="text-sky-300/70" />}
        hint="Como as formas de pagamento aparecem no fechamento da conta."
      >
        <div className="flex flex-col gap-1">
          <Toggle on={draft.payByKind} onChange={(payByKind) => set({ payByKind })} label="No fechamento, só o tipo (Dinheiro, Crédito, Débito, Pix)" disabled={disabled} />
          <p className="pl-[50px] text-xs leading-relaxed text-primary-gold/50">
            Em vez de cada forma do Caixa (cada maquininha ou bandeira), quem fecha escolhe só o tipo. No Caixa → Fechar dia, &quot;Levar para o Caixa&quot; traz o total de cada tipo: se o tipo tem uma forma só, ela já vem preenchida; se tem mais de uma, o valor fica em &quot;Separar por forma&quot; para dividir entre elas. Desligada, o fechamento mostra todas as formas, como antes.
          </p>
        </div>
      </Card>

      <Card title="Impressão da conta" hint="Impressora (setor) que imprime a conta para o cliente. A conta pode ser impressa antes de fechar (botão Imprimir conta), para o cliente conferir.">
        <select value={draft.billSector || sectors[0] || ""} disabled={disabled} onChange={(e) => set({ billSector: e.target.value })} aria-label="Setor da conta" className={`${inputCls} w-fit border-primary-gold/25`}>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <Toggle on={draft.printOnClose} onChange={(printOnClose) => set({ printOnClose })} label="Imprimir a conta de novo ao fechar (já com os pagamentos)" disabled={disabled} />
      </Card>

      {canEdit && (
        <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/90 p-2 backdrop-blur">
          {dirty && <span className="mr-auto pl-1 text-xs text-orange-200/85">Alterações não salvas</span>}
          <button type="button" disabled={!dirty || saving} onClick={() => setDraft(base)} className="h-10 cursor-pointer rounded-lg px-3 text-sm text-primary-gold/65 hover:text-primary-gold disabled:opacity-40">
            Desfazer
          </button>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
            className="h-10 cursor-pointer rounded-lg bg-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-40"
          >
            {saving ? "Salvando…" : "Salvar regras"}
          </button>
        </div>
      )}
    </div>
  );
}
