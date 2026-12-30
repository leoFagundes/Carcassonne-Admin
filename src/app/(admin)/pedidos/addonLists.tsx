"use client";

/**
 * Pedidos → Cardápio de vendas → Opções dos extras: listas (ex.: Molhos) que o
 * garçom escolhe ao pôr um extra. Cadastra uma vez e liga aos extras: aqui, pelo
 * nome (todos os itens de uma vez), ou em cada extra, no item. As listas têm o
 * botão de salvar delas; ligar aos itens entra no "Salvar tudo" dos itens.
 */
import { useMemo, useState } from "react";
import { LuCheck, LuPlus, LuTrash2 } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { addonNames } from "@/pedidos/addons";
import { newSaleId, type MenuSale } from "@/pedidos/catalog";
import { cleanAddonOptions, MAX_ADDON_LISTS, MAX_ADDON_OPTIONS, type AddonList } from "@/pedidos/config";
import ChoicesInput from "./choicesInput";
import { inputClass } from "./saleInputs";

type Props = {
  /** O que está salvo. */
  lists: AddonList[];
  /** Itens com os dados de venda (com as mudanças ainda não salvas). */
  items: { id: string; sale: MenuSale | null }[];
  /** Nomes para sugerir (acompanhamentos do cardápio). */
  suggestions: string[];
  canEdit: boolean;
  onSave: (lists: AddonList[]) => Promise<void>;
  /** Liga ou desliga a lista em todos os extras com esse nome. */
  onLink: (label: string, list: AddonList, on: boolean) => void;
};

const same = (a: AddonList[], b: AddonList[]) => JSON.stringify(a) === JSON.stringify(b);

