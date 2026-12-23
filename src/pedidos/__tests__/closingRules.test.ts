import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES, PREP_SOUNDS, consumoRuleFor, entradaPriceFor, sanitizeClosingRules, workdayOf } from "../closingRules";

describe("regras de fechamento", () => {
  it("padrão: entrada R$ 25, quarta R$ 20; serviço 10% sem a entrada", () => {
    expect(DEFAULT_CLOSING_RULES.entrada.enabled).toBe(true);
    expect(DEFAULT_CLOSING_RULES.entrada.byWeekday).toEqual([2500, 2500, 2500, 2000, 2500, 2500, 2500]);
    expect(DEFAULT_CLOSING_RULES.service).toEqual({ bps: 1000, onEntrada: false });
    expect(DEFAULT_CLOSING_RULES.consumo.enabled).toBe(false);
    expect(DEFAULT_CLOSING_RULES.combos).toEqual([]);
  });

  it("documento vazio ou estranho vira o padrão", () => {
    expect(sanitizeClosingRules(undefined)).toEqual(DEFAULT_CLOSING_RULES);
    expect(sanitizeClosingRules({ entrada: "x", service: { bps: -5 }, combos: "no" })).toEqual(DEFAULT_CLOSING_RULES);
  });

  it("lê preços por dia, serviço, consumo e combos válidos", () => {
    const r = sanitizeClosingRules({
      entrada: { enabled: true, label: "  Passaporte ", byWeekday: [1000, 1000, 1000, 1500, 1000, 3000, 3000] },
      service: { bps: 1200, onEntrada: true },
      consumo: { enabled: true, everyCents: 10000, mode: "percentual", amount: 5000 },
      combos: [
        { id: "c1", name: "CarcaPromo", priceCents: 7200, active: true, slots: [
          { id: "s1", label: "Bebida", codes: [101, 102, "x", 101], entrada: false },
          { id: "s2", label: "Passaporte", codes: [], entrada: true },
        ] },
        { id: "c2", name: "", priceCents: 100, active: true, slots: [{ id: "s", label: "A", codes: [1] }] },
        { id: "c3", name: "Sem partes", priceCents: 100, active: true, slots: [] },
      ],
      billSector: "Bar",
    });
    expect(r.entrada.label).toBe("Passaporte");
    expect(r.entrada.byWeekday[5]).toBe(3000);
    expect(r.service).toEqual({ bps: 1200, onEntrada: true });
    expect(r.consumo).toMatchObject({ enabled: true, everyCents: 10000, mode: "percentual", amount: 5000, byWeekday: false });
    // Combo sem nome ou sem partes não entra; códigos repetidos/estranhos saem
    expect(r.combos).toHaveLength(1);
    expect(r.combos[0].slots[0].codes).toEqual([101, 102]);
    expect(r.combos[0].slots[1]).toMatchObject({ entrada: true, codes: [] });
    expect(r.billSector).toBe("Bar");
  });

  it("imprimir a conta ao fechar: desligado por padrão", () => {
    expect(sanitizeClosingRules({}).printOnClose).toBe(false);
    expect(sanitizeClosingRules({ printOnClose: true }).printOnClose).toBe(true);
    expect(sanitizeClosingRules({ printOnClose: "sim" }).printOnClose).toBe(false);
    expect(sanitizeClosingRules({}).payByKind).toBe(false);
    expect(sanitizeClosingRules({ payByKind: true }).payByKind).toBe(true);
    expect(sanitizeClosingRules({ payByKind: 1 }).payByKind).toBe(false);
  });

  it("parte de combo sem código e sem entrada não serve: o combo sai", () => {
    const r = sanitizeClosingRules({ combos: [{ id: "c", name: "X", priceCents: 100, active: true, slots: [{ id: "s", label: "A", codes: [], entrada: false }] }] });
    expect(r.combos).toEqual([]);
  });

  it("dia de trabalho: antes das 6h conta como o dia anterior (horário de Brasília)", () => {
    // 2026-12-09 (quarta) 23:30 em Brasília = 02:30Z do dia 10
    expect(workdayOf(Date.parse("2026-12-10T02:30:00Z"))).toBe(3);
    // 2026-12-10 (quinta) 03:00 em Brasília = 06:00Z → ainda é quarta
    expect(workdayOf(Date.parse("2026-12-10T06:00:00Z"))).toBe(3);
    // 2026-12-10 (quinta) 07:00 em Brasília = 10:00Z → quinta
    expect(workdayOf(Date.parse("2026-12-10T10:00:00Z"))).toBe(4);
  });

  it("preço da entrada pelo dia em que a comanda abriu", () => {
    const wed = Date.parse("2026-12-10T02:30:00Z");
    const thu = Date.parse("2026-12-10T22:00:00Z");
    expect(entradaPriceFor(DEFAULT_CLOSING_RULES, wed)).toBe(2000);
    expect(entradaPriceFor(DEFAULT_CLOSING_RULES, thu)).toBe(2500);
    expect(entradaPriceFor({ ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } }, wed)).toBe(0);
  });

  it("desconto por consumo: padrão é a mesma regra todo dia", () => {
    expect(DEFAULT_CLOSING_RULES.consumo.byWeekday).toBe(false);
    expect(DEFAULT_CLOSING_RULES.consumo.days).toHaveLength(7);
  });

  it("desconto por consumo por dia: lê cada dia; dia estranho vira a regra geral", () => {
    const geral = { enabled: true, everyCents: 10000, mode: "valor", amount: 1000 };
    const r = sanitizeClosingRules({
      consumo: {
        ...geral,
        byWeekday: true,
        days: [
          { enabled: false, everyCents: 10000, mode: "valor", amount: 1000 },
          "x",
          geral,
          { enabled: true, everyCents: 5000, mode: "percentual", amount: 10000 },
          geral,
          geral,
          geral,
        ],
      },
    });
    expect(r.consumo.byWeekday).toBe(true);
    expect(r.consumo.days[0].enabled).toBe(false);
    expect(r.consumo.days[1]).toEqual(geral);
    expect(r.consumo.days[3]).toEqual({ enabled: true, everyCents: 5000, mode: "percentual", amount: 10000 });
    // Lista com tamanho errado: os 7 dias copiam a regra geral
    expect(sanitizeClosingRules({ consumo: { ...geral, byWeekday: true, days: [geral] } }).consumo.days).toEqual(Array(7).fill(geral));
  });

  it("regra de consumo do dia em que a conta abriu", () => {
    const wed = Date.parse("2026-12-10T02:30:00Z");
    const thu = Date.parse("2026-12-10T22:00:00Z");
    const geral = { enabled: true, everyCents: 10000, mode: "valor" as const, amount: 1000 };
    const quarta = { enabled: true, everyCents: 5000, mode: "valor" as const, amount: 500 };
    const days = [geral, geral, geral, quarta, { ...geral, enabled: false }, geral, geral];
    const base = { ...DEFAULT_CLOSING_RULES, consumo: { ...geral, byWeekday: false, days } };
    // Mesma regra todo dia
    expect(consumoRuleFor(base, wed)).toEqual(geral);
    // Por dia
    const porDia = { ...base, consumo: { ...base.consumo, byWeekday: true } };
    expect(consumoRuleFor(porDia, wed)).toEqual(quarta);
    expect(consumoRuleFor(porDia, thu).enabled).toBe(false);
    // Desligado no geral desliga todos os dias
    expect(consumoRuleFor({ ...porDia, consumo: { ...porDia.consumo, enabled: false } }, wed).enabled).toBe(false);
  });
});

