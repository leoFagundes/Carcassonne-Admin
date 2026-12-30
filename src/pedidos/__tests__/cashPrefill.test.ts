import { describe, expect, it } from "vitest";
import { cashPrefill, listingLate, parsePrefill, splitProgress } from "../cashPrefill";
import { STAFF_METHOD_ID } from "../staffPay";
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

describe("Levar para o Caixa: consumo da equipe (Descontar do repique)", () => {
  const staffPay = (staffId: string, name: string, amountCents: number) => ({ id: staffId + amountCents, methodId: STAFF_METHOD_ID, methodName: "Descontar do repique", kind: "outro", amountCents, receivedCents: null, person: "Pessoa 1", staffId, staffName: name });
  const p = cashPrefill(
    "2026-12-09",
    [
      conta("a", { totalCents: 5000, payments: [pay("pix", "Pix", 2000), staffPay("s1", "Ana", 3000)] as never }),
      conta("b", { totalCents: 1500, payments: [staffPay("s1", "Ana", 1500)] as never }),
      conta("c", { totalCents: 800, payments: [staffPay("s2", "Bia", 800)] as never }),
    ],
    METHODS,
    0,
  );
  it("não vai para as formas nem para 'formas que o Caixa não tem'", () => {
    expect(p.amounts).toEqual({ pix: 2000 });
    expect(p.unmatched).toEqual([]);
  });
  it("o serviço pago pela equipe não entra no repique (não entrou dinheiro; a Venda não fica menor)", () => {
    const q = cashPrefill(
      "2026-12-09",
      [
        // Metade da conta descontada do repique: metade do serviço sai do repique
        conta("a", { serviceCents: 1000, totalCents: 11000, payments: [pay("pix", "Pix", 5500), staffPay("s1", "Ana", 5500)] as never }),
        // Toda da equipe: nada de serviço no repique
        conta("b", { serviceCents: 300, totalCents: 3300, payments: [staffPay("s1", "Ana", 3300)] as never }),
        conta("c", { serviceCents: 200, totalCents: 2200, payments: [pay("pix", "Pix", 2200)] as never }),
      ],
      METHODS,
      0,
    );
    expect(q.repique).toBe(500 + 0 + 200);
  });
  it("vai somado por pessoa para o consumo da equipe", () => {
    expect(p.staffCharges.map(({ staffId, name, cents }) => ({ staffId, name, cents }))).toEqual([
      { staffId: "s1", name: "Ana", cents: 4500 },
      { staffId: "s2", name: "Bia", cents: 800 },
    ]);
  });
  it("guarda de onde veio: cada conta, quanto foi descontado e o que tinha nela", () => {
    const row = (label: string, qty: number, netCents: number, detail = "") => ({ key: label, type: "item", label, detail, qty, netCents });
    const q = cashPrefill(
      "2026-12-09",
      [
        conta("a", {
          numbers: [1001],
          tables: [7],
          workday: "2026-12-09",
          closedAt: 1_800_000_000_000,
          closedByName: "Leo",
          totalCents: 5000,
          serviceCents: 0,
          rows: [row("Chopp", 2, 3000, "500 ml"), row("Batata", 1, 2000)],
          split: { mode: "igual", shares: [{ label: "Pessoa 1", cents: 2500 }, { label: "Pessoa 2", cents: 2500 }] },
          payments: [pay("pix", "Pix", 2500), staffPay("s1", "Ana", 2500)],
        } as never),
        conta("b", { numbers: [1002], tables: [], totalCents: 1500, rows: [row("Água", 1, 1500)], payments: [staffPay("s1", "Ana", 1000), staffPay("s1", "Ana", 500)] } as never),
      ],
      METHODS,
      0,
    );
    expect(q.staffCharges).toEqual([
      {
        staffId: "s1",
        name: "Ana",
        cents: 4000,
        from: [
          {
            contaId: "a",
            numbers: [1001],
            tables: [7],
            workday: "2026-12-09",
            closedAt: 1_800_000_000_000,
            closedByName: "Leo",
            part: "Pessoa 1",
            cents: 2500,
            totalCents: 5000,
            items: [
              { label: "Chopp", detail: "500 ml", qty: 2, cents: 3000 },
              { label: "Batata", qty: 1, cents: 2000 },
            ],
          },
          // duas vezes na mesma conta: uma linha só, somada; sem divisão, sem parte
          { contaId: "b", numbers: [1002], tables: [], cents: 1500, totalCents: 1500, items: [{ label: "Água", qty: 1, cents: 1500 }] },
        ],
      },
    ]);
    expect(parsePrefill(JSON.stringify(q), "2026-12-09")?.staffCharges).toEqual(q.staffCharges);
  });
  it("lido de volta; guardado antes (sem o campo) vem vazio", () => {
    expect(parsePrefill(JSON.stringify(p), "2026-12-09")?.staffCharges).toEqual(p.staffCharges);
    const { staffCharges: _drop, ...old } = p;
    void _drop;
    expect(parsePrefill(JSON.stringify(old), "2026-12-09")?.staffCharges).toEqual([]);
  });
});

describe("listingLate (o que mudou em Pedidos depois de o dia ser salvo no Caixa)", () => {
  const SAVED = 1_000;
  it("conta fechada ou reaberta depois; teste marcado ou desmarcado depois; a ordem é a do acontecido", () => {
    const list = listingLate(
      [
        conta("antes", { closedAt: 900, testeAt: null }),
        conta("tarde", { numbers: [1003], totalCents: 8000, closedAt: 1_300, testeAt: null }),
        conta("reab", { numbers: [1001], totalCents: 5000, closedAt: 800, reopenedAt: 1_100, testeAt: null }),
        conta("virou-teste", { numbers: [1002], totalCents: 4000, closedAt: 700, teste: true, testeAt: 1_200 }),
        conta("teste-novo", { closedAt: 1_400, teste: true, testeAt: null }),
      ],
      SAVED,
    );
    expect(list.map((l) => [l.id, l.what, l.at])).toEqual([
      ["reab", "reaberta", 1_100],
      ["virou-teste", "teste", 1_200],
      ["tarde", "fechada", 1_300],
    ]);
    expect(list.find((l) => l.id === "tarde")).toMatchObject({ numbers: [1003], totalCents: 8000 });
  });
});
