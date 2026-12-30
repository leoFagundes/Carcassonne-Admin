"use client";

import { useState } from "react";
import { LuCheck, LuChevronRight, LuPencil, LuPlus, LuTrash2, LuX } from "react-icons/lu";
import { parseAmountExpr } from "@/caixa/amounts";
import { amountToInput } from "@/caixa/amounts";
import { editStaffCharge, staffChargesTotal } from "@/caixa/staffCharges";
import type { CashStaff, CashStaffCharge } from "@/caixa/types";
import { brl, InfoTip } from "./cashShared";
import StaffChargeDetail from "./staffChargeDetail";

const fieldCls =
  "min-w-0 rounded-lg border border-primary-gold/20 bg-primary-black/70 px-2.5 py-2 text-sm text-primary-gold outline-none transition-colors placeholder:text-primary-gold/25 focus:border-primary-gold/60";

/**
 * Consumo da equipe do dia (Fechar o dia): quem consumiu e quanto. Não entra no
 * total do dia (não entrou dinheiro); sai do repique da pessoa no fim do mês.
 * Teclado: escolhe a pessoa, Tab, valor e Enter adiciona (volta para a pessoa).
 */
export default function StaffChargesSection({
  charges,
  onChange,
  staff,
  readOnly,
  date,
}: {
  /** Dia do caixa (para abrir as contas de Pedidos antigas, sem o dia gravado). */
  date?: string;
  charges: CashStaffCharge[];
  onChange: (list: CashStaffCharge[]) => void;
  staff: CashStaff[];
  readOnly: boolean;
}) {
  const [who, setWho] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<CashStaffCharge | null>(null);
  // Corrigir um consumo já lançado (pessoa e valor), na própria linha
  const [editing, setEditing] = useState<{ id: string; who: string; value: string; error: string } | null>(null);
  const startEdit = (c: CashStaffCharge) => setEditing({ id: c.id, who: c.staffId, value: amountToInput(c.cents), error: "" });
  const saveEdit = () => {
    if (!editing) return;
    const charge = charges.find((c) => c.id === editing.id);
    if (!charge) return setEditing(null);
    const person = staff.find((p) => p.id === editing.who);
    const cents = parseAmountExpr(editing.value);
    if (!cents) return setEditing({ ...editing, error: "Informe o valor." });
    const name = person?.name ?? charge.name;
    onChange(charges.map((c) => (c.id === charge.id ? editStaffCharge(c, { staffId: editing.who, name, cents }) : c)));
    setEditing(null);
  };
  const people = staff.filter((p) => p.active);
  const total = staffChargesTotal(charges);

  const add = () => {
    const person = people.find((p) => p.id === who);
    if (!person) return setError("Escolha a pessoa.");
    const cents = parseAmountExpr(value);
    if (!cents) return setError("Informe o valor.");
    onChange([...charges, { id: `c${Date.now().toString(36)}${charges.length}`, staffId: person.id, name: person.name, cents }]);
    setValue("");
    setError("");
    document.getElementById("staff-charge-who")?.focus();
  };

  if (readOnly && !charges.length) return null;

  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5" aria-labelledby="staff-charges-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id="staff-charges-title" className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
          Consumo da equipe
          <InfoTip text="O que alguém da equipe consumiu e vai ser descontado do repique dele no fim do mês. Não entra no total do dia, porque não entrou dinheiro. A aba Repique mostra quanto cada um recebe com o consumo descontado." />
        </span>
        {total > 0 && <span className="text-xs tabular-nums text-primary-gold/70">Total {brl(total)}</span>}
      </div>

      {charges.length > 0 && (
        <ul className="flex flex-col divide-y divide-primary-gold/[0.07] rounded-xl border border-primary-gold/10">
          {charges.map((c) =>
            editing?.id === c.id ? (
              <li key={c.id} className="flex flex-col gap-1.5 bg-primary-gold/[0.04] px-3 py-2">
                <form
                  className="grid grid-cols-[minmax(0,1fr)_7rem_auto_auto] items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                >
                  <select
                    autoFocus
                    value={editing.who}
                    onChange={(e) => setEditing({ ...editing, who: e.target.value })}
                    aria-label="Quem consumiu"
                    className={fieldCls}
                  >
                    {!people.some((p) => p.id === c.staffId) && <option value={c.staffId}>{c.name}</option>}
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={editing.value}
                    onChange={(e) => setEditing({ ...editing, value: e.target.value, error: "" })}
                    inputMode="decimal"
                    aria-label="Valor"
                    className={`${fieldCls} text-right tabular-nums`}
                  />
                  <button type="submit" aria-label="Salvar a correção" className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary-gold/40 text-primary-gold hover:bg-primary-gold/10 cursor-pointer">
                    <LuCheck size={15} />
                  </button>
                  <button type="button" onClick={() => setEditing(null)} aria-label="Cancelar a correção" className="flex h-9 w-9 items-center justify-center rounded-lg text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                    <LuX size={15} />
                  </button>
                </form>
                {editing.error ? (
                  <span role="alert" className="text-[11px] text-invalid-color">{editing.error}</span>
                ) : (
                  <span className="text-[11px] text-primary-gold/45">
                    Enter salva, Esc cancela.{c.from?.length ? " As contas de Pedidos continuam guardadas, com o valor original." : ""}
                  </span>
                )}
              </li>
            ) : (
            <li key={c.id} className="flex items-center gap-2 px-1.5 py-1 text-sm">
              {c.from?.length ? (
                <button
                  type="button"
                  onClick={() => setOpen(c)}
                  title="Ver o que foi consumido"
                  className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-primary-gold/[0.06] cursor-pointer"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-primary-gold/90">{c.name}</span>
                    <span className="text-[11px] text-primary-gold/45 group-hover:text-primary-gold/70">
                      Pedidos · {c.from.length} {c.from.length === 1 ? "conta" : "contas"}
                      {c.originalCents ? ` · corrigido (era ${brl(c.originalCents)})` : ""} · ver o que foi consumido
                    </span>
                  </span>
                  <span className="tabular-nums font-semibold text-primary-gold">{brl(c.cents)}</span>
                  <LuChevronRight size={14} aria-hidden className="text-primary-gold/40 group-hover:text-primary-gold" />
                </button>
              ) : (
                <span className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-primary-gold/90">{c.name}</span>
                    <span className="text-[11px] text-primary-gold/35">lançado à mão</span>
                  </span>
                  <span className="tabular-nums font-semibold text-primary-gold">{brl(c.cents)}</span>
                </span>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => startEdit(c)}
                  aria-label={`Corrigir o consumo de ${brl(c.cents)} de ${c.name}`}
                  title="Corrigir pessoa ou valor"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-primary-gold/50 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer"
                >
                  <LuPencil size={13} />
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onChange(charges.filter((x) => x.id !== c.id))}
                  aria-label={`Tirar o consumo de ${brl(c.cents)} de ${c.name}`}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-primary-gold/50 hover:bg-invalid-color/10 hover:text-invalid-color cursor-pointer"
                >
                  <LuTrash2 size={13} />
                </button>
              )}
            </li>
            ),
          )}
        </ul>
      )}

      {!readOnly &&
        (people.length === 0 ? (
          <p className="text-xs text-primary-gold/45">Nenhuma pessoa na equipe. A equipe é cadastrada em Configurações.</p>
        ) : (
          <form
            className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[10px] text-primary-gold/45">Quem consumiu</span>
              <select id="staff-charge-who" value={who} onChange={(e) => setWho(e.target.value)} className={`${fieldCls} h-[38px]`}>
                <option value="">Escolha…</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-primary-gold/45">Valor</span>
              <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="0,00" className={`${fieldCls} h-[38px] text-right tabular-nums`} />
            </label>
            <button
              type="submit"
              className="flex h-[38px] items-center gap-1 rounded-lg border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold/85 hover:border-primary-gold/60 hover:text-primary-gold cursor-pointer"
            >
              <LuPlus size={13} /> Adicionar
            </button>
          </form>
        ))}
      {error && (
        <span role="alert" className="text-[11px] text-invalid-color">
          {error}
        </span>
      )}
      {charges.length > 0 && <p className="text-[11px] text-primary-gold/45">Fora do total do dia: sai do repique de cada um no fim do mês.</p>}
      {open && <StaffChargeDetail title={`Consumo de ${open.name}`} entries={[{ charge: open, date }]} onClose={() => setOpen(null)} />}
    </section>
  );
}
