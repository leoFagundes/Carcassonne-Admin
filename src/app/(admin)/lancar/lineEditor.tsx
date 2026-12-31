"use client";

/**
 * Detalhes de um item da comanda (abre ao tocar no item, ou sozinho quando ele
 * tem acompanhamento ou extras): quantidade, acompanhamento, extras e
 * observação. Com extra marcado, abre um campo para o detalhe (ex.: qual molho).
 * Tudo muda na hora; "Pronto" só fecha.
 * Item que acabou de entrar e só pede o acompanhamento: um toque (ou o número
 * no teclado) escolhe e fecha.
 * Pizza que divide: "Meio a meio" escolhe a outra metade (código ou sabor + Enter).
 * Pedida pelo "½", ela espera a outra metade: sem escolher (ou tocar em "Fazer
 * inteira"), a comanda não é enviada.
 * Mesa: em cima, as comandas que têm o item; tocar
 * troca de uma para a outra e "Igual para todas" muda o mesmo em todas.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck, LuMinus, LuPlus, LuTrash2 } from "react-icons/lu";
import {
  flavorOf,
  halfChoices,
  withHalf,
  withoutHalf,
} from "@/pedidos/halfPizza";
import {
  EXTRA_PREFIX,
  lineProblem,
  lineTotalCents,
  isCodeTerm,
  matchesCode,
  matchesSearch,
  type LaunchEntry,
  type LaunchItem,
  type OrderLine,
} from "@/pedidos/orders";
import { hasNote, toggleNote } from "@/pedidos/quick";
import { formatBRL } from "@/rental/money";
import AddonPicker from "./addonPicker";
import BottomSheet from "./bottomSheet";

const MAX_QTY = 99;
const MAX_NOTES = 120;
/** Observações de um toque quando as Regras ainda não chegaram (as Regras mandam: Pedidos → Regras → Lançar). */
const QUICK_NOTES = ["sem gelo", "sem cebola", "para viagem", "sem açúcar"];

type Props = {
  line: OrderLine;
  index: Map<number, LaunchEntry>;
  /** Acabou de entrar na comanda (muda o texto do botão de tirar). */
  justAdded?: boolean;
  onChange: (line: OrderLine) => void;
  onRemove: () => void;
  onClose: () => void;
  /** Observações de um toque para este item (Regras → Lançar). */
  quickNotes?: string[];
  /** Mesa: as outras comandas para onde a linha pode passar. */
  moveTargets?: number[];
  onMove?: (to: number) => void;
  /** Mesa: de quem é este item e as outras comandas com ele (trocar sem fechar). */
  mesa?: MesaLines;
  /** "Pronto" (ou o acompanhamento, quando só falta ele): vai para o próximo que falta. Sem: fecha. */
  onDone?: () => void;
  /** Ainda tem item para completar depois deste: o que vai no botão ("Próxima: 1002"). */
  next?: string;
};

/** As comandas da mesa com este item. */
export type MesaLines = {
  tabs: { id: string; number: number; name: string; note: string; done: boolean; current: boolean }[];
  /** Quantos itens da mesa ainda faltam completar (contando os outros itens). */
  left: number;
  onPick: (id: string) => void;
  /** "Igual para todas": quantas comandas têm este mesmo item na lista (só com 2 ou mais). */
  same: { count: number; on: boolean; onToggle: () => void } | null;
};