describe("combo das regras lido do banco: referência dos itens", () => {
  it("guarda a referência das partes; parte só com referência (item sem código) vale", () => {
    const r = sanitizeClosingRules({
      combos: [{ id: "c", name: "Promo", priceCents: 1000, slots: [{ id: "a", label: "Bebida", codes: [], refs: ["refri:o0", "", 5] }, { id: "b", label: "Pizza", codes: [7] }] }],
    });
    expect(r.combos[0].slots[0]).toMatchObject({ codes: [], refs: ["refri:o0"] });
    expect(r.combos[0].slots[1]).not.toHaveProperty("refs");
  });
});

describe("fila de impressão: quanto tempo o pedido espera (regra)", () => {
  it("padrão 6 h; guarda 1, 3, 12, 24 ou sem limite", () => {
    expect(DEFAULT_CLOSING_RULES.printQueueHours).toBe(6);
    expect(sanitizeClosingRules({ printQueueHours: 24 }).printQueueHours).toBe(24);
    expect(sanitizeClosingRules({ printQueueHours: null }).printQueueHours).toBeNull();
    expect(sanitizeClosingRules({ printQueueHours: 7 }).printQueueHours).toBe(6);
  });
});

describe("sons (Preparo e Ao vivo)", () => {
  it("lista: sem som + 9 sons, ids únicos", () => {
    expect(PREP_SOUNDS[0].id).toBe("nenhum");
    expect(PREP_SOUNDS.length).toBe(10);
    expect(new Set(PREP_SOUNDS.map((s) => s.id)).size).toBe(10);
    expect(PREP_SOUNDS.map((s) => s.id)).toEqual(expect.arrayContaining(["campainha", "carrilhao", "marimba", "gota", "moeda", "alerta"]));
  });
  it("som do Ao vivo: desligado por padrão; lido do banco só se existir", () => {
    expect(DEFAULT_CLOSING_RULES.liveSound).toBe("nenhum");
    expect(sanitizeClosingRules({ liveSound: "carrilhao" }).liveSound).toBe("carrilhao");
    expect(sanitizeClosingRules({ liveSound: "trombone" }).liveSound).toBe("nenhum");
    expect(sanitizeClosingRules({ preparo: { enabled: true, sound: "gota" } }).preparo.sound).toBe("gota");
  });
});

describe("mapa das mesas e nome do cliente", () => {
  it("os dois vêm desligados", () => {
    expect(DEFAULT_CLOSING_RULES.liveMap).toBe(false);
    expect(DEFAULT_CLOSING_RULES.customerName).toBe(false);
    expect(sanitizeClosingRules({}).liveMap).toBe(false);
    expect(sanitizeClosingRules({}).customerName).toBe(false);
  });

  it("só liga com true", () => {
    expect(sanitizeClosingRules({ liveMap: true, customerName: true })).toMatchObject({ liveMap: true, customerName: true });
    expect(sanitizeClosingRules({ liveMap: "sim", customerName: 1 })).toMatchObject({ liveMap: false, customerName: false });
  });
});
