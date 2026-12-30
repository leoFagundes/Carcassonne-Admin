import { describe, expect, it } from "vitest";
import { avgPrepMinutes, cardProgress, doneKey, itemKey, PREP_KEEP_MS, prepCards, prepLevel, prepTotals, pruneDone, sanitizePrepState, sortCards, tableQueue } from "../preparo";
import { DEFAULT_CLOSING_RULES, sanitizeClosingRules } from "../closingRules";
import { rulesSummary } from "../rulesSummary";
import type { ComandaOrder, OrderLine } from "../orders";

const line = (key: string, name: string, qty: number, sector: string | null, extra: Partial<OrderLine> = {}): OrderLine => ({
  key,
  kind: "item",
  refId: key,
  optionId: "o",
  code: 1,
  name,
  qty,
  unitCents: 1000,
  addons: [],
  side: null,
  notes: "",
  sector,
  parts: [],
  ...extra,
});

const order = (id: string, createdAt: number, items: OrderLine[], extra: Partial<ComandaOrder> = {}): ComandaOrder => ({
  id,
  comandaId: `c-${id}`,
  number: 1001,
  table: 5,
  treino: false,
  createdAt,
  createdBy: "u",
  waiterName: "Ana",
  totalCents: 0,
  items,
  printJobIds: [],
  canceled: {},
  moved: {},
  transfer: null,
  ...extra,
});

const SECTORS = ["Bar", "Cozinha"];
const T0 = 1_000_000;