/** Faixa das comandas: cada ficha é uma comanda; tocar troca de uma para a outra. */
function MesaStrip({ mesa }: { mesa: MesaLines }) {
  const all = !!mesa.same?.on;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-gold/[0.04] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="text-[13px] text-primary-gold/85" aria-live="polite">
          {all ? <>Para as <strong className="text-primary-gold">{mesa.same!.count}</strong></> : mesa.left ? <>Falta completar <strong className="text-orange-200">{mesa.left}</strong></> : "Tudo completo"}
        </span>
        {mesa.same && (
          <button
            type="button"
            role="switch"
            aria-checked={mesa.same.on}
            onClick={mesa.same.onToggle}
            className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-1 text-[13px] font-semibold text-primary-gold/90 hover:text-primary-gold"
          >
            Igual para todas
            <span aria-hidden className={`flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors ${mesa.same.on ? "justify-end border-primary-gold bg-primary-gold" : "border-primary-gold/40"}`}>
              <span className={`h-3.5 w-3.5 rounded-full ${mesa.same.on ? "bg-primary-black" : "bg-primary-gold/60"}`} />
            </span>
          </button>
        )}
      </div>
      <div role="group" aria-label="Comandas" className="flex flex-wrap gap-1.5">
        {mesa.tabs.map((t) => {
          const on = t.current || all;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => mesa.onPick(t.id)}
              aria-label={`Comanda ${t.number}, ${t.name}: ${t.note}`}
              className={`flex min-h-12 min-w-[5.5rem] max-w-full cursor-pointer flex-col items-start justify-center rounded-xl border px-2.5 py-1 text-left leading-tight transition-colors ${
                on ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : t.done ? "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50" : "border-orange-300/45 text-primary-gold/85 hover:border-orange-300/80"
              }`}
            >
              <span className="flex items-center gap-1 font-mono text-base font-bold">
                {t.number}
                {t.done && <LuCheck size={13} strokeWidth={3} className="text-emerald-300" aria-hidden />}
              </span>
              <span className={`max-w-40 truncate text-[13px] ${t.done ? "text-primary-gold/70" : "font-semibold text-orange-300"}`}>{t.note}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-gold/80">
          {title}
        </h3>
        {hint}
      </div>
      {children}
    </section>
  );
}

export default function LineEditor({
  line,
  index,
  justAdded,
  onChange,
  onRemove,
  onClose,
  quickNotes = QUICK_NOTES,
  moveTargets = [],
  onMove,
  mesa,
  onDone,
  next,
}: Props) {
  const entry = index.get(line.code);
  const sides = entry?.kind === "item" ? entry.sides : [];
  const sidesOut = entry?.kind === "item" ? entry.sidesOut : [];
  const addons = entry?.kind === "item" ? entry.addons : [];
  const problem = lineProblem(line, index);
  const set = (patch: Partial<OrderLine>) => onChange({ ...line, ...patch });
  // Só falta o acompanhamento: escolher já fecha
  const done = onDone ?? onClose;
  const missingSide = sides.length > 0 && !line.side;
  const quickPick = (!!justAdded || (!!onDone && missingSide)) && addons.length === 0 && !line.needsHalf;
  const pickSide = (s: string) => {
    if (sidesOut.includes(s)) return;
    set({ side: s });
    if (quickPick) done();
  };
  // Trocou de comanda (ou de item) com os detalhes abertos: volta para o começo, no que falta
  const body = useRef<HTMLDivElement>(null);
  const shownKey = useRef(line.key);
  useEffect(() => {
    if (shownKey.current === line.key) return;
    shownKey.current = line.key;
    setHalfTerm("");
    const el = body.current;
    el?.parentElement?.scrollTo({ top: 0 });
    const box = el?.closest<HTMLElement>('[role="dialog"]');
    (box?.querySelector<HTMLElement>("[data-half-first]") ?? (missingSide ? box?.querySelector<HTMLElement>("[data-side]") : null) ?? box?.querySelector<HTMLElement>("[data-done]"))?.focus({ preventScroll: true });
  }, [line.key]);
  const closeOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      done();
    }
  };
  // Pizza meio a meio
  const halfEntry = entry?.kind === "item" && entry.half ? entry : null;
  // Em falta e invisíveis aparecem no fim, apagadas: o garçom sabe que não tem
  const choices = halfEntry ? halfChoices(index, halfEntry) : [];
  const [halfTerm, setHalfTerm] = useState("");
  const halfInput = useRef<HTMLInputElement>(null);
  // Veio do "½" e a outra metade ainda não foi escolhida: a tela pede isso primeiro
  const askHalf = !!line.needsHalf && !!halfEntry && !line.half;
  // Número aqui é só código (Enter escolhe a primeira: "35" não pode trazer toda pizza de 35 cm)
  const shownChoices = choices.filter((c) =>
    isCodeTerm(halfTerm) ? matchesCode(c.entry.code, halfTerm) : matchesSearch(
      `${flavorOf(c.entry)} ${c.entry.name}`,
      c.entry.code,
      halfTerm,
    ),
  );
  const shownOpen = shownChoices.flatMap((c) => (c.out ? [] : [c.entry]));
  const pickHalf = (p: LaunchItem) => {
    if (!halfEntry) return;
    onChange(withHalf(line, halfEntry, p));
    // Fica aberto: ainda dá para pôr observação; Pronto (ou Enter na busca vazia) fecha
    setHalfTerm("");
  };

  return (
    <BottomSheet
      title={
        mesa ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="rounded-lg bg-primary-gold px-2 py-0.5 text-[15px] font-bold text-primary-black">
              {mesa.same?.on ? `${mesa.same.count} comandas` : <span className="font-mono">{mesa.tabs.find((t) => t.current)?.number}</span>}
            </span>
            {line.name}
          </span>
        ) : (
          line.name
        )
      }
      subtitle={
        <span className="tabular-nums">
          Código {line.code} · {formatBRL(line.unitCents)}
          {line.kind === "combo" &&
            ` · ${line.parts.map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)).join(" · ")}`}
        </span>
      }
      onClose={onClose}
      autoFocus={
        askHalf
          ? "[data-half-first]"
          : sides.length && !line.side
            ? "[data-side]"
            : "[data-done]"
      }
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRemove}
            className="flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/15 px-3.5 text-sm text-primary-gold/80 transition-colors hover:border-invalid-color/40 hover:text-invalid-color"
          >
            <LuTrash2 size={16} /> {justAdded ? "Desistir" : "Tirar"}
          </button>
          <button
            type="button"
            data-done
            onClick={done}
            className="ml-auto flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105"
          >
            {next ? (
              <>
                <span className="min-w-0 truncate">{next}</span> <LuArrowRight size={18} strokeWidth={3} className="shrink-0" aria-hidden />
              </>
            ) : (
              <>
                <LuCheck size={18} strokeWidth={3} /> Pronto ·{" "}
                <span className="tabular-nums">
                  {formatBRL(lineTotalCents(line))}
                </span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div ref={body} className="flex flex-col gap-5 pb-1">
        {mesa && (mesa.tabs.length > 1 || !!mesa.same) && <MesaStrip mesa={mesa} />}
        {askHalf && halfEntry && (
          <div role="status" className="rounded-xl border border-sky-300/40 bg-sky-300/10 px-3.5 py-3">
            <p className="text-base font-bold text-sky-100">Escolha a outra metade</p>
            <p className="mt-0.5 text-sm text-sky-100/75">
              ½ {flavorOf(halfEntry)} + ½ <span className="font-semibold text-sky-200">?</span>
              <span className="text-sky-100/80"> · toque no sabor ou digite o código</span>
            </p>
            <button
              type="button"
              onClick={() => onChange(withoutHalf(line, halfEntry))}
              className="mt-2.5 h-10 cursor-pointer rounded-lg border border-sky-300/40 px-3 text-sm font-semibold text-sky-100 transition-colors hover:border-sky-300 hover:bg-sky-300/10"
            >
              Fazer inteira
            </button>
          </div>
        )}
        {sides.length > 0 && (
          <Section
            title={
              line.refId.startsWith(EXTRA_PREFIX) ? "Qual?" : "Acompanhamento"
            }
            hint={
              !line.side && (
                <span className="text-[13px] font-semibold text-orange-300">
                  escolha um
                </span>
              )
            }
          >
            <div
              role="radiogroup"
              aria-label="Acompanhamento"
              onKeyDown={(e) => {
                if (
                  e.ctrlKey ||
                  e.altKey ||
                  e.metaKey ||
                  !/^[1-9]$/.test(e.key)
                )
                  return;
                const s = sides[Number(e.key) - 1];
                if (!s) return;
                e.preventDefault();
                pickSide(s);
              }}
              className="grid grid-cols-2 gap-2"
            >
              {sides.map((s, i) => {
                const on = line.side === s;
                const out = sidesOut.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={out}
                    aria-label={out ? `${s}: em falta` : undefined}
                    data-side={
                      s === sides.find((x) => !sidesOut.includes(x))
                        ? ""
                        : undefined
                    }
                    onClick={() => pickSide(s)}
                    className={`min-h-12 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm leading-snug transition-colors ${
                      on
                        ? out
                          ? "border-orange-300 bg-orange-300/15 text-orange-200 font-semibold"
                          : "border-primary-gold bg-primary-gold text-primary-black font-semibold"
                        : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60"
                    } disabled:cursor-default disabled:opacity-40`}
                  >
                    {i < 9 && (
                      <span className="mr-1.5 hidden font-mono text-[13px] opacity-50 lg:inline">
                        {i + 1}
                      </span>
                    )}
                    {s}
                    {out && (
                      <span className="block text-[13px] font-semibold text-orange-300">
                        em falta
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {halfEntry && (choices.length > 0 || line.half || askHalf) && (
          <Section
            title={askHalf ? "Outra metade" : "Meio a meio"}
            hint={
              !line.half &&
              (askHalf ? (
                <span className="text-[13px] font-semibold text-orange-300">
                  escolha uma
                </span>
              ) : (
                <span className="text-[13px] text-primary-gold/80">
                  opcional
                </span>
              ))
            }
          >
            <input
              ref={halfInput}
              value={halfTerm}
              onChange={(e) => setHalfTerm(e.target.value.slice(0, 40))}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey)
                  return;
                e.preventDefault();
                const t = halfTerm.trim();
                if (!t) return done();
                const exact = /^\d+$/.test(t)
                  ? shownOpen.find((p) => String(p.code) === t)
                  : undefined;
                const pick = exact ?? shownOpen[0];
                if (pick) pickHalf(pick);
              }}
              enterKeyHint="done"
              autoComplete="off"
              placeholder="Outra metade: código ou sabor"
              aria-label="Outra metade: código ou sabor"
              className="h-11 w-full rounded-xl border border-primary-gold/25 bg-primary-black/60 px-3 text-base text-primary-gold outline-none placeholder:text-primary-gold/55 focus:border-primary-gold sm:text-sm"
            />
            <div
              role="radiogroup"
              aria-label="Outra metade"
              onKeyDown={(e) => {
                // No teclado: digitar o código ou o sabor com o foco nos botões já vai para a busca
                if (e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1 || !/[\p{L}\p{N}]/u.test(e.key)) return;
                e.preventDefault();
                setHalfTerm((t) => (t + e.key).slice(0, 40));
                halfInput.current?.focus();
              }}
              className={`grid grid-cols-2 gap-1.5 pr-0.5 ${askHalf ? "" : "max-h-52 overflow-y-auto"}`}
            >
              {!halfTerm.trim() && !askHalf && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={!line.half}
                  onClick={() =>
                    halfEntry &&
                    line.half &&
                    onChange(withoutHalf(line, halfEntry))
                  }
                  className={`min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                    !line.half
                      ? "border-primary-gold bg-primary-gold font-semibold text-primary-black"
                      : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60"
                  }`}
                >
                  Inteira
                </button>
              )}
              {shownChoices.map(({ entry: p, out }) => {
                const on = line.half?.code === p.code;
                return (
                  <button
                    key={p.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!!out}
                    data-half-first={
                      p.code === shownOpen[0]?.code ? "" : undefined
                    }
                    aria-label={`Metade ${flavorOf(p)}, código ${p.code}${out ? `: ${out}` : ""}`}
                    onClick={() => pickHalf(p)}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm leading-snug transition-colors disabled:cursor-default ${
                      on
                        ? out
                          ? "border-orange-300 bg-orange-300/15 font-semibold text-orange-200"
                          : "border-primary-gold bg-primary-gold font-semibold text-primary-black"
                        : out
                          ? "border-primary-gold/10 text-primary-gold/80"
                          : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60"
                    }`}
                  >
                    <span
                      className={`shrink-0 font-mono text-[13px] ${on ? "opacity-70" : "opacity-50"}`}
                    >
                      {p.code}
                    </span>
                    <span className="min-w-0">
                      ½ {flavorOf(p)}
                      {out && (
                        <span className="block text-[13px] font-semibold text-orange-300/80">
                          {out}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
              {!halfTerm.trim() && choices.length === 0 && (
                <p className="col-span-2 py-2 text-[13px] text-primary-gold/80">Nenhuma outra pizza divide com esta agora.</p>
              )}
              {halfTerm.trim() && shownChoices.length === 0 && (
                <p className="col-span-2 py-2 text-[13px] text-primary-gold/80">
                  Nenhuma pizza que divide com “{halfTerm.trim()}”.
                </p>
              )}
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
              <span
                className="w-10 text-center text-xl font-bold text-primary-gold tabular-nums"
                aria-live="polite"
              >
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
            <AddonPicker
              offered={addons}
              picked={line.addons}
              note={line.addonNote ?? ""}
              // Sem extra marcado, o detalhe some junto
              onChange={(next) => set(next.length ? { addons: next } : { addons: next, addonNote: "" })}
              onNote={(addonNote) => set({ addonNote })}
              onEnter={closeOnEnter}
            />
          </Section>
        )}

        <Section title="Observação">
          <textarea
            value={line.notes}
            onChange={(e) => set({ notes: e.target.value.slice(0, MAX_NOTES) })}
            onKeyDown={closeOnEnter}
            rows={2}
            enterKeyHint="done"
            placeholder="Ex.: sem cebola, molho à parte"
            aria-label="Observação"
            className="w-full resize-none rounded-xl border border-primary-gold/25 bg-primary-black/60 px-3 py-2.5 text-base text-primary-gold outline-none placeholder:text-primary-gold/55 focus:border-primary-gold sm:text-sm"
          />
          <div className="flex flex-wrap gap-1.5">
            {quickNotes.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={hasNote(line.notes, n)}
                onClick={() => set({ notes: toggleNote(line.notes, n, MAX_NOTES) })}
                className={`flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors ${
                  hasNote(line.notes, n) ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60 hover:text-primary-gold"
                }`}
              >
                {hasNote(line.notes, n) ? <LuCheck size={14} strokeWidth={3} aria-hidden /> : <LuPlus size={14} aria-hidden />} {n}
              </button>
            ))}
          </div>
        </Section>

        {onMove && moveTargets.length > 0 && (
          <Section title="Passar para">
            <div className="flex flex-wrap gap-1.5">
              {moveTargets.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onMove(n)}
                  className="h-10 cursor-pointer rounded-full border border-primary-gold/25 px-3.5 font-mono text-sm font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold hover:text-primary-gold"
                >
                  → {n}
                </button>
              ))}
            </div>
          </Section>
        )}

        {problem && (
          <p className="rounded-lg bg-orange-300/10 px-3 py-2 text-[13px] text-orange-200">
            {problem} Sem isso a comanda não é enviada.
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
