"use client";

/**
 * Cardápio → Organizar → Acompanhamentos: o cadastro central (molhos,
 * sabores, guarnições). Disponível / em falta, renomear, excluir e ordem.
 * Renomear e excluir mudam também os itens que usam (com a conta de quantos).
 * Os nomes que os itens já têm e não estão cadastrados aparecem embaixo, com
 * "Cadastrar todos".
 */
import { useEffect, useMemo, useState } from "react";
import { LuArrowDown, LuArrowUp, LuPencil, LuPlus, LuTrash2, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import * as SideDishRepository from "@/services/repositories/SideDishRepository";
import { cleanSideName, itemsUsingSide, sideNameProblem, unregisteredSides, type SideDish } from "@/utils/sideDishes";

export type SideDishServices = Pick<
  typeof SideDishRepository,
  "subscribeSideDishes" | "createSideDishes" | "setSideDishAvailable" | "swapSideDishOrder" | "renameSideDish" | "deleteSideDish"
>;

type Props = { items: { sideDish?: string[] }[]; closeForms: () => void; onItemsChanged: () => void; services?: SideDishServices };

const nItems = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

export function AvailabilitySwitch({ side, disabled, onToggle }: { side: SideDish; disabled?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={side.available}
      aria-label={`${side.name}: ${side.available ? "disponível" : "em falta"}`}
      disabled={disabled}
      onClick={onToggle}
      className={`flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-2.5 text-xs font-semibold transition-colors disabled:cursor-default disabled:opacity-50 ${
        side.available ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" : "border-orange-300/45 bg-orange-300/10 text-orange-200"
      }`}
    >
      <span className={`relative h-4 w-7 rounded-full transition-colors ${side.available ? "bg-emerald-400/70" : "bg-orange-300/40"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-primary-black transition-all ${side.available ? "left-3.5" : "left-0.5"}`} />
      </span>
      {side.available ? "Disponível" : "Em falta"}
    </button>
  );
}

export default function SideDishesManager({ items, closeForms, onItemsChanged, services = SideDishRepository }: Props) {
  const { subscribeSideDishes, createSideDishes, setSideDishAvailable, swapSideDishOrder, renameSideDish, deleteSideDish } = services;
  const { addAlert } = useAlert();
  const [sides, setSides] = useState<SideDish[] | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      subscribeSideDishes(setSides, (e) => {
        console.error("Erro ao ler os acompanhamentos:", e);
        addAlert("Não foi possível ler os acompanhamentos. As regras do banco já foram publicadas?");
        setSides([]);
      }),
    [addAlert, subscribeSideDishes],
  );

  const list = sides ?? [];
  const missing = useMemo(() => unregisteredSides(items, list), [items, list]);
  const nextOrder = list.reduce((m, s) => Math.max(m, s.order + 1), 0);
  const draftProblem = draft.trim() ? sideNameProblem(draft, list) : null;

  const run = async (what: string, job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      console.error(`Erro ao ${what}:`, e);
      addAlert(`Não foi possível ${what}.`);
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    if (!draft.trim() || draftProblem || busy) return;
    void run("cadastrar", async () => {
      await createSideDishes([draft], nextOrder);
      setDraft("");
    });
  };

  const saveRename = (side: SideDish) => {
    if (!editing) return;
    const name = cleanSideName(editing.name);
    if (name === side.name) return setEditing(null);
    if (sideNameProblem(name, list, side.id)) return;
    void run("renomear", async () => {
      const n = await renameSideDish(side, name);
      setEditing(null);
      if (n) onItemsChanged();
      addAlert(n ? `Renomeado para ${name} e atualizado em ${nItems(n)}.` : `Renomeado para ${name}.`);
    });
  };

  const remove = (side: SideDish) =>
    void run("excluir", async () => {
      const n = await deleteSideDish(side);
      setDeleting(null);
      if (n) onItemsChanged();
      addAlert(n ? `${side.name} excluído e tirado de ${nItems(n)}.` : `${side.name} excluído.`);
    });

  return (
    <div className="flex max-h-[85vh] w-[min(40rem,94vw)] flex-col gap-4 overflow-y-auto rounded-2xl border border-primary-gold/25 bg-primary-black p-5 text-primary-gold">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">Acompanhamentos</h2>
          <p className="text-xs leading-relaxed text-primary-gold/60">
            Molhos, sabores e guarnições escolhidos no item. Em falta: some do cardápio do cliente e fica bloqueado ao lançar o pedido (o PDF continua mostrando
            todos). Também dá para marcar em falta em Pedidos → Ao vivo (Alt+E).
          </p>
        </div>
        <button type="button" onClick={closeForms} aria-label="Fechar" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-primary-gold">
          <LuX size={18} />
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="flex flex-col gap-1"
      >
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={60}
            placeholder="Novo acompanhamento (ex.: Barbecue)"
            aria-label="Nome do novo acompanhamento"
            className="h-10 min-w-0 flex-1 rounded-lg border border-primary-gold/25 bg-secondary-black px-3 text-sm text-primary-gold placeholder:text-primary-gold/35 focus:border-primary-gold/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || !!draftProblem || busy}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105 disabled:cursor-default disabled:opacity-40"
          >
            <LuPlus size={15} /> Adicionar
          </button>
        </div>
        {draftProblem && <span className="text-xs text-orange-300">{draftProblem}</span>}
      </form>

      {sides === null ? (
        <p className="text-sm text-primary-gold/50">Carregando…</p>
      ) : list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/50">Nenhum acompanhamento cadastrado ainda.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((side, i) => {
            const used = itemsUsingSide(items, side.name);
            const isEditing = editing?.id === side.id;
            const renameProblem = isEditing ? sideNameProblem(editing.name, list, side.id) : null;
            return (
              <li key={side.id} className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 ${side.available ? "border-primary-gold/15 bg-secondary-black/50" : "border-orange-300/25 bg-orange-300/[0.04]"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveRename(side);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2"
                    >
                      <input
                        autoFocus
                        value={editing.name}
                        onChange={(e) => setEditing({ id: side.id, name: e.target.value })}
                        onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setEditing(null))}
                        maxLength={60}
                        aria-label={`Novo nome para ${side.name}`}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-primary-gold/40 bg-secondary-black px-2.5 text-sm text-primary-gold focus:outline-none"
                      />
                      <button type="submit" disabled={!!renameProblem || busy} className="h-9 cursor-pointer rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black disabled:opacity-40">
                        Salvar
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="h-9 cursor-pointer px-2 text-xs text-primary-gold/60 hover:text-primary-gold">
                        Cancelar
                      </button>
                    </form>
                  ) : (
                    <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${side.available ? "" : "text-primary-gold/60"}`}>
                      {side.name} <span className="font-normal text-primary-gold/40">· {used ? `em ${nItems(used)}` : "nenhum item usa"}</span>
                    </span>
                  )}
                  {!isEditing && (
                    <>
                      <AvailabilitySwitch side={side} disabled={busy} onToggle={() => void run("mudar a disponibilidade", () => setSideDishAvailable(side.id, !side.available))} />
                      <div className="flex items-center">
                        <button type="button" aria-label={`Subir ${side.name}`} disabled={i === 0 || busy} onClick={() => void run("mudar a ordem", () => swapSideDishOrder(side, list[i - 1]))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-primary-gold disabled:cursor-default disabled:opacity-25">
                          <LuArrowUp size={15} />
                        </button>
                        <button type="button" aria-label={`Descer ${side.name}`} disabled={i === list.length - 1 || busy} onClick={() => void run("mudar a ordem", () => swapSideDishOrder(side, list[i + 1]))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-primary-gold disabled:cursor-default disabled:opacity-25">
                          <LuArrowDown size={15} />
                        </button>
                        <button type="button" aria-label={`Renomear ${side.name}`} onClick={() => (setDeleting(null), setEditing({ id: side.id, name: side.name }))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-primary-gold">
                          <LuPencil size={14} />
                        </button>
                        <button type="button" aria-label={`Excluir ${side.name}`} onClick={() => (setEditing(null), setDeleting(deleting === side.id ? null : side.id))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-invalid-color">
                          <LuTrash2 size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {isEditing && (
                  <span className={`text-xs ${renameProblem ? "text-orange-300" : "text-primary-gold/55"}`}>
                    {renameProblem ?? (used ? `Muda também em ${nItems(used)} do cardápio.` : "Nenhum item usa este acompanhamento.")}
                  </span>
                )}
                {deleting === side.id && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-invalid-color/30 bg-invalid-color/[0.06] px-3 py-2 text-xs text-primary-gold/80">
                    <span className="flex-1">{used ? `Excluir ${side.name}? Sai também de ${nItems(used)} do cardápio.` : `Excluir ${side.name}?`}</span>
                    <button type="button" onClick={() => setDeleting(null)} className="h-8 cursor-pointer px-2 text-primary-gold/60 hover:text-primary-gold">
                      Cancelar
                    </button>
                    <button type="button" autoFocus disabled={busy} onClick={() => remove(side)} className="h-8 cursor-pointer rounded-lg bg-invalid-color px-3 font-semibold text-primary-black disabled:opacity-40">
                      Excluir
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {missing.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-sky-400/25 bg-sky-400/[0.05] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-sky-100">Encontrados nos itens, sem cadastro</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run("cadastrar", () => createSideDishes(missing.map((m) => m.name), nextOrder))}
              className="h-8 cursor-pointer rounded-lg border border-sky-300/40 px-3 text-xs font-semibold text-sky-100 hover:border-sky-200 disabled:opacity-40"
            >
              Cadastrar todos ({missing.length})
            </button>
          </div>
          <p className="text-xs text-sky-100/70">Sem cadastro não dá para marcar em falta. Cadastrar não muda nada nos itens.</p>
          <div className="flex flex-wrap gap-1.5">
            {missing.map((m) => (
              <span key={m.name} className="rounded-full border border-sky-300/25 px-2.5 py-0.5 text-xs text-sky-100/85">
                {m.name} <span className="text-sky-100/50">· {nItems(m.count)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
