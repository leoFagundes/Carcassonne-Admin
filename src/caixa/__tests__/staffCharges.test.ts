import { describe, expect, it } from "vitest";
import { sanitizeCashDay, sanitizeCashMonth } from "../defaults";
import { canCloseDay, carriedInto, monthStaffCharges, editStaffCharge, repiqueBalances, sanitizeStaffCharges, staffChargesOf, staffChargesTotal } from "../staffCharges";

describe("consumo da equipe no dia", () => {
  it("lê do banco só o que é válido (pessoa, nome e valor positivo)", () => {
    expect(
      sanitizeStaffCharges([
        { id: "c1", staffId: "s1", name: "Ana", cents: 2500 },
        { id: "c2", staffId: "", name: "Sem id", cents: 100 },
        { id: "c3", staffId: "s2", name: "Bia", cents: 0 },
        { id: "c4", staffId: "s2", name: "Bia", cents: -5 },
        "lixo",
      ]),
    ).toEqual([{ id: "c1", staffId: "s1", name: "Ana", cents: 2500 }]);
    expect(sanitizeStaffCharges(undefined)).toEqual([]);
  });

  it("o dia guarda o consumo; dia antigo (sem o campo) não ganha nada", () => {
    const base = { amounts: { din: 1000 }, methods: [], staff: [], repique: 0, customers: 0 };
    expect(sanitizeCashDay("2026-12-20", base)).not.toHaveProperty("staffCharges");
    expect(sanitizeCashDay("2026-12-20", { ...base, staffCharges: [{ id: "c1", staffId: "s1", name: "Ana", cents: 900 }] })?.staffCharges).toEqual([
      { id: "c1", staffId: "s1", name: "Ana", cents: 900 },
    ]);
  });

  it("total do consumo do dia", () => {
    expect(staffChargesTotal([{ id: "a", staffId: "s1", name: "Ana", cents: 900 }, { id: "b", staffId: "s2", name: "Bia", cents: 100 }])).toBe(1000);
    expect(staffChargesTotal(undefined)).toBe(0);
  });
});

describe("consumo do mês por pessoa", () => {
  it("soma os dias por pessoa; o nome mais recente vale", () => {
    const days = [
      { date: "2026-12-02", staffCharges: [{ id: "a", staffId: "s1", name: "Ana", cents: 900 }] },
      { date: "2026-12-05", staffCharges: [{ id: "b", staffId: "s1", name: "Ana Paula", cents: 600 }, { id: "c", staffId: "s2", name: "Bia", cents: 300 }] },
      { date: "2026-12-06" },
    ];
    expect(monthStaffCharges(days)).toEqual({ s1: { name: "Ana Paula", cents: 1500 }, s2: { name: "Bia", cents: 300 } });
  });
});

describe("decisão do saldo negativo (mês)", () => {
  it("lê as decisões do mês; inválidas somem", () => {
    const m = sanitizeCashMonth({
      staffBalances: {
        s1: { action: "carry", cents: 3000, name: "Ana", by: { uid: "u1", name: "Gerente" }, at: 5 },
        s2: { action: "settled", cents: 100, name: "Bia" },
        s3: { action: "outra", cents: 100, name: "x" },
        s4: { action: "carry", cents: 0, name: "y" },
      },
    });
    expect(m.staffBalances).toEqual({
      s1: { action: "carry", cents: 3000, name: "Ana", by: { uid: "u1", name: "Gerente" }, at: 5 },
      s2: { action: "settled", cents: 100, name: "Bia" },
    });
    expect(sanitizeCashMonth({ goal: 10 })).not.toHaveProperty("staffBalances");
  });

  it("o que vem do mês anterior: só o que foi passado para a frente", () => {
    expect(carriedInto({ staffBalances: { s1: { action: "carry", cents: 3000, name: "Ana" }, s2: { action: "settled", cents: 100, name: "Bia" } } })).toEqual({
      s1: { name: "Ana", cents: 3000 },
    });
    expect(carriedInto({})).toEqual({});
  });
});

describe("repique a receber, com o consumo descontado", () => {
  const staff = [
    { id: "s1", name: "Ana", days: 10, amount: 50000 },
    { id: "s2", name: "Bia", days: 8, amount: 2000 },
  ];
  it("repique − consumo − o que veio do mês anterior", () => {
    const rows = repiqueBalances(staff, { s1: { name: "Ana", cents: 4500 }, s2: { name: "Bia", cents: 3000 } }, { s1: { name: "Ana", cents: 500 } });
    expect(rows).toEqual([
      { id: "s1", name: "Ana", days: 10, repique: 50000, consumo: 4500, carried: 500, net: 45000 },
      { id: "s2", name: "Bia", days: 8, repique: 2000, consumo: 3000, carried: 0, net: -1000 },
    ]);
  });
  it("quem só consumiu (não trabalhou no mês) também aparece, devendo", () => {
    const rows = repiqueBalances(staff, { s9: { name: "Caio", cents: 1200 } }, { s8: { name: "Duda", cents: 700 } });
    expect(rows.slice(2)).toEqual([
      { id: "s9", name: "Caio", days: 0, repique: 0, consumo: 1200, carried: 0, net: -1200 },
      { id: "s8", name: "Duda", days: 0, repique: 0, consumo: 0, carried: 700, net: -700 },
    ]);
  });
  it("sem consumo nenhum: a = repique", () => {
    expect(repiqueBalances(staff, {}, {}).map((r) => r.net)).toEqual([50000, 2000]);
  });
});

