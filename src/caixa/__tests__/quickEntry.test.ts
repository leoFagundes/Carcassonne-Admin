import { describe, expect, it } from "vitest";
import { addToField, readQuickCode, readQuickValue } from "../quickEntry";

const rows = [
  { id: "din", name: "Dinheiro", code: 1 },
  { id: "cred", name: "Crédito", code: 3 },
  { id: "pix", name: "Pix", code: 100 },
  { id: "semcod", name: "Outros" },
];

describe("código do lançamento rápido (só o teclado numérico)", () => {
  it("código sozinho escolhe a forma", () => {
    expect(readQuickCode("3", rows)).toEqual({ kind: "method", row: rows[1] });
    expect(readQuickCode(" 100 ", rows)).toEqual({ kind: "method", row: rows[2] });
  });
  it("vazio: segue para o próximo campo", () => {
    expect(readQuickCode("", rows)).toEqual({ kind: "empty" });
    expect(readQuickCode("   ", rows)).toEqual({ kind: "empty" });
  });
  it("código que não existe", () => {
    expect(readQuickCode("7", rows)).toEqual({ kind: "error", text: "Nenhuma forma com o código 7." });
    expect(readQuickCode("abc", rows)).toMatchObject({ kind: "error" });
  });
  it("o jeito antigo continua valendo: código e valor juntos (espaço, = ou *)", () => {
    expect(readQuickCode("3 1012,51", rows)).toEqual({ kind: "direct", row: rows[1], value: { sign: 1, cents: 101251 } });
    expect(readQuickCode("1*50", rows)).toEqual({ kind: "direct", row: rows[0], value: { sign: 1, cents: 5000 } });
    expect(readQuickCode("1=20+5", rows)).toEqual({ kind: "direct", row: rows[0], value: { sign: 1, cents: 2500 } });
    expect(readQuickCode("3 abc", rows)).toEqual({ kind: "error", text: "Valor inválido: abc" });
  });
});

describe("valor do lançamento rápido", () => {
  it("valor simples, com soma, vírgula ou ponto", () => {
    expect(readQuickValue("1012,51")).toEqual({ sign: 1, cents: 101251 });
    expect(readQuickValue("1012.51")).toEqual({ sign: 1, cents: 101251 });
    expect(readQuickValue("100+52,30")).toEqual({ sign: 1, cents: 15230 });
    expect(readQuickValue("+50")).toEqual({ sign: 1, cents: 5000 });
  });
  it("menos na frente tira (corrigir um lançamento errado)", () => {
    expect(readQuickValue("-50")).toEqual({ sign: -1, cents: 5000 });
  });
  it("vazio, zero ou inválido", () => {
    expect(readQuickValue("")).toBeNull();
    expect(readQuickValue("0")).toBeNull();
    expect(readQuickValue("12,345")).toBeNull();
    expect(readQuickValue("--5")).toBeNull();
  });
});

describe("somar no campo da forma", () => {
  it("campo vazio recebe o valor; com valor, soma", () => {
    expect(addToField("", { sign: 1, cents: 5000 })).toEqual({ ok: true, text: "50,00", total: 5000 });
    expect(addToField("100+20", { sign: 1, cents: 5000 })).toEqual({ ok: true, text: "100+20+50,00", total: 17000 });
  });
  it("tirar: mostra o total que sobrou; zero esvazia o campo", () => {
    expect(addToField("100+20", { sign: -1, cents: 2000 })).toEqual({ ok: true, text: "100,00", total: 10000 });
    expect(addToField("50", { sign: -1, cents: 5000 })).toEqual({ ok: true, text: "", total: 0 });
  });
  it("não deixa ficar negativo nem mexe em campo inválido", () => {
    const r = addToField("10", { sign: -1, cents: 5000 });
    expect({ ...r, text: r.text.replace(/\s/g, " ") }).toEqual({ ok: false, text: "Não dá para tirar R$ 50,00: a forma tem só R$ 10,00." });
    expect(addToField("abc", { sign: 1, cents: 5000 })).toEqual({ ok: false, text: "O valor desta forma está inválido. Corrija o campo dela primeiro." });
  });
});
