"use client";

/**
 * Pedidos → Cardápio de vendas → Outros: o que se vende sem estar no
 * cardápio do cliente (embalagem, dose extra, taxa da rolha). Cada um tem
 * código, preço e impressora; ligado e sem problema, aparece para o garçom na
 * categoria "Outros". Tudo fica num documento só (pedidosConfig/extras).
 * Opções (ex.: refrigerante lata: Coca, Guaraná): com 2 ou mais, o garçom escolhe
 * uma ao lançar e ela sai no papel. No campo de opção, Enter acrescenta e
 * Backspace (vazio) tira a última; nos outros campos, Enter salva e Esc desfaz.
 */
import { useEffect, useState } from "react";
import { LuPlus, LuTrash2, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { newSaleId } from "@/pedidos/catalog";
import { NO_PRINT, type PedidosConfig } from "@/pedidos/config";
import { cleanChoices, extraProblems, MAX_EXTRA_CHOICES, MAX_EXTRAS, type InternalItem } from "@/pedidos/extras";
import { INTERNAL_CATEGORY } from "@/pedidos/orders";
import type { saveExtras, subscribeExtras } from "@/services/repositories/SaleCatalogRepository";
import { CodeInput, inputClass, MoneyInput } from "./saleInputs";

export type ExtrasServices = { subscribeExtras: typeof subscribeExtras; saveExtras: typeof saveExtras };

type Props = {
  services: ExtrasServices;
  config: PedidosConfig;
  /** Códigos do cardápio de vendas (com o que ainda não foi salvo). */
  usage: Map<number, string[]>;
  canEdit: boolean;
};

const same = (a: InternalItem[], b: InternalItem[]) => JSON.stringify(a) === JSON.stringify(b);

/** Opções do item: etiquetas com "x" e um campo para acrescentar. */
function ChoicesInput({ item, disabled, onChange }: { item: InternalItem; disabled: boolean; onChange: (choices: string[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const next = cleanChoices([...item.choices, text]);
    if (next.length !== item.choices.length) onChange(next);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-primary-gold/50">Opções:</span>
      {item.choices.map((c) => (
        <span key={c} className="flex items-center gap-0.5 rounded-full border border-primary-gold/25 py-0.5 pl-2.5 pr-1 text-xs text-primary-gold/85">
          {c}
          {!disabled && (
            <button type="button" onClick={() => onChange(item.choices.filter((x) => x !== c))} aria-label={`Tirar a opção ${c}`} className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-primary-gold/45 hover:text-invalid-color">
              <LuX size={11} />
            </button>
          )}
        </span>
      ))}
      {!disabled && item.choices.length < MAX_EXTRA_CHOICES && (
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 40))}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              e.stopPropagation();
              add();
            } else if (e.key === "Backspace" && !text && item.choices.length) {
              onChange(item.choices.slice(0, -1));
            }
          }}
          onBlur={() => text.trim() && add()}
          placeholder={item.choices.length ? "outra opção" : "ex.: Coca (Enter)"}
          aria-label={`Acrescentar opção em ${item.name || "item sem nome"}`}
          className="h-7 w-32 rounded-full border border-dashed border-primary-gold/25 bg-transparent px-2.5 text-base text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold sm:text-xs"
        />
      )}
      {item.choices.length === 1 && <span className="text-[11px] text-orange-200/80">Uma opção só não é escolha: acrescente outra.</span>}
      {item.choices.length === 0 && !disabled && <span className="text-[11px] text-primary-gold/35">(sem opções: lança direto)</span>}
    </div>
  );
}

