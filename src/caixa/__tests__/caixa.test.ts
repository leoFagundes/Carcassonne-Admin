import { describe, expect, it } from "vitest";
import { amountToInput, parseAmountExpr, parsePercent } from "../amounts";
import { businessDate, monthDates, shiftMonth, weeksOfMonth } from "../dates";
import { DEFAULT_CASH_SETTINGS, DEFAULT_METHODS, sanitizeCashDay, sanitizeCashSettings } from "../defaults";
import { dayTotals, goalPace, monthSummary, resolveGoal, splitByShares, splitRepique, staffForDate } from "../calc";
import type { CashDay, CashStaff } from "../types";

const snaps = DEFAULT_METHODS.map(({ id, name, code, kind, feeBps }) => ({ id, name, code, kind, feeBps }));
const day = (date: string, amounts: Record<string, number>, extra: Partial<CashDay> = {}): CashDay => ({
  date,
  amounts,
  methods: snaps,
  repique: 0,
  customers: 0,
  staff: [],
  ...extra,
});

describe("valores digitados", () => {
  it("aceita soma, vírgula e milhar; vazio é zero; inválido é null", () => {
    expect(parseAmountExpr("100+52,30")).toBe(15230);
    expect(parseAmountExpr("1.012,51")).toBe(101251);
    expect(parseAmountExpr(" R$ 90,4 ")).toBe(9040);
    expect(parseAmountExpr("")).toBe(0);
    expect(parseAmountExpr("abc")).toBeNull();
    expect(parseAmountExpr("-5")).toBeNull();
    expect(parseAmountExpr("10+")).toBeNull();
    expect(amountToInput(101251)).toBe("1012,51");
    expect(amountToInput(0)).toBe("");
  });

  it("taxa em % vira pontos-base", () => {
    expect(parsePercent("2,5")).toBe(250);
    expect(parsePercent("4.17")).toBe(417);
    expect(parsePercent("101")).toBeNull();
    expect(parsePercent("x")).toBeNull();
  });
});

describe("datas", () => {
  it("antes da virada conta para o dia anterior", () => {
    // 01:30 em Brasília (04:30 UTC) do dia 05/12
    expect(businessDate(new Date("2026-12-05T04:30:00Z"), 6)).toBe("2026-12-04");
    expect(businessDate(new Date("2026-12-05T13:00:00Z"), 6)).toBe("2026-12-05");
  });

  it("dias e semanas do mês", () => {
    expect(monthDates("2026-11")).toHaveLength(30);
    expect(monthDates("2028-02")).toHaveLength(29);
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    // Novembro/2026 começa num domingo; semana de segunda
    const weeks = weeksOfMonth("2026-11", 1);
    expect(weeks[0]).toEqual({ start: "2026-11-01", end: "2026-11-01" });
    expect(weeks[1]).toEqual({ start: "2026-11-02", end: "2026-11-08" });
    expect(weeks.at(-1)).toEqual({ start: "2026-11-30", end: "2026-11-30" });
  });
});

describe("configuração", () => {
  it("nunca salva → padrão com os códigos da planilha", () => {
    const s = sanitizeCashSettings(undefined);
    expect(s).toBe(DEFAULT_CASH_SETTINGS);
    expect(s.methods.map((m) => m.code)).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 10, 100]);
    expect(s.methods.find((m) => m.code === 5)?.feeBps).toBe(417);
  });

  it("limpa lixo e mantém o que é válido", () => {
    const s = sanitizeCashSettings({
      methods: [{ id: "x", name: " Vale ", kind: "nada", feeBps: 99999, code: 0 }, { id: "", name: "sem id" }],
      staff: [{ id: "a", name: "Ana", weekdays: [6, 0, 6, 9], shares: 1.5 }],
      weekStartsOn: 9,
    });
    expect(s.methods).toEqual([{ id: "x", name: "Vale", kind: "outro", feeBps: 0, active: true, order: 0 }]);
    expect(s.staff).toEqual([{ id: "a", name: "Ana", active: true, weekdays: [0, 6], shares: 1.5 }]);
    expect(s.weekStartsOn).toBe(1);
  });

  it("dia inválido é descartado", () => {
    expect(sanitizeCashDay("ontem", { amounts: {} })).toBeNull();
    expect(sanitizeCashDay("2026-11-04", { amounts: { pix: 9040, x: -1 }, repique: 10 })?.amounts).toEqual({ pix: 9040 });
  });
});

