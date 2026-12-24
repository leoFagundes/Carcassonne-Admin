import type { QuizParticipantType, QuizQuestionType } from "@/types";

/**
 * Correção das perguntas escritas do quiz: uma fila única com a resposta de
 * cada pessoa em cada pergunta escrita, para corrigir em sequência (aba
 * Corrigir dos eventos), sabendo quanto falta e onde parou.
 */

export type GradingOrder = "pergunta" | "pessoa";

export type GradingItem = {
  /** Id do documento do participante (quiz-participants). */
  participantDocId: string;
  questionId: string;
  /** Posição da pergunta entre todas as perguntas do quiz (1, 2, 3…). */
  questionNumber: number;
  questionText: string;
  points: number;
  name: string;
  mesa?: string;
  answer: string;
  /** undefined = ainda não corrigida. */
  isCorrect?: boolean;
};

type Question = QuizQuestionType & { id: string };
type Participant = QuizParticipantType & { id: string };

export const itemKey = (i: Pick<GradingItem, "participantDocId" | "questionId">) => `${i.participantDocId}:${i.questionId}`;

const byOrder = (a: Question, b: Question) => (a.order ?? 0) - (b.order ?? 0);
const byName = (a: Participant, b: Participant) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }) || a.id.localeCompare(b.id);

export function gradingItems(questions: Question[], participants: Participant[], order: GradingOrder): GradingItem[] {
  const all = [...questions].sort(byOrder);
  const number = new Map(all.map((q, i) => [q.id, i + 1]));
  const textQuestions = all.filter((q) => q.type === "text");
  const people = [...participants].sort(byName);
  const item = (q: Question, p: Participant): GradingItem | null => {
    const ans = p.answers?.[q.id];
    const answer = ans === undefined ? "" : String(ans.answer ?? "").trim();
    if (!answer) return null;
    return {
      participantDocId: p.id,
      questionId: q.id,
      questionNumber: number.get(q.id) ?? 0,
      questionText: q.text,
      points: q.points,
      name: p.name,
      ...(p.mesa ? { mesa: p.mesa } : {}),
      answer,
      ...(typeof ans?.isCorrect === "boolean" ? { isCorrect: ans.isCorrect } : {}),
    };
  };
  const out: GradingItem[] = [];
  if (order === "pergunta") for (const q of textQuestions) for (const p of people) out.push(...[item(q, p)].filter((x): x is GradingItem => !!x));
  else for (const p of people) for (const q of textQuestions) out.push(...[item(q, p)].filter((x): x is GradingItem => !!x));
  return out;
}

export type GradingProgress = {
  total: number;
  done: number;
  pending: number;
  byQuestion: { questionId: string; questionNumber: number; total: number; pending: number }[];
};

export function gradingProgress(items: GradingItem[]): GradingProgress {
  const per = new Map<string, GradingProgress["byQuestion"][number]>();
  for (const i of items) {
    const cur = per.get(i.questionId) ?? { questionId: i.questionId, questionNumber: i.questionNumber, total: 0, pending: 0 };
    cur.total++;
    if (i.isCorrect === undefined) cur.pending++;
    per.set(i.questionId, cur);
  }
  const pending = items.filter((i) => i.isCorrect === undefined).length;
  return {
    total: items.length,
    done: items.length - pending,
    pending,
    byQuestion: [...per.values()].sort((a, b) => a.questionNumber - b.questionNumber),
  };
}

/** A próxima pendente depois de `current` (dá a volta no fim). Nada pendente: null. */
export function nextPendingKey(items: GradingItem[], current: string | null): string | null {
  const start = current === null ? -1 : items.findIndex((i) => itemKey(i) === current);
  for (let step = 1; step <= items.length; step++) {
    const i = items[(start + step + items.length) % items.length];
    if (i.isCorrect === undefined && itemKey(i) !== current) return itemKey(i);
  }
  return null;
}
