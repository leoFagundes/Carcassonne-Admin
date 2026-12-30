import { describe, expect, it } from "vitest";
import { nightReport } from "../nightClose";
import type { Conta } from "../contas";
import type { Comanda } from "../orders";
import type { PrintJob } from "../printJobs";

// Quinta 2026-12-10 23:30 em Brasília (02:30Z do dia 11)
const NOW = Date.parse("2026-12-11T02:30:00Z");
const TODAY = "2026-12-10";
const comanda = (id: string, number: number, over: Partial<Comanda> = {}) =>
  ({ id, number, table: 4, openedAt: NOW - 3_600_000, totalCents: 5000, status: "aberta", ...over }) as Comanda;
const job = (status: PrintJob["status"], createdAt = NOW - 60_000) => ({ id: `${status}${createdAt}`, kind: "comanda", sector: "Bar", items: [], status, createdAt, createdBy: "u", attempts: 1 }) as unknown as PrintJob;
const pay = (methodName: string, amountCents: number) => ({ id: methodName, methodId: methodName, methodName, kind: "pix", amountCents, receivedCents: null, person: "" });
const conta = (id: string, over: Partial<Conta> = {}) =>
  ({ id, numbers: [1], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, closedAt: NOW, reopenedAt: null, canceled: null, teste: false, cpf: "", catedral: null, ...over }) as unknown as Conta;

describe("Fechamento da noite", () => {
  it("tudo certo: nada aberto, nada na fila, todas passadas", () => {
    const r = nightReport({ today: TODAY, now: NOW, open: [], pending: [], jobs: [], contas: [conta("a", { catedral: { at: 1, byName: "Ana", cpf: "" } })] });
    expect([r.comandas.ok, r.impressao.ok, r.notas.ok, r.allOk]).toEqual([true, true, true, true]);
  });

  it("comandas abertas: por número, marcando conta impressa e dia anterior", () => {
    const r = nightReport({
      today: TODAY,
      now: NOW,
      open: [comanda("b", 1007, { table: 2 }), comanda("a", 1001), comanda("c", 990, { openedAt: NOW - 30 * 3_600_000 })],
      pending: [{ comandaIds: ["b"] }],
      jobs: [],
      contas: [],
    });
    expect(r.comandas.ok).toBe(false);
    expect(r.comandas.list.map((c) => [c.number, c.table, c.totalCents, c.printed, c.oldDay])).toEqual([
      [990, 4, 5000, false, true],
      [1001, 4, 5000, false, false],
      [1007, 2, 5000, true, false],
    ]);
    expect([r.comandas.printedCount, r.comandas.oldCount]).toEqual([1, 1]);
    expect(r.allOk).toBe(false);
  });

  it("impressões: aguardando, com erro e paradas (mais de 6 h)", () => {
    const r = nightReport({ today: TODAY, now: NOW, open: [], pending: [], jobs: [job("pendente"), job("imprimindo"), job("erro"), job("pendente", NOW - 7 * 3_600_000)], contas: [] });
    expect(r.impressao).toEqual({ ok: false, waiting: 2, errors: 1, stale: 1 });
  });

  it("notas: só contas que valem; quantas faltam com CPF", () => {
    const r = nightReport({
      today: TODAY,
      now: NOW,
      open: [],
      pending: [],
      jobs: [],
      contas: [conta("a", { cpf: "52998224725", catedral: { at: 1, byName: "Ana", cpf: "52998224725" } }), conta("b"), conta("c", { cpf: "52998224725" }), conta("t", { teste: true }), conta("r", { reopenedAt: 1 })],
    });
    expect(r.notas).toEqual({ ok: false, total: 3, done: 1, missingWithCpf: 1, fix: 0 });
  });

  it("notas: lançada que mudou depois (reaberta) não deixa fechar a noite ok", () => {
    const r = nightReport({ today: TODAY, now: NOW, open: [], pending: [], jobs: [], contas: [conta("r", { reopenedAt: 1, catedral: { at: 1, byName: "Ana", cpf: "" } })] });
    expect(r.notas).toEqual({ ok: false, total: 0, done: 0, missingWithCpf: 0, fix: 1 });
  });

  it("sem contas no dia: notas ok", () => {
    expect(nightReport({ today: TODAY, now: NOW, open: [], pending: [], jobs: [], contas: [] }).notas).toEqual({ ok: true, total: 0, done: 0, missingWithCpf: 0, fix: 0 });
  });

  it("para conferir o Caixa: total, serviço e formas de pagamento", () => {
    const r = nightReport({
      today: TODAY,
      now: NOW,
      open: [],
      pending: [],
      jobs: [],
      contas: [conta("a", { totalCents: 11000, serviceCents: 1000, payments: [pay("Pix", 6000), pay("Crédito", 5000)] as never }), conta("b", { totalCents: 3000, payments: [pay("Pix", 3000)] as never })],
    });
    expect(r.caixa).toEqual({ totalCents: 14000, serviceCents: 1000, contas: 2, payments: [{ name: "Pix", cents: 9000, count: 2 }, { name: "Crédito", cents: 5000, count: 1 }] });
  });
});