describe("contas do dia", () => {
  it("dia 04/11 da planilha", () => {
    const t = dayTotals(
      day("2026-11-04", { "credito-visa": 101251, "credito-master": 93956, "debito-master": 11220, pix: 9040 }, { repique: 16087, customers: 35 }),
    );
    expect(t.total).toBe(215467);
    expect(t.sales).toBe(199380);
    expect(t.byKind.credito).toBe(195207);
    expect(t.byKind.debito).toBe(11220);
    expect(t.byKind.pix).toBe(9040);
    expect(t.fees).toBe(2531 + 2349 + 146);
    expect(t.net).toBe(t.total - t.fees);
    expect(t.ticket).toBe(6156);
    // Ticket real: sem o repique (1.993,80 ÷ 35)
    expect(t.ticketReal).toBe(5697);
  });

  it("sem clientes, sem ticket", () => {
    const t = dayTotals(day("2026-11-04", { pix: 9040 }));
    expect(t.ticket).toBeNull();
    expect(t.ticketReal).toBeNull();
  });

  it("instantâneo: o dia usa a taxa de quando foi fechado", () => {
    const old = day("2026-11-04", { "credito-visa": 10000 }, { methods: [{ id: "credito-visa", name: "Crédito Visa", kind: "credito", feeBps: 200 }] });
    expect(dayTotals(old).fees).toBe(200);
  });

  it("valor de forma fora do instantâneo vai para Outros sem taxa", () => {
    const t = dayTotals(day("2026-11-04", { sumiu: 500 }, { methods: [] }));
    expect(t.byKind.outro).toBe(500);
    expect(t.fees).toBe(0);
  });
});

// Novembro/2026 da planilha: repique de cada dia aberto (quarta a domingo)
const NOV_REPIQUE: [number, number][] = [
  [1, 46665], [4, 16087], [5, 5920], [6, 46381], [7, 65269], [8, 45190], [11, 20839], [12, 23040], [13, 50470],
  [14, 55299], [15, 41238], [18, 10950], [19, 31570], [20, 63984], [21, 57500], [22, 9730], [25, 28680], [26, 13630],
  [27, 40030], [28, 67860], [29, 41435],
];
const FIXED: CashStaff[] = ["Ana", "Bia", "Caio", "Duda", "Edu"].map((name) => ({
  id: name.toLowerCase(),
  name,
  active: true,
  weekdays: [0, 3, 4, 5, 6],
  shares: 1,
}));
const WEEKEND: CashStaff = { id: "davi", name: "Davi", active: true, weekdays: [0, 5, 6], shares: 1 };