export default function InternalItems({ services, config, usage, canEdit }: Props) {
  const { addAlert } = useAlert();
  const [saved, setSaved] = useState<InternalItem[] | null>(null);
  const [draft, setDraft] = useState<InternalItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(
    () =>
      services.subscribeExtras(
        (items) => {
          setFailed(false);
          setSaved(items);
        },
        (e) => {
          console.error("Erro ao ler os itens internos:", e);
          setFailed(true);
        },
      ),
    [services],
  );

  const list = draft ?? saved ?? [];
  const dirty = draft !== null && saved !== null && !same(draft, saved);
  const edit = (id: string, patch: Partial<InternalItem>) => setDraft(list.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  function add() {
    if (list.length >= MAX_EXTRAS) return addAlert(`No máximo ${MAX_EXTRAS} itens em Outros.`);
    const item: InternalItem = { id: newSaleId(), name: "", code: null, priceCents: null, sector: NO_PRINT, active: true, choices: [] };
    setDraft([...list, item]);
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-extra-name="${item.id}"]`)?.focus(), 0);
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await services.saveExtras(draft.filter((x) => x.name || x.code !== null || x.priceCents !== null));
      setDraft(null);
      addAlert("Outros salvos.");
    } catch (e) {
      console.error("Erro ao salvar os itens internos:", e);
      addAlert("Não deu para salvar os Outros. Confira a internet e a permissão (Cardápio de vendas).");
    } finally {
      setSaving(false);
    }
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    }
    if (e.key === "Escape" && dirty) {
      e.preventDefault();
      setDraft(null);
    }
  };

  return (
    <section aria-labelledby="itens-internos" className="flex flex-col gap-2 border-t border-primary-gold/10 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="flex flex-col gap-0.5">
          <h3 id="itens-internos" className="text-sm font-semibold text-primary-gold/85">
            Outros
          </h3>
          <p className="text-[11px] leading-relaxed text-primary-gold/45">
            Vendidos sem estar no cardápio do cliente (embalagem, dose extra, taxa da rolha). Ligados e completos, aparecem para o garçom na categoria &ldquo;{INTERNAL_CATEGORY}&rdquo;. O código não pode ser um que o cardápio já usa.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={add}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/80 transition-colors hover:bg-primary-gold/10"
          >
            <LuPlus size={13} /> Novo item
          </button>
        )}
      </div>

      {failed && <p className="px-1 text-xs text-orange-300/90">Não deu para ler os Outros.</p>}
      {saved === null && !failed && <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />}
      {saved !== null && list.length === 0 && (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-4 text-center text-xs text-primary-gold/50">Nenhum item em Outros.</p>
      )}

      {list.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {list.map((x) => {
            const problems = extraProblems(x, list, config, usage);
            const state = !x.active ? { label: "Desligado", cls: "text-primary-gold/45" } : problems.length ? { label: "Parado", cls: "text-orange-300" } : { label: "Pronto", cls: "text-emerald-300" };
            return (
              <li key={x.id} className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3 py-2.5">
                <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
                  <input
                    data-extra-name={x.id}
                    value={x.name}
                    onChange={(e) => edit(x.id, { name: e.target.value.slice(0, 60) })}
                    onKeyDown={onEnter}
                    disabled={!canEdit || saving}
                    placeholder="Nome (ex.: Embalagem)"
                    aria-label="Nome do item"
                    className={`${inputClass} col-span-2 min-w-0 sm:min-w-[10rem] sm:flex-1`}
                  />
                  <CodeInput value={x.code} onChange={(code) => edit(x.id, { code })} onKeyDown={onEnter} disabled={!canEdit || saving} placeholder="Código" aria-label={`Código de ${x.name || "item sem nome"}`} invalid={problems.some((p) => p.startsWith("O código"))} className="!w-full sm:!w-20" />
                  <MoneyInput value={x.priceCents} onChange={(priceCents) => edit(x.id, { priceCents })} onKeyDown={onEnter} disabled={!canEdit || saving} placeholder="Preço" aria-label={`Preço de ${x.name || "item sem nome"}`} className="w-full sm:w-28 [&>input]:w-full" />
                  <select
                    value={x.sector ?? ""}
                    onChange={(e) => edit(x.id, { sector: e.target.value || null })}
                    disabled={!canEdit || saving}
                    aria-label={`Impressora de ${x.name || "item sem nome"}`}
                    className={`${inputClass} col-span-2 sm:col-span-1`}
                  >
                    {!x.sector && <option value="">Impressora…</option>}
                    {x.sector && x.sector !== NO_PRINT && !config.sectors.includes(x.sector) && <option value={x.sector}>{x.sector} (não existe mais)</option>}
                    {config.sectors.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                    <option value={NO_PRINT}>Não imprimir</option>
                  </select>
                  <span className="col-span-2 flex items-center justify-between gap-2 sm:contents">
                  <label className="flex min-h-9 cursor-pointer items-center gap-1.5 text-xs text-primary-gold/70">
                    <input type="checkbox" checked={x.active} onChange={(e) => edit(x.id, { active: e.target.checked })} disabled={!canEdit || saving} className="h-4 w-4 accent-primary-gold" />
                    Ligado
                  </label>
                  {canEdit &&
                    (confirmDelete === x.id ? (
                      <span className="flex items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => (setDraft(list.filter((y) => y.id !== x.id)), setConfirmDelete(null))}
                          className="cursor-pointer rounded-lg bg-invalid-color/15 px-2 py-1 font-semibold text-invalid-color"
                        >
                          Excluir
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="cursor-pointer px-1.5 py-1 text-primary-gold/55 hover:text-primary-gold">
                          Não
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(x.id)}
                        aria-label={`Excluir ${x.name || "item sem nome"}`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/40 hover:text-invalid-color"
                      >
                        <LuTrash2 size={14} />
                      </button>
                    ))}
                  </span>
                </div>
                <ChoicesInput item={x} disabled={!canEdit || saving} onChange={(choices) => edit(x.id, { choices })} />
                <p className="flex flex-wrap gap-x-2 text-[11px]">
                  <span className={`font-semibold ${state.cls}`}>{state.label}</span>
                  {x.active && problems.length > 0 && <span className="text-orange-300/80">{problems.join(" ")}</span>}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && dirty && (
        <div className="flex flex-wrap items-center gap-2 px-1">
          <button type="button" onClick={() => void save()} disabled={saving} className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-60">
            {saving ? "Salvando…" : "Salvar Outros"} <span className="font-normal opacity-60">Enter</span>
          </button>
          <button type="button" onClick={() => setDraft(null)} disabled={saving} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/55 hover:text-primary-gold disabled:opacity-40">
            Descartar mudanças <span className="opacity-60">Esc</span>
          </button>
        </div>
      )}
    </section>
  );
}
