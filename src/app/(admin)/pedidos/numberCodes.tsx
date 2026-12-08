"use client";

/**
 * Faixa de códigos de uma seção do cardápio de vendas ("Snacks: 1 a 20").
 * A faixa fica reservada para a seção: os itens dela recebem os primeiros
 * códigos, em sequência, na ordem da lista; o que for de outra seção ou combo
 * e estiver dentro da faixa fica sem código e indisponível (a lista aparece
 * antes de confirmar); item que entrar depois na seção pega o próximo livre.
 * Vai como alteração não salva: confere e usa Salvar tudo.
 * Teclado: Enter confirma; Esc fecha.
 */
import { useState } from "react";
import { LuListOrdered } from "react-icons/lu";
import { MAX_CODE } from "@/pedidos/catalog";
import type { CodeRange } from "@/pedidos/config";
import { inputClass } from "./saleInputs";

type Props = {
  category: string;
  /** Códigos que a seção precisa (cada tamanho/variação tem o seu). */
  total: number;
  /** Itens da seção (com dados de venda). */
  itemCount: number;
  /** Itens da seção ainda sem dados de venda (pegam código ao configurar). */
  unconfigured?: number;
  /** Primeiro código sugerido (sem faixa ainda). */
  suggest: number;
  /** Faixa já reservada (ou ainda não salva). */
  range: CodeRange | null;
  /** Outra seção cuja faixa cruza esta, ou null. */
  conflict: (start: number, end: number) => string | null;
  /** Quem perderia o código com essa faixa (outras seções e combos). */
  preview: (start: number, end: number) => string[];
  onApply: (start: number, end: number) => void;
};

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 5);

export default function NumberCodes({ category, total, itemCount, unconfigured = 0, suggest, range, conflict, preview, onApply }: Props) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  // Sem faixa salva, o fim acompanha o começo até alguém mexer nele
  const [endTouched, setEndTouched] = useState(false);

  const s = Number(start);
  const lastNeeded = s + total - 1;
  const endText = endTouched ? end : start ? String(Math.max(lastNeeded, s)) : "";
  const e = Number(endText);
  const problem =
    !/^\d{1,5}$/.test(start) || s < 1
      ? "Informe o primeiro código."
      : !endText || e < s
        ? "Informe o último código (igual ou maior que o primeiro)."
        : e > MAX_CODE
          ? `O último código vai até ${MAX_CODE}.`
          : e < lastNeeded
            ? `Do ${s} ao ${e} cabem ${e - s + 1}; ${category} precisa de ${total}.`
            : conflict(s, e)
              ? `Cruza a faixa de ${conflict(s, e)}.`
              : null;
  const lost = problem ? [] : preview(s, e);

  const apply = () => {
    if (problem) return;
    onApply(s, e);
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        disabled={!total && !range}
        onClick={() => {
          setStart(String(range?.start ?? suggest));
          setEnd(range ? String(range.end) : "");
          setEndTouched(!!range);
          setOpen(true);
        }}
        title={range ? "Mudar a faixa de códigos da seção" : "Reservar uma faixa de códigos para a seção"}
        className="flex cursor-pointer items-center gap-1 rounded-md border border-primary-gold/20 px-2 py-0.5 text-[11px] text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-40"
      >
        <LuListOrdered size={12} /> {range ? `Códigos ${range.start} a ${range.end}` : "Numerar"}
      </button>
    );
  }

  const field = `${inputClass} w-24 py-1.5 text-center font-mono`;
  return (
    <div
      role="group"
      aria-label={`Faixa de códigos de ${category}`}
      onKeyDown={(ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          setOpen(false);
        } else if (ev.key === "Enter") {
          ev.preventDefault();
          apply();
        }
      }}
      className="flex w-full flex-col gap-2.5 rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-3 text-sm text-primary-gold/85"
    >
      <p>
        {category} tem <strong className="text-primary-gold">{itemCount} {itemCount === 1 ? "item" : "itens"}</strong>
        {total !== itemCount && (
          <>
            {" "}
            e precisa de <strong className="text-primary-gold">{total} códigos</strong> (cada tamanho tem o seu)
          </>
        )}
        .
        {unconfigured > 0 && (
          <span className="text-xs text-primary-gold/50">
            {" "}
            ({unconfigured} sem dados de venda: {unconfigured === 1 ? "pega" : "pegam"} o próximo código livre ao configurar.)
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          Reservar do
          <input autoFocus value={start} onChange={(ev) => setStart(digits(ev.target.value))} inputMode="numeric" aria-label="Primeiro código" className={field} />
        </label>
        <label className="flex items-center gap-2">
          ao
          <input
            value={endText}
            onChange={(ev) => {
              setEnd(digits(ev.target.value));
              setEndTouched(true);
            }}
            inputMode="numeric"
            aria-label="Último código"
            className={field}
          />
        </label>
      </div>
      {!problem && (
        <p className="text-xs leading-relaxed text-primary-gold/55">
          {total > 0 ? `Os itens ficam com ${s}${total > 1 ? ` a ${lastNeeded}` : ""}, na ordem da lista. ` : ""}
          {e > lastNeeded ? `Item novo em ${category} pega o próximo livre (${lastNeeded + 1} em diante, até ${e}).` : `A faixa fica cheia: item novo em ${category} vai ficar sem código.`}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-xs text-orange-300">
          {problem}
        </p>
      )}
      {lost.length > 0 && (
        <p className="rounded-lg border border-orange-300/30 bg-orange-300/[0.06] px-2.5 py-2 text-xs leading-relaxed text-orange-200">
          Dentro da faixa, mas de outra seção (ou combo): {lost.length === 1 ? "vai ficar" : "vão ficar"} sem código e {lost.length === 1 ? "indisponível" : "indisponíveis"}:{" "}
          <strong>{lost.join(", ")}</strong>.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-primary-gold/60 hover:text-primary-gold">
          Desistir
        </button>
        <button type="button" disabled={!!problem} onClick={apply} className="h-9 cursor-pointer rounded-lg bg-primary-gold px-4 text-xs font-bold text-primary-black disabled:opacity-40">
          {lost.length ? `Zerar ${lost.length} e reservar` : "Reservar e numerar"}
        </button>
        <span className="text-[11px] text-primary-gold/45">Fica como alteração não salva: confira e use Salvar tudo.</span>
      </div>
    </div>
  );
}