describe("repique", () => {
  const days = NOV_REPIQUE.map(([d, repique]) => {
    const date = `2026-11-${String(d).padStart(2, "0")}`;
    return day(date, { dinheiro: repique * 10 }, { repique, staff: staffForDate([...FIXED, WEEKEND], date) });
  });

  it("escala: quarta só os fixos, sexta com o Davi", () => {
    expect(staffForDate([...FIXED, WEEKEND], "2026-11-04")).toHaveLength(5);
    expect(staffForDate([...FIXED, WEEKEND], "2026-11-06")).toHaveLength(6);
    expect(staffForDate([...FIXED, { ...WEEKEND, active: false }], "2026-11-06")).toHaveLength(5);
  });

  it("dá o mesmo que a planilha de novembro (fixo R$ 1.353,18, fim de semana R$ 1.051,75)", () => {
    const split = splitRepique(days);
    expect(split.total).toBe(781767);
    const ana = split.staff.find((s) => s.id === "ana")!;
    const davi = split.staff.find((s) => s.id === "davi")!;
    expect(Math.abs(ana.amount - 135318)).toBeLessThanOrEqual(21);
    expect(Math.abs(davi.amount - 105175)).toBeLessThanOrEqual(21);
    expect(davi.days).toBe(13);
    // Centavo de sobra gira: os 5 fixos ficam a no máximo poucos centavos um do outro
    const fixed = split.staff.filter((p) => p.id !== "davi").map((p) => p.amount);
    expect(Math.max(...fixed) - Math.min(...fixed)).toBeLessThanOrEqual(4);
    // Nada se perde no arredondamento
    expect(split.staff.reduce((s, p) => s + p.amount, 0)).toBe(781767);
  });

  it("partes diferentes e centavos exatos", () => {
    expect(splitByShares(1000, [1.5, 1])).toEqual([600, 400]);
    expect(splitByShares(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitByShares(100, [])).toEqual([]);
    // Empate: o centavo de sobra começa na posição pedida
    expect(splitByShares(100, [1, 1, 1], 1)).toEqual([33, 34, 33]);
    expect(splitByShares(100, [1, 1, 1], 5)).toEqual([33, 33, 34]);
  });

  it("dia sem equipe fica como não dividido", () => {
    const split = splitRepique([day("2026-11-04", {}, { repique: 5000 })]);
    expect(split.unassigned).toBe(5000);
    expect(split.days[0].unassigned).toBe(true);
  });
});

describe("mês", () => {
  it("soma, meta, participação e semanas", () => {
    const days = [
      day("2026-11-04", { "credito-visa": 100000, pix: 50000 }, { repique: 10000, customers: 20 }),
      day("2026-11-06", { dinheiro: 20000 }, { repique: 2000, customers: 5 }),
      day("2026-10-31", { dinheiro: 99999 }),
    ];
    const m = monthSummary(days, { month: "2026-11", goal: 500000, participations: [{ id: "p", name: "Participação", bps: 100 }], weekStartsOn: 1 });
    expect(m.days).toHaveLength(2);
    expect(m.total).toBe(170000);
    expect(m.sales).toBe(158000);
    expect(m.openDays).toBe(2);
    expect(m.ticket).toBe(6800);
    expect(m.ticketReal).toBe(6320);
    expect(m.customersPerDay).toBe(12.5);
    expect(m.goalRatio).toBeCloseTo(0.316);
    expect(m.participations[0].amount).toBe(1580);
    expect(m.byKind).toMatchObject({ credito: 100000, pix: 50000, dinheiro: 20000 });
    expect(m.weeks[1]).toMatchObject({ start: "2026-11-02", end: "2026-11-08", repique: 12000, days: 2 });
  });

  it("médias por cliente ignoram dias sem clientes preenchidos", () => {
    const days = [
      day("2026-11-04", { pix: 100000 }, { repique: 10000, customers: 20 }),
      // Dia sem clientes: entra na arrecadação, mas não no ticket nem em clientes por dia
      day("2026-11-05", { pix: 300000 }, { repique: 30000 }),
    ];
    const m = monthSummary(days, { month: "2026-11", goal: 0, participations: [], weekStartsOn: 1 });
    expect(m.total).toBe(400000);
    expect(m.openDays).toBe(2);
    expect(m.customerDays).toBe(1);
    expect(m.customersPerDay).toBe(20);
    expect(m.ticket).toBe(5000);
    expect(m.ticketReal).toBe(4500);
  });

  it("mês sem nenhum cliente preenchido", () => {
    const m = monthSummary([day("2026-11-04", { pix: 100000 })], { month: "2026-11", goal: 0, participations: [], weekStartsOn: 1 });
    expect(m.customersPerDay).toBeNull();
    expect(m.ticket).toBeNull();
    expect(m.ticketReal).toBeNull();
  });
});

describe("meta do mês", () => {
  it("usa a do mês; sem ela, a do mês anterior; depois a padrão antiga", () => {
    expect(resolveGoal(9000000, 6500000, 100)).toEqual({ goal: 9000000, source: "mes" });
    expect(resolveGoal(0, 6500000, 100)).toEqual({ goal: 0, source: "nenhuma" });
    expect(resolveGoal(undefined, 6500000, 100)).toEqual({ goal: 6500000, source: "anterior" });
    expect(resolveGoal(undefined, undefined, 100)).toEqual({ goal: 100, source: "padrao" });
    expect(resolveGoal(undefined, 0, 0)).toEqual({ goal: 0, source: "nenhuma" });
  });

  it("ritmo: dias abertos que faltam, valor por dia e projeção", () => {
    // Dezembro/2026: hoje é 28 (seg); o pub não abre na segunda (1)
    const pace = goalPace({
      goal: 100000,
      sales: 40000,
      ym: "2026-12",
      today: "2026-12-28",
      closedDates: ["2026-12-04", "2026-12-05"],
      closedWeekdays: new Set([1]),
    });
    // Faltam 29, 30 e 31 (28 é segunda)
    expect(pace).toEqual({ remaining: 60000, daysLeft: 3, perDay: 20000, projection: 40000 + 20000 * 3 });
  });

  it("dia de hoje já fechado não conta; meta batida não pede nada por dia", () => {
    const pace = goalPace({ goal: 30000, sales: 40000, ym: "2026-12", today: "2026-12-31", closedDates: ["2026-12-31"], closedWeekdays: new Set() });
    expect(pace).toMatchObject({ remaining: 0, daysLeft: 0, perDay: null, projection: 40000 });
  });

  it("mês passado não tem dias pela frente; sem meta não há ritmo", () => {
    expect(goalPace({ goal: 50000, sales: 40000, ym: "2026-11", today: "2026-12-06", closedDates: ["2026-11-02"], closedWeekdays: new Set() })).toMatchObject({
      remaining: 10000,
      daysLeft: 0,
      perDay: null,
    });
    expect(goalPace({ goal: 0, sales: 1, ym: "2026-12", today: "2026-12-06", closedDates: [], closedWeekdays: new Set() })).toBeNull();
  });
});

describe("participação antiga", () => {
  it("a Participação 1% que vinha pronta deixa de valer; outra porcentagem continua", () => {
    const s = sanitizeCashSettings({
      participations: [
        { id: "participacao", name: "Participação", bps: 100 },
        { id: "part-x", name: "Bônus do gerente", bps: 150 },
      ],
    });
    expect(s.participations).toEqual([{ id: "part-x", name: "Bônus do gerente", bps: 150 }]);
    expect(DEFAULT_CASH_SETTINGS.participations).toEqual([]);
  });
});