export default function AddonLists({ lists: saved, items, suggestions, canEdit, onSave, onLink }: Props) {
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<AddonList[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const lists = draft ?? saved;
  const dirty = draft !== null && !same(draft, saved);
  const edit = (id: string, patch: Partial<AddonList>) => setDraft(lists.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const incomplete = lists.some((l) => !l.name.trim() || !l.options.length);

  function add() {
    const list: AddonList = { id: newSaleId(), name: lists.length ? "" : "Molhos", options: [] };
    setDraft([...lists, list]);
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-addon-list="${list.id}"]`)?.focus(), 0);
  }

  async function save() {
    if (!draft || saving) return;
    if (incomplete) return addAlert("Cada lista precisa de um nome e de pelo menos uma opção.");
    setSaving(true);
    try {
      await onSave(draft.map((l) => ({ ...l, name: l.name.trim() })));
      setDraft(null);
      addAlert("Opções dos extras salvas.");
    } catch (e) {
      console.error("Erro ao salvar as opções dos extras:", e);
      addAlert("Não deu para salvar as opções. Confira a internet e a permissão (Cardápio de vendas).");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="opcoes-extras" className="flex flex-col gap-2 border-t border-primary-gold/10 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <h3 id="opcoes-extras" className="text-sm font-semibold text-primary-gold/85">
            Opções dos extras
          </h3>
          <p className="text-[11px] leading-relaxed text-primary-gold/60">
            Listas para escolher ao pôr um extra (ex.: Molhos, no extra &ldquo;Molho extra&rdquo;). Cada opção escolhida cobra o preço do extra. Opção com o mesmo nome de um acompanhamento fica em falta junto com ele.
          </p>
        </div>
        {canEdit && lists.length < MAX_ADDON_LISTS && (
          <button type="button" onClick={add} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/80 transition-colors hover:bg-primary-gold/10">
            <LuPlus size={13} /> Nova lista
          </button>
        )}
      </div>

      {lists.length === 0 && <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-4 text-center text-xs text-primary-gold/65">Nenhuma lista. Sem lista, o extra só tem o campo para escrever o detalhe.</p>}

      {lists.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {lists.map((l) => {
            const kept = saved.find((s) => s.id === l.id);
            return (
              <li key={l.id} className="flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <input
                    data-addon-list={l.id}
                    value={l.name}
                    onChange={(e) => edit(l.id, { name: e.target.value.slice(0, 40) })}
                    disabled={!canEdit || saving}
                    placeholder="Nome da lista (ex.: Molhos)"
                    aria-label="Nome da lista"
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  {canEdit &&
                    (confirmDelete === l.id ? (
                      <span className="flex items-center gap-1 text-xs">
                        <button type="button" onClick={() => (setDraft(lists.filter((x) => x.id !== l.id)), setConfirmDelete(null))} className="cursor-pointer rounded-lg bg-invalid-color/15 px-2 py-1 font-semibold text-invalid-color">
                          Excluir
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="cursor-pointer px-1.5 py-1 text-primary-gold/70 hover:text-primary-gold">
                          Não
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirmDelete(l.id)} aria-label={`Excluir a lista ${l.name || "sem nome"}`} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:text-invalid-color">
                        <LuTrash2 size={14} />
                      </button>
                    ))}
                </div>
                <ChoicesInput
                  choices={l.options}
                  onChange={(options) => edit(l.id, { options })}
                  clean={cleanAddonOptions}
                  max={MAX_ADDON_OPTIONS}
                  disabled={!canEdit || saving}
                  owner={l.name || "lista sem nome"}
                  placeholder="ex.: Barbecue (Enter)"
                  suggestions={suggestions}
                />
                {kept ? <Links list={kept} items={items} canEdit={canEdit} onLink={onLink} /> : <p className="text-[11px] text-primary-gold/60">Depois de salvar a lista, dá para ligar aos extras.</p>}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && dirty && (
        <div className="flex flex-wrap items-center gap-2 px-1">
          <button type="button" onClick={() => void save()} disabled={saving} className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-60">
            {saving ? "Salvando…" : "Salvar opções"}
          </button>
          <button type="button" onClick={() => setDraft(null)} disabled={saving} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/70 hover:text-primary-gold disabled:opacity-40">
            Descartar mudanças
          </button>
        </div>
      )}
    </section>
  );
}

/** Os extras do cardápio pelo nome: tocar liga (ou desliga) a lista em todos os itens que têm esse extra. */
function Links({ list, items, canEdit, onLink }: { list: AddonList; items: Props["items"]; canEdit: boolean; onLink: Props["onLink"] }) {
  const names = useMemo(() => addonNames(items, list.id), [items, list.id]);
  const [all, setAll] = useState(false);
  if (!names.length) return <p className="text-[11px] text-primary-gold/60">Nenhum item do cardápio tem extra ainda. O extra se cria no próprio item.</p>;
  // Ligados primeiro; os outros ficam atrás do "mais"
  const sorted = [...names].sort((a, b) => Number(b.linked > 0) - Number(a.linked > 0));
  const shown = all ? sorted : sorted.slice(0, 6);
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-primary-gold/10 pt-2">
      <span className="text-[11px] text-primary-gold/65">Usar nos extras:</span>
      {shown.map((n) => {
        const on = n.linked === n.items;
        return (
          <button
            key={n.label}
            type="button"
            disabled={!canEdit}
            aria-pressed={on}
            onClick={() => onLink(n.label, list, !on)}
            title={on ? "Desligar desta lista" : `Ligar em ${n.items === 1 ? "1 item" : `${n.items} itens`}`}
            className={`flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors disabled:cursor-default ${
              on ? "border-primary-gold/70 bg-primary-gold/15 font-semibold text-primary-gold" : n.linked ? "border-primary-gold/45 text-primary-gold/85" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/45"
            }`}
          >
            {on && <LuCheck size={12} strokeWidth={3} aria-hidden />}
            {n.label}
            <span className="font-normal opacity-70 tabular-nums">{n.linked && !on ? `${n.linked} de ${n.items}` : n.items}</span>
          </button>
        );
      })}
      {names.length > 6 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="min-h-8 cursor-pointer px-1.5 text-xs text-primary-gold/65 underline-offset-2 hover:text-primary-gold hover:underline">
          {all ? "menos" : `mais ${names.length - 6}`}
        </button>
      )}
    </div>
  );
}