describe("tela de preparo: cartões", () => {
  const mixed = order("o1", T0, [line("a", "Batata frita", 2, "Cozinha", { notes: "sem sal" }), line("b", "Chopp", 3, "Bar"), line("c", "Coca", 1, "-")]);

  it("Todos: um cartão por envio, com cada setor separado (na ordem dos setores) e sem o que não imprime", () => {
    const cards = prepCards([mixed], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ orderId: "o1", number: 1001, table: 5, waiterName: "Ana", createdAt: T0, allCanceled: false });
    expect(cards[0].sectors.map((s) => [s.sector, s.items])).toEqual([
      ["Bar", [{ qty: 3, name: "Chopp" }]],
      ["Cozinha", [{ qty: 2, name: "Batata frita", notes: "sem sal" }]],
    ]);
    expect(cards[0].sectors[0].doneKey).toBe(doneKey("o1", "Bar"));
  });

  it("um setor: só o que sai nele (maiúsculas não importam); envio sem nada dele não aparece", () => {
    const cozinha = prepCards([mixed, order("o2", T0, [line("d", "Chopp", 1, "Bar")])], { sectorOrder: SECTORS, sector: "cozinha", done: {} });
    expect(cozinha.map((c) => c.orderId)).toEqual(["o1"]);
    expect(cozinha[0].sectors.map((s) => s.sector)).toEqual(["Cozinha"]);
  });

  it("Pronto: some o setor pronto; com todos prontos, o envio some", () => {
    const done = { [doneKey("o1", "Bar")]: T0 };
    const todos = prepCards([mixed], { sectorOrder: SECTORS, sector: null, done });
    expect(todos[0].sectors.map((s) => s.sector)).toEqual(["Cozinha"]);
    expect(prepCards([mixed], { sectorOrder: SECTORS, sector: "Bar", done })).toEqual([]);
    expect(prepCards([mixed], { sectorOrder: SECTORS, sector: null, done: { ...done, [doneKey("o1", "Cozinha")]: T0 } })).toEqual([]);
  });

  it("cancelado: tira da quantidade e mostra riscado o que não é mais para fazer", () => {
    const o = order("o3", T0, [line("a", "Batata frita", 3, "Cozinha"), line("b", "Pastel", 1, "Cozinha")], {
      canceled: { a: [{ qty: 1, byName: "Gerente", at: T0 + 1, reason: "Cliente desistiu" }], b: [{ qty: 1, byName: "Gerente", at: T0 + 1 }] },
    });
    const [card] = prepCards([o], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(card.sectors[0].items).toEqual([
      { qty: 2, name: "Batata frita" },
      { qty: 1, name: "Batata frita", canceled: true },
      { qty: 1, name: "Pastel", canceled: true },
    ]);
    expect(card.allCanceled).toBe(false);
    const all = order("o4", T0, [line("b", "Pastel", 1, "Cozinha")], { canceled: { b: [{ qty: 1, byName: "G", at: T0 }] } });
    expect(prepCards([all], { sectorOrder: SECTORS, sector: null, done: {} })[0].allCanceled).toBe(true);
  });

  it("combo sai repartido pelas partes; observação da comanda vai no topo do setor", () => {
    const combo = line("k", "Happy", 1, null, {
      kind: "combo",
      parts: [
        { slotId: "1", label: "Porção", qty: 1, itemId: "batata", optionId: "o", name: "Batata frita", sector: "Cozinha" },
        { slotId: "2", label: "Chopp", qty: 2, itemId: "chopp", optionId: "o", name: "Chopp", sector: "Bar" },
      ],
    });
    const obs = line("n", "cliente alérgico", 1, "Cozinha", { tag: "obs" });
    const [card] = prepCards([order("o5", T0, [combo, obs])], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(card.sectors).toEqual([
      { sector: "Bar", doneKey: doneKey("o5", "Bar"), items: [{ qty: 2, name: "Chopp", notes: "Combo Happy" }] },
      { sector: "Cozinha", doneKey: doneKey("o5", "Cozinha"), items: [{ qty: 1, name: "OBS: cliente alérgico", obs: true }, { qty: 1, name: "Batata frita", notes: "Combo Happy" }] },
    ]);
  });

  it("não entram: envio de transferência (o item já foi pedido na outra comanda), treino e envio sem hora", () => {
    const list = [
      order("t", T0, [line("a", "Chopp", 1, "Bar")], { transfer: { fromNumber: 1002, fromOrderId: "x" } }),
      order("tr", T0, [line("a", "Chopp", 1, "Bar")], { treino: true }),
      order("sem", T0, [line("a", "Chopp", 1, "Bar")], { createdAt: null }),
    ];
    expect(prepCards(list, { sectorOrder: SECTORS, sector: null, done: {} })).toEqual([]);
  });
});

describe("tela de preparo: cor pelo tempo, ordem e prontos guardados", () => {
  const rule = { warnMinutes: 30, lateMinutes: 60 };
  it("verde até o amarelo, amarelo até o vermelho", () => {
    expect(prepLevel(T0, T0 + 29 * 60_000, rule)).toBe("ok");
    expect(prepLevel(T0, T0 + 30 * 60_000, rule)).toBe("atencao");
    expect(prepLevel(T0, T0 + 59 * 60_000, rule)).toBe("atencao");
    expect(prepLevel(T0, T0 + 60 * 60_000, rule)).toBe("atrasado");
  });

  it("mais antigos ou mais novos primeiro (empate: pela comanda)", () => {
    const cards = prepCards(
      [order("b", T0 + 10, [line("a", "X", 1, "Bar")], { number: 1002 }), order("a", T0, [line("a", "X", 1, "Bar")]), order("c", T0 + 10, [line("a", "X", 1, "Bar")], { number: 1001 })],
      { sectorOrder: SECTORS, sector: null, done: {} },
    );
    expect(sortCards(cards, "antigos").map((c) => c.orderId)).toEqual(["a", "c", "b"]);
    expect(sortCards(cards, "novos").map((c) => c.orderId)).toEqual(["c", "b", "a"]);
  });

  it("prioridade: as priorizadas vêm primeiro (entre elas, a mesma ordem das outras)", () => {
    const cards = prepCards(
      [order("a", T0, [line("a", "X", 1, "Bar")]), order("b", T0 + 10, [line("a", "X", 1, "Bar")]), order("c", T0 + 20, [line("a", "X", 1, "Bar")])],
      { sectorOrder: SECTORS, sector: null, done: {} },
    );
    expect(sortCards(cards, "antigos", { c: T0 + 99 }).map((c) => c.orderId)).toEqual(["c", "a", "b"]);
    expect(sortCards(cards, "antigos", { c: T0, b: T0 }).map((c) => c.orderId)).toEqual(["b", "c", "a"]);
    expect(sortCards(cards, "novos", { a: T0 }).map((c) => c.orderId)).toEqual(["a", "c", "b"]);
  });

    it("prontos guardados no aparelho somem depois de um dia", () => {
    const now = T0 + PREP_KEEP_MS + 10;
    expect(pruneDone({ velho: T0, novo: now - 1000 }, now)).toEqual({ novo: now - 1000 });
  });
});

describe("tela de preparo: itens riscados (feitos)", () => {
  it("cada item tem uma chave própria, mesmo repetido no setor", () => {
    const o = order("o1", T0, [line("a", "Chopp", 1, "Bar"), line("b", "Chopp", 1, "Bar"), line("c", "Chopp", 1, "Bar", { notes: "sem espuma" })]);
    const [card] = prepCards([o], { sectorOrder: SECTORS, sector: null, done: {} });
    const keys = card.sectors[0].items.map((_, i) => itemKey(card.orderId, card.sectors[0], i));
    expect(new Set(keys).size).toBe(3);
    expect(keys[0].startsWith("o1|bar|")).toBe(true);
  });

  it("a chave do item não muda quando outra unidade é cancelada depois", () => {
    const before = order("o1", T0, [line("a", "Batata", 2, "Cozinha"), line("b", "Pastel", 1, "Cozinha")]);
    const after = { ...before, canceled: { a: [{ qty: 1, byName: "G", at: T0 }] } };
    const keyOf = (o: ComandaOrder, name: string) => {
      const [card] = prepCards([o], { sectorOrder: SECTORS, sector: null, done: {} });
      const s = card.sectors[0];
      return itemKey(o.id, s, s.items.findIndex((i) => i.name === name && !i.canceled));
    };
    expect(keyOf(after, "Batata")).toBe(keyOf(before, "Batata"));
    expect(keyOf(after, "Pastel")).toBe(keyOf(before, "Pastel"));
  });

  it("progresso do cartão: conta só o que é para fazer (sem observação nem cancelado)", () => {
    const o = order("o1", T0, [line("a", "Batata", 2, "Cozinha"), line("b", "Chopp", 1, "Bar"), line("n", "alérgico", 1, "Cozinha", { tag: "obs" }), line("x", "Pastel", 1, "Cozinha")], {
      canceled: { x: [{ qty: 1, byName: "G", at: T0 }] },
    });
    const [card] = prepCards([o], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(cardProgress(card, {})).toEqual({ done: 0, total: 2 });
    const bar = card.sectors[0];
    expect(cardProgress(card, { [itemKey("o1", bar, 0)]: T0 })).toEqual({ done: 1, total: 2 });
  });
});

describe("tela de preparo: comanda cancelada", () => {
  const o1 = order("o1", T0, [line("a", "Batata", 2, "Cozinha"), line("b", "Chopp", 1, "Bar")]);
  const o2 = order("o2", T0, [line("a", "Pastel", 1, "Cozinha")], { comandaId: "c-outra", number: 1002 });
  const canceledComandas = { "c-o1": { at: T0 + 5, reason: "Cliente desistiu" } };

  it("os envios da comanda cancelada ficam na tela marcados, com a hora e o motivo", () => {
    const cards = prepCards([o1, o2], { sectorOrder: SECTORS, sector: null, done: {}, canceledComandas });
    expect(cards.map((c) => [c.orderId, c.comandaCanceled])).toEqual([
      ["o1", { at: T0 + 5, reason: "Cliente desistiu" }],
      ["o2", null],
    ]);
    expect(cards[0].comandaId).toBe("c-o1");
  });

  it("os totais não contam a comanda cancelada", () => {
    const cards = prepCards([o1, o2], { sectorOrder: SECTORS, sector: null, done: {}, canceledComandas });
    expect(prepTotals(cards, {})).toEqual([{ name: "Pastel", qty: 1 }]);
  });

  it("depois do Pronto (Tirar da tela), o cartão some como os outros", () => {
    const done = { [doneKey("o1", "Bar")]: T0, [doneKey("o1", "Cozinha")]: T0 };
    expect(prepCards([o1], { sectorOrder: SECTORS, sector: null, done, canceledComandas })).toEqual([]);
  });
});

describe("tela de preparo: item transferido e comanda que mudou de mesa", () => {
  const moved = { qty: 1, byName: "Ana", at: T0 + 5, toNumber: 1005, toOrderId: "t1" };
  const o1 = order("o1", T0, [line("a", "Batata", 3, "Cozinha")], { moved: { a: [moved] } });
  const t1 = order("t1", T0 + 5, [line("a", "Batata", 1, "Cozinha")], { comandaId: "c-1005", number: 1005, table: 8, transfer: { fromNumber: 1001, fromOrderId: "o1" } });

  it("o que foi transferido continua no cartão (ainda é para fazer), dizendo para qual comanda e mesa vai", () => {
    const [card] = prepCards([o1, t1], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(card.sectors[0].items).toEqual([
      { qty: 2, name: "Batata" },
      { qty: 1, name: "Batata", movedTo: "comanda 1005 · mesa 8" },
    ]);
    expect(prepTotals([card], {})).toEqual([{ name: "Batata", qty: 3 }]);
  });

  it("sem o envio de destino na tela: só o número da comanda", () => {
    const [card] = prepCards([o1], { sectorOrder: SECTORS, sector: null, done: {} });
    expect(card.sectors[0].items[1]).toEqual({ qty: 1, name: "Batata", movedTo: "comanda 1005" });
  });

  it("a chave do item que ficou não muda com a transferência", () => {
    const before = prepCards([{ ...o1, moved: {} }], { sectorOrder: SECTORS, sector: null, done: {} })[0];
    const after = prepCards([o1, t1], { sectorOrder: SECTORS, sector: null, done: {} })[0];
    expect(itemKey("o1", after.sectors[0], 0)).toBe(itemKey("o1", before.sectors[0], 0));
  });

  it("comanda que mudou de mesa: o cartão mostra a mesa de agora, e a fila da mesa usa ela", () => {
    const a = order("a", T0, [line("a", "X", 1, "Bar")], { comandaId: "c-a", table: 5 });
    const b = order("b", T0 + 10, [line("a", "X", 1, "Bar")], { comandaId: "c-b", table: 8 });
    const cards = prepCards([a, b], { sectorOrder: SECTORS, sector: null, done: {}, currentTables: { "c-a": 8, "c-b": 8 } });
    expect(cards.map((c) => [c.table, c.nowTable])).toEqual([
      [5, 8],
      [8, null],
    ]);
    expect(tableQueue(cards)).toEqual({ a: { pos: 1, total: 2 }, b: { pos: 2, total: 2 } });
  });
});

describe("regra da tela de preparo", () => {
  const base = { enabled: false, warnMinutes: 30, lateMinutes: 60, totals: false, fontSize: "normal", sound: "nenhum" };
  it("vem desligada, com amarelo em 30 min e vermelho em 1h, sem totais, letra normal e sem som", () => {
    expect(DEFAULT_CLOSING_RULES.preparo).toEqual(base);
    expect(sanitizeClosingRules({}).preparo).toEqual(base);
    expect(sanitizeClosingRules({ preparo: { enabled: true, warnMinutes: 20, lateMinutes: 45, totals: true, fontSize: "grande", sound: "sino" } }).preparo).toEqual({
      enabled: true,
      warnMinutes: 20,
      lateMinutes: 45,
      totals: true,
      fontSize: "grande",
      sound: "sino",
    });
  });
  it("vermelho antes do amarelo (ou fora dos limites) volta ao padrão", () => {
    expect(sanitizeClosingRules({ preparo: { enabled: true, warnMinutes: 50, lateMinutes: 40 } }).preparo).toEqual({ ...base, enabled: true });
    expect(sanitizeClosingRules({ preparo: { enabled: true, warnMinutes: 1, lateMinutes: 9999 } }).preparo).toEqual({ ...base, enabled: true });
  });
  it("letra e som desconhecidos voltam ao padrão", () => {
    const r = sanitizeClosingRules({ preparo: { enabled: true, fontSize: "gigante", sound: "sirene", totals: "sim" } }).preparo;
    expect([r.fontSize, r.sound, r.totals]).toEqual(["normal", "nenhum", false]);
  });
  it("resumo da regra", () => {
    const on = { ...DEFAULT_CLOSING_RULES.preparo, enabled: true, warnMinutes: 20, lateMinutes: 90 };
    expect(rulesSummary(DEFAULT_CLOSING_RULES).preparo).toBe("desligada");
    expect(rulesSummary({ ...DEFAULT_CLOSING_RULES, preparo: on }).preparo).toBe("amarelo em 20 min · vermelho em 1h30");
    expect(rulesSummary({ ...DEFAULT_CLOSING_RULES, preparo: { ...on, totals: true, sound: "bipe" } }).preparo).toBe("amarelo em 20 min · vermelho em 1h30 · totais · som: Bipe");
  });
});

describe("tela de preparo: alterado, mesa, totais e tempo médio", () => {
  const all = (orders: ComandaOrder[], sector: string | null = null) => prepCards(orders, { sectorOrder: SECTORS, sector, done: {} });

  it("alterado: hora do último cancelamento do que está no cartão", () => {
    expect(all([order("o1", T0, [line("a", "Batata", 2, "Cozinha")])])[0].changedAt).toBeNull();
    const o = order("o2", T0, [line("a", "Batata", 2, "Cozinha"), line("b", "Chopp", 1, "Bar")], {
      canceled: { a: [{ qty: 1, byName: "G", at: T0 + 5 }, { qty: 1, byName: "G", at: T0 + 9 }] },
    });
    expect(all([o])[0].changedAt).toBe(T0 + 9);
    // No Bar nada mudou
    expect(all([o], "Bar")[0].changedAt).toBeNull();
  });

  it("mesa com mais de um envio na fila: posição de cada um (o mais antigo é o 1º)", () => {
    const cards = all([
      order("a", T0 + 20, [line("a", "X", 1, "Bar")], { table: 5 }),
      order("b", T0, [line("a", "X", 1, "Bar")], { table: 5 }),
      order("c", T0, [line("a", "X", 1, "Bar")], { table: 8 }),
    ]);
    expect(tableQueue(cards)).toEqual({ b: { pos: 1, total: 2 }, a: { pos: 2, total: 2 } });
  });

  it("totais: soma o que falta fazer pelo nome (sem observação, cancelado nem riscado), o maior primeiro", () => {
    const cards = all([
      order("o1", T0, [line("a", "Batata", 2, "Cozinha", { notes: "sem sal" }), line("b", "Chopp", 1, "Bar"), line("n", "alérgico", 1, "Cozinha", { tag: "obs" })]),
      order("o2", T0, [line("a", "Batata", 1, "Cozinha"), line("b", "Chopp", 3, "Bar"), line("x", "Pastel", 1, "Cozinha")], { canceled: { x: [{ qty: 1, byName: "G", at: T0 }] } }),
    ]);
    expect(prepTotals(cards, {})).toEqual([
      { name: "Chopp", qty: 4 },
      { name: "Batata", qty: 3 },
    ]);
    const bar = cards[0].sectors[0];
    // Empate: pelo nome
    expect(prepTotals(cards, { [itemKey("o1", bar, 0)]: T0 })).toEqual([
      { name: "Batata", qty: 3 },
      { name: "Chopp", qty: 3 },
    ]);
  });

  it("tempo médio do envio ao pronto, em minutos (sem prontos: nada)", () => {
    expect(avgPrepMinutes([])).toBeNull();
    expect(avgPrepMinutes([{ createdAt: T0, at: T0 + 10 * 60_000 }, { createdAt: T0, at: T0 + 20 * 60_000 }])).toBe(15);
  });
});

describe("tela de preparo: estado compartilhado entre os aparelhos", () => {
  it("só guarda números nos três mapas; o resto vira vazio", () => {
    expect(sanitizePrepState(undefined)).toEqual({ done: {}, priority: {}, checked: {}, canceled: {} });
    expect(sanitizePrepState({ done: { "o1|bar": T0, ruim: "x" }, priority: { o1: T0 }, checked: null, outro: 1 })).toEqual({
      done: { "o1|bar": T0 },
      priority: { o1: T0 },
      checked: {},
      canceled: {},
    });
  });

  it("comandas canceladas: hora e motivo; o que vier errado fica de fora", () => {
    expect(sanitizePrepState({ canceled: { c1: { at: T0, reason: "Cliente desistiu" }, c2: { at: "x" }, c3: 5 } }).canceled).toEqual({
      c1: { at: T0, reason: "Cliente desistiu" },
    });
  });
});

describe("conta fechada sai da tela de preparo", () => {
  const opts = { sectorOrder: SECTORS, sector: null, done: {}, hideClosed: true };
  it("some quando a comanda não está mais aberta; antes de a lista chegar, nada some", () => {
    const os = [order("1", T0, [line("a", "Chopp", 1, "Bar")]), order("2", T0, [line("b", "Suco", 1, "Bar")])];
    expect(prepCards(os, { ...opts, currentTables: { "c-1": 5 } }).map((c) => c.orderId)).toEqual(["1"]);
    expect(prepCards(os, { ...opts, hideClosed: false, currentTables: {} })).toHaveLength(2);
  });
  it("comanda cancelada continua, com o aviso", () => {
    const os = [order("1", T0, [line("a", "Chopp", 1, "Bar")])];
    const [c] = prepCards(os, { ...opts, currentTables: {}, canceledComandas: { "c-1": { at: T0, reason: "engano" } } });
    expect(c.comandaCanceled?.reason).toBe("engano");
  });
  it("o que passou para uma comanda ainda aberta continua para fazer", () => {
    const os = [
      order("1", T0, [line("a", "Chopp", 1, "Bar"), line("b", "Batata", 2, "Cozinha")], { moved: { b: [{ qty: 1, byName: "X", at: T0, toNumber: 1005, toOrderId: "t" }] } }),
      order("t", T0, [line("b", "Batata", 1, "Cozinha")], { transfer: { fromNumber: 1001, fromOrderId: "1" }, number: 1005 }),
    ];
    const [c, ...rest] = prepCards(os, { ...opts, currentTables: { "c-t": 8 } });
    expect(rest).toEqual([]);
    expect(c.sectors.flatMap((s) => s.items)).toEqual([{ qty: 1, name: "Batata", movedTo: "comanda 1005 · mesa 8" }]);
    expect(prepCards(os, { ...opts, currentTables: {} })).toEqual([]);
  });
});
