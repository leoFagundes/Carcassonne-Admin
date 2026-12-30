"use client";

/**
 * A comanda que vai ser enviada: um item por linha (nome, acompanhamento, extras
 * e observação). Tocar abre os detalhes; − e + mudam a quantidade ali mesmo (no
 * último, o − vira a lixeira e tira o item, com Desfazer na tela que usa a lista).
 */
import { LuMinus, LuPlus, LuTrash2, LuTriangleAlert } from "react-icons/lu";
import { addonLabels, lineProblem, lineTotalCents, MAX_QTY, type LaunchEntry, type OrderLine } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import LineTagChip from "./lineTag";

type Props = {
  lines: OrderLine[];
  index: Map<number, LaunchEntry>;
  onEdit: (key: string) => void;
  /** Quantidade nova da linha (0 = tirar). */
  onQty: (key: string, qty: number) => void;
  disabled?: boolean;
};

const stepBtn =
  "flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center text-primary-gold/85 transition-colors hover:text-primary-gold active:bg-primary-gold/15 disabled:cursor-default disabled:opacity-35";

export default function ComandaLines({ lines, index, onEdit, onQty, disabled }: Props) {
  if (!lines.length) {
    return <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/85">Toque nos itens do cardápio para montar a comanda.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {lines.map((l) => {
        const problem = lineProblem(l, index);
        const obs = l.tag === "obs";
        const details = [
          l.kind === "combo" ? l.parts.map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)).join(" · ") : "",
          l.side ?? "",
          ...addonLabels(l),
        ].filter(Boolean);
        return (
          <li
            key={l.key}
            className={`flex items-center gap-2 rounded-xl border pr-2 transition-colors hover:border-primary-gold/40 ${
              problem ? "border-orange-300/45 bg-orange-300/[0.06]" : "border-primary-gold/15 bg-secondary-black/50"
            }`}
          >
            <button type="button" onClick={() => onEdit(l.key)} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 self-stretch rounded-l-xl py-2.5 pl-3 text-left leading-snug">
              <span className={`text-[15px] font-medium [overflow-wrap:anywhere] ${obs ? "italic text-sky-100/90" : "text-primary-gold"}`}>
                {obs && <LineTagChip tag="obs" />}
                {l.name}
                {l.tag === "avulso" && <LineTagChip tag="avulso" />}
              </span>
              {details.length > 0 && <span className="text-[13px] text-primary-gold/80">{details.join(" · ")}</span>}
              {l.notes && <span className="text-[13px] italic text-sky-200/90">“{l.notes}”</span>}
              {problem && (
                <span className="flex items-center gap-1 text-[13px] font-semibold text-orange-300">
                  <LuTriangleAlert size={14} className="shrink-0" aria-hidden /> {problem}
                </span>
              )}
              {!obs && <span className="text-sm font-semibold text-primary-gold/90 tabular-nums">{formatBRL(lineTotalCents(l))}</span>}
            </button>
            {obs ? (
              <button type="button" disabled={disabled} onClick={() => onQty(l.key, 0)} aria-label="Tirar a observação" className={`${stepBtn} rounded-lg text-primary-gold/80 hover:text-invalid-color`}>
                <LuTrash2 size={17} />
              </button>
            ) : (
              <span role="group" aria-label={`Quantidade de ${l.name}`} className="flex shrink-0 items-center rounded-xl border border-primary-gold/25 bg-primary-black/40">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onQty(l.key, l.qty - 1)}
                  aria-label={l.qty > 1 ? "Menos um" : `Tirar ${l.name}`}
                  className={`${stepBtn} rounded-l-xl ${l.qty > 1 ? "" : "text-primary-gold/80 hover:text-invalid-color"}`}
                >
                  {l.qty > 1 ? <LuMinus size={17} /> : <LuTrash2 size={16} />}
                </button>
                <span className="min-w-6 text-center text-base font-bold text-primary-gold tabular-nums" aria-live="polite">
                  {l.qty}
                </span>
                <button type="button" disabled={disabled || l.qty >= MAX_QTY} onClick={() => onQty(l.key, l.qty + 1)} aria-label="Mais um" className={`${stepBtn} rounded-r-xl`}>
                  <LuPlus size={17} />
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
