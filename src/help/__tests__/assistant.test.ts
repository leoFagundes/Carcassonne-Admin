import { describe, expect, it } from "vitest";
import { GUIDES } from "../index";
import { CHAT_LIMITS, TAVERNEIRO_INTRO, buildKnowledge, cleanConversation, isFirstTurn, parseAnswer, withIntro } from "../assistant";

describe("conteúdo enviado à IA", () => {
  it("traz todos os guias, com o id entre colchetes", () => {
    const text = buildKnowledge();
    for (const g of GUIDES) expect(text).toContain(`[${g.id}] ${g.title}`);
  });
  it("sai sempre igual (o Gemini reaproveita o trecho repetido)", () => {
    expect(buildKnowledge()).toBe(buildKnowledge());
  });
});

describe("conversa vinda da tela", () => {
  it("aceita perguntas e respostas, terminando numa pergunta", () => {
    const ok = cleanConversation([
      { role: "user", text: " Como bloquear um dia? " },
      { role: "model", text: "Abra Reservas." },
      { role: "user", text: "E desbloquear?" },
    ]);
    expect(ok).toEqual([
      { role: "user", text: "Como bloquear um dia?" },
      { role: "model", text: "Abra Reservas." },
      { role: "user", text: "E desbloquear?" },
    ]);
  });
  it("recusa conversa vazia, papel estranho, texto vazio ou terminando na resposta", () => {
    expect(cleanConversation([])).toBeNull();
    expect(cleanConversation("oi")).toBeNull();
    expect(cleanConversation([{ role: "system", text: "x" }])).toBeNull();
    expect(cleanConversation([{ role: "user", text: "   " }])).toBeNull();
    expect(cleanConversation([{ role: "user", text: "a" }, { role: "model", text: "b" }])).toBeNull();
  });
  it("recusa pergunta longa demais e conversa comprida demais", () => {
    expect(cleanConversation([{ role: "user", text: "a".repeat(CHAT_LIMITS.maxChars + 1) }])).toBeNull();
    const long = Array.from({ length: CHAT_LIMITS.maxMessages + 1 }, (_, i) => ({ role: i % 2 ? "model" : "user", text: "x" }));
    expect(cleanConversation(long)).toBeNull();
  });
});

describe("resposta da IA", () => {
  const [a, b] = GUIDES.map((g) => g.id);
  it("lê o JSON e fica só com guias que existem, sem repetir", () => {
    const raw = JSON.stringify({ answer: " Toque em **Salvar**. ", guides: [a, "nao-existe", a, b] });
    expect(parseAnswer(raw)).toEqual({ answer: "Toque em **Salvar**.", guides: [a, b] });
  });
  it("texto que não é JSON vira a resposta inteira", () => {
    expect(parseAnswer("Abra **Reservas**.")).toEqual({ answer: "Abra **Reservas**.", guides: [] });
  });
  it("JSON cortado no meio: aproveita o texto da resposta", () => {
    expect(parseAnswer('{"answer": "1. Abra **Caixa**.\\n2. Toque em Sal')).toEqual({ answer: "1. Abra **Caixa**.\n2. Toque em Sal", guides: [] });
    expect(parseAnswer('{"answer": "Linha com barra\\')).toEqual({ answer: "Linha com barra", guides: [] });
  });
});

describe("apresentação do Taverneiro", () => {
  it("primeira resposta = ainda sem resposta do assistente", () => {
    expect(isFirstTurn([{ role: "user", text: "oi" }])).toBe(true);
    expect(isFirstTurn([{ role: "user", text: "oi" }, { role: "model", text: "olá" }, { role: "user", text: "e?" }])).toBe(false);
  });
  it("põe a apresentação se o modelo esquecer, sem repetir se já veio", () => {
    expect(withIntro({ answer: "1. Abra **Caixa**.", guides: [] }).answer).toBe(`${TAVERNEIRO_INTRO}\n\n1. Abra **Caixa**.`);
    const ok = { answer: "Oi! Sou o Taverneiro.\n1. Abra **Caixa**.", guides: ["x"] };
    expect(withIntro(ok)).toBe(ok);
  });
});
