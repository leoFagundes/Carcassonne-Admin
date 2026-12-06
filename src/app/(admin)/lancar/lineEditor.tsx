"use client";

/**
 * Detalhes de um item da comanda (abre ao tocar no item, ou sozinho quando ele
 * tem acompanhamento ou extras): quantidade, acompanhamento, extras e
 * observação. Tudo muda na hora; "Pronto" só fecha.
 */
import { LuCheck, LuMinus, LuPlus, LuTrash2 } from "react-icons/lu";
import { lineProblem, lineTotalCents, type LaunchEntry, type OrderLine } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import BottomSheet from "./bottomSheet";

const MAX_QTY = 99;
/** Observações que mais aparecem no pub: um toque escreve. */
const QUICK_NOTES = ["sem gelo", "sem cebola", "bem passado", "para viagem", "sem açúcar"];

type Props = {
  line: OrderLine;
  index: Map<number, LaunchEntry>;
  /** Acabou de entrar na comanda (muda o texto do botão de tirar). */
  justAdded?: boolean;
  onChange: (line: OrderLine) => void;
  onRemove: () => void;
  onClose: () => void;
};

function Section({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{title}</h3>
        {hint}
      </div>
      {children}
    </section>
  );
}

export default function LineEditor({ line, index, justAdded, onChange, onRemove, onClose }: Props) {
  const entry = index.get(line.code);
  const sides = entry?.kind === "item" ? entry.sides : [];
  const addons = entry?.kind === "item" ? entry.addons : [];
  const problem = lineProblem(line, index);
  const set = (patch: Partial<OrderLine>) => onChange({ ...line, ...patch });
  const addNote = (note: string) => set({ notes: line.notes ? (line.notes.toLowerCase().includes(note) ? line.notes : `${line.notes}, ${note}`) : note });

  return (
    <BottomSheet
      title={line.name}
      subtitle={
        <span className="tabular-nums">
          Código {line.code} · {formatBRL(line.unitCents)}
          {line.kind === "combo" && ` · ${line.parts.map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)).join(" · ")}`}
        </span>
      }
      onClose={onClose}
      autoFocus={sides.length && !line.side ? "[data-side]" : "[data-done]"}
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRemove}
            className="flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/15 px-3.5 text-sm text-primary-gold/60 transition-colors hover:border-invalid-color/40 hover:text-invalid-color"
          >
            <LuTrash2 size={16} /> {justAdded ? "Desistir" : "Tirar"}
          </button>
          <button
            type="button"
            data-done
            onClick={onClose}
            className="ml-auto flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105"
          >
            <LuCheck size={18} strokeWidth={3} /> Pronto · <span className="tabular-nums">{formatBRL(lineTotalCents(line))}</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pb-1">
        {sides.length > 0 && (
          <Section title="Acompanhamento" hint={!line.side && <span className="text-[11px] font-semibold text-orange-300">escolha um</span>}>
            <div role="radiogroup" aria-label="Acompanhamento" className="grid grid-cols-2 gap-2">
              {sides.map((s, i) => {
                const on = line.side === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-side={i === 0 ? "" : undefined}
                    onClick={() => set({ side: s })}
                    className={`min-h-12 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm leading-snug transition-colors ${
                      on ? "border-primary-gold bg-primary-gold text-primary-black font-semibold" : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60"
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        <Section title="Quantidade">
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-xl border border-primary-gold/25">
              <button
                type="button"
                aria-label="Menos um"
                disabled={line.qty <= 1}
                onClick={() => set({ qty: line.qty - 1 })}
                className="flex h-12 w-12 cursor-pointer items-center justify-center text-primary-gold/80 hover:text-primary-gold disabled:opacity-30"
              >
                <LuMinus size={18} />
              </button>
              <span className="w-10 text-center text-xl font-bold text-primary-gold tabular-nums" aria-live="polite">
                {line.qty}
              </span>
              <button
                type="button"
                aria-label="Mais um"
                disabled={line.qty >= MAX_QTY}
                onClick={() => set({ qty: line.qty + 1 })}
                className="flex h-12 w-12 cursor-pointer items-center justify-center text-primary-gold/80 hover:text-primary-gold disabled:opacity-30"
              >
                <LuPlus size={18} />
              </button>
            </div>
          </div>
        </Section>

        {addons.length > 0 && (
          <Section title="Extras (cobrados à parte)">
            <div className="flex flex-col gap-2">
              {addons.map((a) => {
                const on = line.addons.some((x) => x.id === a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => set({ addons: on ? line.addons.filter((x) => x.id !== a.id) : [...line.addons, a] })}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 text-left text-sm transition-colors ${
                      on ? "border-primary-gold/70 bg-primary-gold/10 text-primary-gold" : "border-primary-gold/20 text-primary-gold/75 hover:border-primary-gold/50"
                    }`}
                  >
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/40"}`}>
                      {on && <LuCheck size={13} strokeWidth={3} />}
                    </span>
                    <span className="flex-1">{a.label}</span>
                    <span className="text-primary-gold/60 tabular-nums">+ {formatBRL(a.priceCents)}</span>
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        <Section title="Observação">
          <textarea
            value={line.notes}
            onChange={(e) => set({ notes: e.target.value.slice(0, 120) })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                onClose();
              }
            }}
            rows={2}
            enterKeyHint="done"
            placeholder="Ex.: sem cebola, molho à parte"
            aria-label="Observação"
            className="w-full resize-none rounded-xl border border-primary-gold/25 bg-primary-black/60 px-3 py-2.5 text-base text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold sm:text-sm"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_NOTES.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => addNote(n)}
                className="h-9 cursor-pointer rounded-full border border-primary-gold/15 px-3 text-xs text-primary-gold/60 transition-colors hover:border-primary-gold/45 hover:text-primary-gold"
              >
                + {n}
              </button>
            ))}
          </div>
        </Section>

        {problem && <p className="rounded-lg bg-orange-300/10 px-3 py-2 text-xs text-orange-200">{problem} Sem isso a comanda não é enviada.</p>}
      </div>
    </BottomSheet>
  );
}
