"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft, LuArrowRight, LuCheck, LuCircleCheck, LuHourglass, LuX } from "react-icons/lu";
import { gradingItems, gradingProgress, itemKey, nextPendingKey, type GradingItem, type GradingOrder } from "@/quiz/grading";
import type { QuizParticipantType, QuizQuestionType } from "@/types";

type Question = QuizQuestionType & { id: string };
type Participant = QuizParticipantType & { id: string };

const ORDER_KEY = "quiz-corrigir-ordem";

/**
 * Aba Corrigir do quiz: todas as respostas escritas numa fila só. Uma por vez
 * no cartão (Certa / Errada), e a próxima que falta aparece sozinha. A lista
 * embaixo mostra tudo, com o que já foi corrigido, para voltar e trocar.
 * No computador: C = certa, E = errada, ← → anda pela fila.
 */
export default function QuizGrading({
  questions,
  participants,
  onGrade,
  onSeeRanking,
}: {
  questions: Question[];
  participants: Participant[];
  onGrade: (participant: Participant, question: Question, isCorrect: boolean) => Promise<void> | void;
  onSeeRanking: () => void;
}) {
  const [order, setOrder] = useState<GradingOrder>(() =>
    typeof window !== "undefined" && localStorage.getItem(ORDER_KEY) === "pessoa" ? "pessoa" : "pergunta",
  );
  const [filter, setFilter] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [last, setLast] = useState<{ name: string; number: number; ok: boolean } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const all = useMemo(() => gradingItems(questions, participants, order), [questions, participants, order]);
  const items = useMemo(() => (filter ? all.filter((i) => i.questionId === filter) : all), [all, filter]);
  const progress = gradingProgress(all);
  const shownProgress = filter ? gradingProgress(items) : progress;

  // Sem cartão escolhido (ou o escolhido sumiu): a primeira que falta; tudo corrigido: a primeira
  const activeKey = items.some((i) => itemKey(i) === current) ? current : items.length ? (nextPendingKey(items, null) ?? itemKey(items[0])) : null;
  const currentItem = items.find((i) => itemKey(i) === activeKey) ?? null;
  const index = currentItem ? items.indexOf(currentItem) : -1;

  const go = (key: string | null, scroll = false) => {
    if (!key) return;
    setCurrent(key);
    if (scroll) cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const step = (delta: number) => {
    if (!items.length) return;
    go(itemKey(items[(index + delta + items.length) % items.length]));
  };

  const grade = (ok: boolean) => {
    if (!currentItem) return;
    const p = participants.find((x) => x.id === currentItem.participantDocId);
    const q = questions.find((x) => x.id === currentItem.questionId);
    if (!p || !q) return;
    void onGrade(p, q, ok);
    setLast({ name: currentItem.name, number: currentItem.questionNumber, ok });
    const key = itemKey(currentItem);
    const after = items.map((i) => (itemKey(i) === key ? { ...i, isCorrect: ok } : i));
    go(nextPendingKey(after, key) ?? key);
  };

  // Atalhos no computador (fora de campos de texto)
  const gradeRef = useRef(grade);
  const stepRef = useRef(step);
  gradeRef.current = grade;
  stepRef.current = step;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.closest("input, textarea, select, [contenteditable='true']") || t.isContentEditable))) return;
      const k = e.key.toLowerCase();
      if (k === "c") gradeRef.current(true);
      else if (k === "e") gradeRef.current(false);
      else if (e.key === "ArrowRight") stepRef.current(1);
      else if (e.key === "ArrowLeft") stepRef.current(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pickOrder = (o: GradingOrder) => {
    setOrder(o);
    localStorage.setItem(ORDER_KEY, o);
  };

  if (!questions.some((q) => q.type === "text"))
    return <Empty title="Este quiz não tem perguntas escritas." text="Só as perguntas de resposta escrita precisam de correção. As de múltipla escolha são corrigidas sozinhas." />;
  if (!all.length)
    return <Empty title="Nenhuma resposta escrita ainda." text="As respostas aparecem aqui assim que os participantes enviarem." />;

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const allDone = shownProgress.pending === 0;
  const seg = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
      active ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
    }`;

  return (
    <div className="flex flex-col gap-3">
      {/* Quanto falta */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-primary-gold">
            {progress.pending === 0 ? "Tudo corrigido" : `Faltam ${progress.pending} de ${progress.total}`}
          </span>
          <span className="text-xs tabular-nums text-primary-gold/50">
            {progress.done} corrigida{progress.done === 1 ? "" : "s"} · {pct}%
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-primary-gold/10" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label="Respostas corrigidas">
          <div className="h-full rounded-full bg-[#7bd88f] transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Filtro por pergunta e ordem */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pergunta">
          <button type="button" className={seg(filter === null)} onClick={() => setFilter(null)} aria-pressed={filter === null}>
            Todas{progress.pending ? ` · faltam ${progress.pending}` : ""}
          </button>
          {progress.byQuestion.map((b) => (
            <button key={b.questionId} type="button" className={seg(filter === b.questionId)} onClick={() => setFilter(b.questionId)} aria-pressed={filter === b.questionId}>
              Pergunta {b.questionNumber}
              {b.pending ? ` · faltam ${b.pending}` : " ✓"}
            </button>
          ))}
        </div>
        {!filter && progress.byQuestion.length > 1 && (
          <div className="flex items-center gap-2 text-xs text-primary-gold/50">
            Corrigir
            <button type="button" className={seg(order === "pergunta")} onClick={() => pickOrder("pergunta")} aria-pressed={order === "pergunta"}>
              pergunta por pergunta
            </button>
            <button type="button" className={seg(order === "pessoa")} onClick={() => pickOrder("pessoa")} aria-pressed={order === "pessoa"}>
              pessoa por pessoa
            </button>
          </div>
        )}
      </div>

      {/* O cartão da vez */}
      {currentItem && (
        <div ref={cardRef} className="scroll-mt-2 flex flex-col overflow-hidden rounded-2xl border border-primary-gold/30 bg-primary-black/40">
          <div className="flex items-center justify-between gap-2 border-b border-primary-gold/10 px-3.5 py-2 text-xs text-primary-gold/50">
            <span>
              {index + 1} de {items.length}
            </span>
            <Status item={currentItem} />
          </div>
          <div className="flex flex-col gap-3 p-3.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/45">
                Pergunta {currentItem.questionNumber} · {currentItem.points} pts
              </span>
              <span className="text-sm leading-snug text-primary-gold/80">{currentItem.questionText}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-2 text-xs text-primary-gold/55">
                <strong className="text-sm text-primary-gold">{currentItem.name}</strong>
                {currentItem.mesa && <span className="rounded-full border border-primary-gold/15 px-1.5 py-0.5 text-[10px]">Mesa {currentItem.mesa}</span>}
              </span>
              <p className="whitespace-pre-wrap break-words rounded-xl bg-primary-gold/[0.06] px-3.5 py-3 text-lg font-medium leading-snug text-primary-gold">{currentItem.answer}</p>
            </div>
          </div>
          {/* Botões grandes; no celular ficam presos embaixo, perto do polegar */}
          <div className="sticky bottom-0 flex flex-col gap-2 border-t border-primary-gold/10 bg-secondary-black/95 p-3 backdrop-blur">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => grade(false)}
                aria-pressed={currentItem.isCorrect === false}
                className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border text-base font-semibold transition-colors cursor-pointer ${
                  currentItem.isCorrect === false ? "border-red-400 bg-red-500/25 text-red-200" : "border-red-700/40 bg-red-900/20 text-red-300 hover:bg-red-900/35"
                }`}
              >
                <LuX size={20} /> Errada <kbd className="hidden rounded border border-current/30 px-1 text-[10px] font-normal opacity-60 sm:inline">E</kbd>
              </button>
              <button
                type="button"
                onClick={() => grade(true)}
                aria-pressed={currentItem.isCorrect === true}
                className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border text-base font-semibold transition-colors cursor-pointer ${
                  currentItem.isCorrect === true ? "border-green-400 bg-green-500/25 text-green-200" : "border-green-700/40 bg-green-900/25 text-green-300 hover:bg-green-900/40"
                }`}
              >
                <LuCheck size={20} /> Certa <kbd className="hidden rounded border border-current/30 px-1 text-[10px] font-normal opacity-60 sm:inline">C</kbd>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-primary-gold/50">
              <button type="button" onClick={() => step(-1)} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                <LuArrowLeft size={13} /> Anterior
              </button>
              <span className="min-w-0 truncate text-center" aria-live="polite">
                {last ? (
                  <>
                    {last.name} (pergunta {last.number}):{" "}
                    <span className={last.ok ? "text-green-300" : "text-red-300"}>{last.ok ? "certa" : "errada"}</span>
                  </>
                ) : (
                  <span className="hidden sm:inline">Teclas C, E e as setas também funcionam</span>
                )}
              </span>
              <button type="button" onClick={() => step(1)} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                Próxima <LuArrowRight size={13} />
              </button>
            </div>
          </div>
        </div>
      )}

      {allDone && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-green-700/30 bg-green-900/10 px-4 py-4 text-center">
          <LuCircleCheck size={22} className="text-green-300" />
          <span className="text-sm font-semibold text-green-200">
            {filter ? "Todas as respostas desta pergunta foram corrigidas." : "Todas as respostas escritas foram corrigidas."}
          </span>
          {filter && progress.pending > 0 ? (
            <button type="button" onClick={() => setFilter(null)} className="text-xs text-primary-gold/70 underline underline-offset-2 hover:text-primary-gold cursor-pointer">
              Continuar com as outras perguntas (faltam {progress.pending})
            </button>
          ) : (
            <button type="button" onClick={onSeeRanking} className="text-xs text-primary-gold/70 underline underline-offset-2 hover:text-primary-gold cursor-pointer">
              Ver o ranking em Participantes
            </button>
          )}
        </div>
      )}

      {/* Tudo, para conferir e trocar */}
      <div className="flex flex-col gap-1">
        <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/45">Todas as respostas · toque para abrir</span>
        <ul className="flex flex-col divide-y divide-primary-gold/[0.07] overflow-hidden rounded-xl border border-primary-gold/10">
          {items.map((i, n) => {
            const key = itemKey(i);
            const head = order === "pergunta" || filter ? (n === 0 || items[n - 1].questionId !== i.questionId ? `Pergunta ${i.questionNumber}` : null) : n === 0 || items[n - 1].participantDocId !== i.participantDocId ? i.name : null;
            return (
              <li key={key}>
                {head && <div className="bg-primary-gold/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-primary-gold/45">{head}</div>}
                <button
                  type="button"
                  onClick={() => go(key, true)}
                  aria-current={key === activeKey}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    key === activeKey ? "bg-primary-gold/15" : "hover:bg-primary-gold/[0.06]"
                  }`}
                >
                  <StatusIcon item={i} />
                  <span className="w-24 shrink-0 truncate font-medium text-primary-gold/85 sm:w-32">
                    {order === "pergunta" || filter ? i.name : `Pergunta ${i.questionNumber}`}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-primary-gold/60">{i.answer}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Status({ item }: { item: GradingItem }) {
  if (item.isCorrect === undefined)
    return (
      <span className="flex items-center gap-1 text-yellow-300">
        <LuHourglass size={12} /> Falta corrigir
      </span>
    );
  return item.isCorrect ? (
    <span className="flex items-center gap-1 text-green-300">
      <LuCheck size={12} /> Certa (+{item.points} pts)
    </span>
  ) : (
    <span className="flex items-center gap-1 text-red-300">
      <LuX size={12} /> Errada
    </span>
  );
}

function StatusIcon({ item }: { item: GradingItem }) {
  if (item.isCorrect === undefined) return <LuHourglass size={13} className="shrink-0 text-yellow-300" aria-label="Falta corrigir" />;
  return item.isCorrect ? <LuCheck size={13} className="shrink-0 text-green-300" aria-label="Certa" /> : <LuX size={13} className="shrink-0 text-red-300" aria-label="Errada" />;
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <LuCircleCheck size={26} className="text-primary-gold/30" />
      <span className="text-sm text-primary-gold/60">{title}</span>
      <span className="max-w-[260px] text-xs text-primary-gold/40">{text}</span>
    </div>
  );
}
