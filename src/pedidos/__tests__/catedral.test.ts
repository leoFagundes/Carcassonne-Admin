import { describe, expect, it } from "vitest";
import { catedralStatus, catedralSummary } from "../catedral";
import type { Conta } from "../contas";

const CPF = "52998224725";
const mark = (cpf = "") => ({ at: 1, byName: "Ana", cpf });
const conta = (id: string, over: Partial<Conta> = {}) =>
  ({ id, numbers: [1], rows: [], payments: [], totalCents: 0, closedAt: 1, reopenedAt: null, canceled: null, teste: false, cpf: "", catedral: null, ...over }) as unknown as Conta;

describe("lançada no Catedral", () => {
  it("falta, lançada com ou sem CPF", () => {
    expect(catedralStatus(conta("a"))).toEqual({ state: "falta" });
    expect(catedralStatus(conta("a", { catedral: mark() }))).toEqual({ state: "lancada" });
    expect(catedralStatus(conta("a", { cpf: CPF, catedral: mark(CPF) }))).toEqual({ state: "lancada" });
  });

  it("CPF mudou depois de lançada: corrigir (lançar de novo)", () => {
    const s = catedralStatus(conta("a", { cpf: CPF, catedral: mark() }));
    expect(s).toMatchObject({ state: "corrigir", fix: "remarcar" });
    expect(s && "problem" in s && s.problem.replace(/\s/g, " ")).toBe("CPF mudou depois de lançada (foi sem CPF, agora 529.982.247-25): corrija a nota no Catedral.");
    expect(catedralStatus(conta("a", { catedral: mark(CPF) }))).toMatchObject({ state: "corrigir", problem: expect.stringContaining("agora sem CPF") });
  });

  it("reaberta, teste ou cancelada depois de lançada: cancelar a nota lá; sem marca, não conta", () => {
    expect(catedralStatus(conta("a", { reopenedAt: 5, catedral: mark() }))).toMatchObject({ state: "corrigir", fix: "cancelar", problem: expect.stringContaining("Reaberta") });
    expect(catedralStatus(conta("a", { teste: true, catedral: mark() }))).toMatchObject({ state: "corrigir", fix: "cancelar", problem: expect.stringContaining("teste") });
    expect(catedralStatus(conta("a", { canceled: { reason: "x" }, catedral: mark() }))).toMatchObject({ state: "corrigir", fix: "cancelar" });
    expect(catedralStatus(conta("a", { reopenedAt: 5 }))).toBeNull();
    expect(catedralStatus(conta("a", { teste: true }))).toBeNull();
  });

  it("resumo do dia: quantas faltam (e com CPF), lançadas e para corrigir", () => {
    const s = catedralSummary([
      conta("a", { catedral: mark() }),
      conta("b", { cpf: CPF }),
      conta("c"),
      conta("d", { cpf: CPF, catedral: mark() }),
      conta("r", { reopenedAt: 5, catedral: mark() }),
      conta("t", { teste: true }),
    ]);
    expect([s.total, s.done, s.missingWithCpf]).toEqual([4, 1, 1]);
    expect(s.missing.map((c) => c.id)).toEqual(["b", "c"]);
    expect(s.fix.map((c) => c.id)).toEqual(["d", "r"]);
  });
});