describe("consumo da equipe: de onde veio (Pedidos)", () => {
  const origin = {
    contaId: "a",
    numbers: [1001],
    tables: [7],
    closedAt: 1_800_000_000_000,
    closedByName: "Leo",
    part: "Pessoa 1",
    cents: 2500,
    totalCents: 5000,
    items: [{ label: "Chopp", detail: "500 ml", qty: 2, cents: 3000 }],
  };
  it("guarda a origem limpa; lixo sai; lançado à mão fica sem origem", () => {
    const [withFrom, manual] = sanitizeStaffCharges([
      { id: "c1", staffId: "s1", name: "Ana", cents: 2500, from: [origin, { contaId: "", cents: 1 }, "x", { ...origin, contaId: "b", items: [{ label: "", qty: 1, cents: 1 }, { label: "Água", qty: 0, cents: 100 }] }] },
      { id: "c2", staffId: "s2", name: "Bia", cents: 900, from: "lixo" },
    ]);
    expect(withFrom.from).toEqual([origin, { ...origin, contaId: "b", items: [] }]);
    expect(manual).toEqual({ id: "c2", staffId: "s2", name: "Bia", cents: 900 });
  });
  it("vai junto no dia salvo", () => {
    const day = sanitizeCashDay("2026-12-20", { date: "2026-12-20", amounts: {}, methods: [], repique: 0, customers: 0, staff: [], staffCharges: [{ id: "c1", staffId: "s1", name: "Ana", cents: 2500, from: [origin] }] });
    expect(day?.staffCharges?.[0].from).toEqual([origin]);
  });
  it("lista o consumo de uma pessoa no mês, dia a dia", () => {
    const days = [
      { date: "2026-12-05", staffCharges: [{ id: "b", staffId: "s1", name: "Ana", cents: 600 }, { id: "c", staffId: "s2", name: "Bia", cents: 300 }] },
      { date: "2026-12-02", staffCharges: [{ id: "a", staffId: "s1", name: "Ana", cents: 900 }] },
    ];
    expect(staffChargesOf(days, "s1").map((x) => [x.date, x.charge.id])).toEqual([
      ["2026-12-02", "a"],
      ["2026-12-05", "b"],
    ]);
    expect(staffChargesOf(days, "zz")).toEqual([]);
  });
});

describe("consumo da equipe: corrigir depois no Caixa", () => {
  const fromPedidos = {
    id: "p0",
    staffId: "s1",
    name: "Ana",
    cents: 4000,
    from: [{ contaId: "a", numbers: [1001], tables: [], cents: 4000, totalCents: 4000, items: [] }],
  };
  it("troca valor e pessoa; o que veio de Pedidos guarda o valor original", () => {
    const edited = editStaffCharge(fromPedidos, { staffId: "s2", name: "Bia", cents: 3000 });
    expect(edited).toMatchObject({ id: "p0", staffId: "s2", name: "Bia", cents: 3000, originalCents: 4000, from: fromPedidos.from });
    // corrigir de novo não perde o original; voltar ao original limpa a marca
    expect(editStaffCharge(edited, { staffId: "s2", name: "Bia", cents: 3500 }).originalCents).toBe(4000);
    expect(editStaffCharge(edited, { staffId: "s1", name: "Ana", cents: 4000 })).not.toHaveProperty("originalCents");
  });
  it("lançado à mão: só troca, sem marca de original", () => {
    expect(editStaffCharge({ id: "m", staffId: "s1", name: "Ana", cents: 900 }, { staffId: "s1", name: "Ana", cents: 500 })).toEqual({ id: "m", staffId: "s1", name: "Ana", cents: 500 });
  });
  it("o valor original sobrevive à leitura do banco (e some se for lixo)", () => {
    const [a, b] = sanitizeStaffCharges([
      { ...fromPedidos, cents: 3000, originalCents: 4000 },
      { id: "m", staffId: "s1", name: "Ana", cents: 900, originalCents: -3 },
    ]);
    expect(a.originalCents).toBe(4000);
    expect(b).not.toHaveProperty("originalCents");
  });
});

describe("fechar o dia só com consumo da equipe", () => {
  it("dá para salvar com valor ou só com consumo; vazio não", () => {
    expect(canCloseDay({ total: 5000, staffCharges: [] })).toBe(true);
    expect(canCloseDay({ total: 0, staffCharges: [{ id: "c", staffId: "s1", name: "Ana", cents: 900 }] })).toBe(true);
    expect(canCloseDay({ total: 0 })).toBe(false);
    expect(canCloseDay({ total: 0, staffCharges: [] })).toBe(false);
  });
});

describe("consumo da equipe: o dia da conta (para abrir em Pedidos → Contas)", () => {
  it("guarda o dia de trabalho da conta só se for data válida", () => {
    const base = { contaId: "a", numbers: [1001], tables: [], cents: 100, totalCents: 100, items: [] };
    const [c] = sanitizeStaffCharges([{ id: "c", staffId: "s1", name: "Ana", cents: 100, from: [{ ...base, workday: "2026-12-09" }, { ...base, contaId: "b", workday: "ontem" }] }]);
    expect(c.from?.[0].workday).toBe("2026-12-09");
    expect(c.from?.[1]).not.toHaveProperty("workday");
  });
});
