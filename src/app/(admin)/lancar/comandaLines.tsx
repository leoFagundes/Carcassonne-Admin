"use client";

/**
 * A comanda que vai ser enviada: um item por linha (quantidade, nome,
 * acompanhamento, extras e observação). Tocar abre os detalhes para mudar ou tirar.
 */
import { LuChevronRight, LuTriangleAlert } from "react-icons/lu";
import { lineProblem, lineTotalCents, type LaunchEntry, type OrderLine } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import LineTagChip from "./lineTag";

type Props = {
  lines: OrderLine[];
  index: Map<number, LaunchEntry>;
  onEdit: (key: string) => void;
};

export default function ComandaLines({ lines, index, onEdit }: Props) {
  if (!lines.length) {
    return <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/45">Toque nos itens do cardápio para montar a comanda.</p>;
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {lines.map((l) => {
        const problem = lineProblem(l, index);
        const details = [
          l.kind === "combo" ? l.parts.map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)).join(" · ") : "",
          l.side ?? "",
          ...l.addons.map((a) => `+ ${a.label}`),
        ].filter(Boolean);
        return (
          <li key={l.key}>
            <button
              type="button"
              onClick={() => onEdit(l.key)}
              className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-primary-gold/40 ${
                problem ? "border-orange-300/40 bg-orange-300/[0.05]" : "border-primary-gold/12 bg-secondary-black/50"
              }`}
            >
              <span className="mt-px w-8 shrink-0 text-right text-base font-bold text-primary-gold tabular-nums">{l.tag === "obs" ? "" : `${l.qty}x`}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
                <span className={`text-sm font-medium ${l.tag === "obs" ? "italic text-sky-100/90" : "text-primary-gold/95"}`}>
                  {l.tag === "obs" && <LineTagChip tag="obs" />}
                  {l.name}
                  {l.tag === "avulso" && <LineTagChip tag="avulso" />}
                </span>
                {details.length > 0 && <span className="text-xs text-primary-gold/55">{details.join(" · ")}</span>}
                {l.notes && <span className="text-xs italic text-sky-200/80">“{l.notes}”</span>}
                {problem && (
                  <span className="flex items-center gap-1 text-xs font-medium text-orange-300">
                    <LuTriangleAlert size={12} /> {problem}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-sm font-semibold text-primary-gold tabular-nums">{l.tag === "obs" ? "" : formatBRL(lineTotalCents(l))}</span>
              <LuChevronRight size={16} className="mt-0.5 shrink-0 text-primary-gold/30" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
