"use client";

/**
 * Extras de um item (detalhes do item no Lançar): cada toque põe mais um; o −
 * tira. Extra com lista de opções (Cardápio de vendas → Opções dos extras, ex.:
 * molhos) mostra as opções para tocar; "Outro" é para o que não está na lista,
 * escrito no detalhe. O campo de detalhe vale para qualquer extra marcado.
 */
import { useRef } from "react";
import { LuMinus, LuPlus } from "react-icons/lu";
import { MAX_ADDON_QTY, pickedQty, setAddonQty, type Addon, type LaunchAddon } from "@/pedidos/addons";
import { MAX_ADDON_NOTE } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";

type Props = {
  offered: LaunchAddon[];
  picked: Addon[];
  note: string;
  onChange: (picked: Addon[]) => void;
  onNote: (note: string) => void;
  /** Enter no campo de detalhe. */
  onEnter: (e: React.KeyboardEvent) => void;
};

/** Um extra (ou uma opção dele): tocar põe mais um; marcado, mostra quantos e o −. */
function Pick({ name, spoken, qty, out, price, onSet }: { name: string; spoken: string; qty: number; out?: boolean; price?: number; onSet: (qty: number) => void }) {
  const on = qty > 0;
  const dead = !!out && !on;
  return (
    <div
      className={`flex min-h-12 items-stretch overflow-hidden rounded-xl border text-sm transition-colors ${
        on ? (out ? "border-orange-300 bg-orange-300/10 text-orange-200" : "border-primary-gold/70 bg-primary-gold/10 text-primary-gold") : "border-primary-gold/20 text-primary-gold/85 hover:border-primary-gold/50"
      } ${dead ? "opacity-40" : ""}`}
    >
      <button
        type="button"
        disabled={!!out || qty >= MAX_ADDON_QTY}
        onClick={() => onSet(qty + 1)}
        aria-label={`${spoken}${out ? ": em falta" : on ? `: ${qty}, pôr mais um` : ""}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2.5 py-2 text-left leading-snug disabled:cursor-default"
      >
        <span
          aria-hidden
          className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border px-1 text-[13px] font-bold tabular-nums ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/40 text-primary-gold/70"}`}
        >
          {on ? qty : <LuPlus size={13} />}
        </span>
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {name}
          {out && <span className="block text-[13px] font-semibold text-orange-300">em falta</span>}
        </span>
        {price !== undefined && <span className="shrink-0 text-primary-gold/80 tabular-nums">+ {formatBRL(price)}</span>}
      </button>
      {on && (
        <button type="button" onClick={() => onSet(qty - 1)} aria-label={qty > 1 ? `Um ${spoken} a menos` : `Tirar ${spoken}`} className="flex w-10 shrink-0 cursor-pointer items-center justify-center border-l border-primary-gold/20 hover:bg-primary-gold/10">
          <LuMinus size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

export default function AddonPicker({ offered, picked, note, onChange, onNote, onEnter }: Props) {
  const detail = useRef<HTMLInputElement>(null);
  // Marcado antes e que saiu da lista: continua visível, para poder tirar
  const gone = (a: LaunchAddon) => picked.filter((p) => p.id === a.id && p.choice && !a.choices?.includes(p.choice)).map((p) => p.choice as string);
  return (
    <div className="flex flex-col gap-2.5">
      {offered.map((a) => {
        const set = (choice?: string) => (qty: number) => onChange(setAddonQty(picked, a, qty, choice));
        const old = gone(a);
        if (!a.choices?.length && !old.length) return <Pick key={a.id} name={a.label} spoken={a.label} qty={pickedQty(picked, a.id)} price={a.priceCents} onSet={set()} />;
        return (
          <div key={a.id} role="group" aria-label={a.label} className="flex flex-col gap-2 py-1">
            <div className="flex items-baseline justify-between gap-2 px-0.5 text-sm">
              <span className="font-semibold text-primary-gold/90">{a.label}</span>
              <span className="text-primary-gold/80 tabular-nums">+ {formatBRL(a.priceCents)} cada</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[...(a.choices ?? []), ...old].map((c) => (
                <Pick key={c} name={c} spoken={`${a.label}: ${c}`} qty={pickedQty(picked, a.id, c)} out={a.choicesOut?.includes(c)} onSet={set(c)} />
              ))}
              <Pick
                name="Outro"
                spoken={`${a.label}: outro, escrever qual`}
                qty={pickedQty(picked, a.id)}
                onSet={(qty) => {
                  set()(qty);
                  // Fora da lista: o detalhe diz qual é
                  if (qty === 1 && !note) requestAnimationFrame(() => detail.current?.focus());
                }}
              />
            </div>
          </div>
        );
      })}
      {picked.length > 0 && (
        <input
          ref={detail}
          value={note}
          onChange={(e) => onNote(e.target.value.slice(0, MAX_ADDON_NOTE))}
          onKeyDown={onEnter}
          enterKeyHint="done"
          maxLength={MAX_ADDON_NOTE}
          placeholder="Detalhe do extra (ex.: molho à parte)"
          aria-label="Detalhe do extra"
          className="h-12 w-full rounded-xl border border-primary-gold/25 bg-primary-black/60 px-3 text-base text-primary-gold outline-none placeholder:text-primary-gold/55 focus:border-primary-gold sm:text-sm"
        />
      )}
    </div>
  );
}
