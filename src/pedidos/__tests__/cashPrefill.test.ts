import { describe, expect, it } from "vitest";
import { cashPrefill, parsePrefill, splitProgress } from "../cashPrefill";
import type { Conta } from "../contas";

const pay = (methodId: string, methodName: string, amountCents: number) => ({ id: methodId + amountCents, methodId, methodName, kind: "pix", amountCents, receivedCents: null, person: "" });
const conta = (id: string, over: Partial<Conta> = {}) =>
  ({ id, numbers: [1001], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, reopenedAt: null, canceled: null, teste: false, ...over }) as unknown as Conta;
const METHODS = [
  { id: "pix", name: "Pix" },
  { id: "cred", name: "Crédito" },
  { id: "din", name: "Dinheiro" },
];

describe("Levar para o Caixa", () => {
  const p = cashPrefill(
    "2026-12-09",
    [
      conta("a", { numbers: [1001, 1002], serviceCents: 1000, totalCents: 11000, payments: [pay("pix", "Pix", 6000), pay("cred", "Crédito", 5000)] as never }),
      // forma da lista padrão (id diferente), mas com o mesmo nome no Caixa
      conta("b", { serviceCents: 300, totalCents: 3300, payments: [pay("dinheiro", "dinheiro", 3300)] as never }),
      // forma que o Caixa não tem
      conta("c", { serviceCents: 0, totalCents: 1500, payments: [pay("vale", "Vale-refeição", 1500)] as never }),
      conta("t", { teste: true, totalCents: 9999, payments: [pay("pix", "Pix", 9999)] as never }),
      conta("r", { reopenedAt: 1, totalCents: 8888, payments: [pay("pix", "Pix", 8888)] as never }),
    ],
    METHODS,
    2,
  );
  it("soma cada forma pelo id do Caixa; acha pelo nome quando o id não bate", () => {
    expect(p.amounts).toEqual({ pix: 6000, cred: 5000, din: 3300 });
  });
  it("forma que o Caixa não tem fica separada (para lançar à mão)", () => {
    expect(p.unmatched).toEqual([{ name: "Vale-refeição", cents: 1500 }]);
  });
  it("repique = serviço; clientes = comandas; sem teste e reaberta", () => {
    expect([p.repique, p.customers, p.contas, p.totalCents, p.openComandas]).toEqual([1300, 4, 3, 15800, 2]);
  });
  it("lido de volta só para o mesmo dia e com o formato certo", () => {
    const raw = JSON.stringify(p);
    expect(parsePrefill(raw, "2026-12-09")).toEqual(p);
    expect(parsePrefill(raw, "2026-12-10")).toBeNull();
    expect(parsePrefill("{oops", "2026-12-09")).toBeNull();
    expect(parsePrefill(JSON.stringify({ ...p, amounts: { pix: "10" } }), "2026-12-09")).toBeNull();
    expect(parsePrefill(null, "2026-12-09")).toBeNull();
  });
});

describe("Levar para o Caixa com pagamento só pelo tipo", () => {
  const BY_KIND = [
    { id: "stone-deb", name: "Débito Stone", kind: "debito" as const },
    { id: "cielo-deb", name: "Débito Cielo", kind: "debito" as const },
    { id: "pix", name: "Pix", kind: "pix" as const },
  ];
  const p = cashPrefill(
    "2026-12-09",
    [
      conta("a", { totalCents: 9000, payments: [pay("tipo:debito", "Débito", 6000), pay("tipo:pix", "Pix", 3000)] as never }),
      conta("b", { totalCents: 4000, payments: [pay("tipo:debito", "Débito", 2500), pay("stone-deb", "Débito Stone", 500), pay("tipo:credito", "Crédito", 1000)] as never }),
    ],
    BY_KIND,
    0,
  );
  it("tipo com uma forma só vai direto para ela", () => {
    expect(p.amounts).toEqual({ pix: 3000, "stone-deb": 500 });
  });
  it("tipo com mais de uma forma fica para separar", () => {
    expect(p.toSplit).toEqual([{ kind: "debito", cents: 8500 }]);
  });
  it("tipo sem forma no Caixa fica com as que o Caixa não tem", () => {
    expect(p.unmatched).toEqual([{ name: "Crédito", cents: 1000 }]);
  });
  it("lido de volta igual; formato antigo (sem toSplit) também serve", () => {
    expect(parsePrefill(JSON.stringify(p), "2026-12-09")).toEqual(p);
    const old: Partial<typeof p> = { ...p };
    delete old.toSplit;
    expect(parsePrefill(JSON.stringify(old), "2026-12-09")?.toSplit).toEqual([]);
    expect(parsePrefill(JSON.stringify({ ...p, toSplit: [{ kind: "debito", cents: -1 }] }), "2026-12-09")).toBeNull();
  });
});

describe("splitProgress (Separar por forma, no Caixa)", () => {
  it("quanto do tipo já foi posto nas formas dele e quanto falta", () => {
    const rows = [
      { kind: "debito" as const, cents: 5000 },
      { kind: "debito" as const, cents: null },
      { kind: "credito" as const, cents: 9000 },
    ];
    expect(splitProgress([{ kind: "debito", cents: 8500 }, { kind: "credito", cents: 7000 }], rows)).toEqual([
      { kind: "debito", label: "Débito", cents: 8500, placed: 5000, left: 3500 },
      { kind: "credito", label: "Crédito", cents: 7000, placed: 9000, left: -2000 },
    ]);
  });
});
