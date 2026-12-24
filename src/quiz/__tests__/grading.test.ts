import { describe, expect, it } from "vitest";
import { gradingItems, gradingProgress, itemKey, nextPendingKey } from "../grading";

const q = (id: string, type: "text" | "multiple_choice", order: number) => ({ id, eventId: "e", text: `Pergunta ${id}`, type, points: 10, timeSeconds: 30, order });
const questions = [q("q2", "text", 2), q("q1", "text", 1), q("mc", "multiple_choice", 0)];
const p = (id: string, name: string, answers: Record<string, { answer: string | number; isCorrect?: boolean }>, mesa?: string) => ({
  id,
  eventId: "e",
  participantId: `dev-${id}`,
  name,
  ...(mesa ? { mesa } : {}),
  answers,
  totalScore: 0,
});
const people = [
  p("b", "bruna", { q1: { answer: "Paris" }, q2: { answer: "  " }, mc: { answer: 1, isCorrect: true } }),
  p("a", "Ana", { q1: { answer: "Roma", isCorrect: false }, q2: { answer: "Azul" } }, "12"),
  p("c", "Caio", {}),
];

describe("fila da correção das perguntas escritas", () => {
  it("só perguntas escritas com resposta; por pergunta: na ordem das perguntas, pessoas em ordem alfabética", () => {
    const items = gradingItems(questions, people, "pergunta");
    expect(items.map((i) => itemKey(i))).toEqual(["a:q1", "b:q1", "a:q2"]);
    expect(items[0]).toMatchObject({ questionNumber: 2, name: "Ana", mesa: "12", answer: "Roma", isCorrect: false, points: 10 });
  });

  it("resposta em branco não entra (não há o que corrigir)", () => {
    expect(gradingItems(questions, people, "pergunta").some((i) => itemKey(i) === "b:q2")).toBe(false);
  });

  it("por pessoa: cada pessoa com as perguntas dela em ordem", () => {
    expect(gradingItems(questions, people, "pessoa").map(itemKey)).toEqual(["a:q1", "a:q2", "b:q1"]);
  });

  it("o número da pergunta é a posição entre todas as perguntas (como na aba Perguntas)", () => {
    const items = gradingItems(questions, people, "pergunta");
    expect(items.find((i) => i.questionId === "q2")?.questionNumber).toBe(3);
  });

  it("progresso no total e por pergunta", () => {
    const items = gradingItems(questions, people, "pergunta");
    expect(gradingProgress(items)).toEqual({
      total: 3,
      done: 1,
      pending: 2,
      byQuestion: [
        { questionId: "q1", questionNumber: 2, total: 2, pending: 1 },
        { questionId: "q2", questionNumber: 3, total: 1, pending: 1 },
      ],
    });
  });
});

describe("próxima a corrigir", () => {
  const items = gradingItems(questions, people, "pergunta");
  it("a próxima pendente depois da atual, voltando ao começo se preciso", () => {
    expect(nextPendingKey(items, "a:q1")).toBe("b:q1");
    expect(nextPendingKey(items, "b:q1")).toBe("a:q2");
    expect(nextPendingKey(items, "a:q2")).toBe("b:q1");
  });
  it("sem atual: a primeira pendente; nada pendente: null", () => {
    expect(nextPendingKey(items, null)).toBe("b:q1");
    expect(nextPendingKey(items.map((i) => ({ ...i, isCorrect: true })), "a:q1")).toBeNull();
  });
  it("a atual sumiu da lista (participante apagado): a primeira pendente", () => {
    expect(nextPendingKey(items, "x:q9")).toBe("b:q1");
  });
});
