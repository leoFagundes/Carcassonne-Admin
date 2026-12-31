import { describe, expect, it } from "vitest";
import type { OrderLine } from "../orders";
import { MAX_ROUND_JOB_ITEMS, roundJobs } from "../tableLaunch";

const item = (name: string, sector: string, qty = 1, notes = ""): OrderLine =>
  ({ key: `${name}${Math.random()}`, kind: "item", refId: name, optionId: "o", code: 1, name, qty, unitCents: 100, addons: [], side: null, notes, sector, parts: [] }) as OrderLine;

describe("papéis da mesa", () => {
  it("soma itens iguais de comandas diferentes, por setor e na ordem dos setores", () => {
    const jobs = roundJobs(
      [
        { number: 1001, lines: [item("Chopp", "Bar"), item("Batata", "Cozinha")] },
        { number: 1002, lines: [item("Chopp", "Bar", 2)] },
      ],
      ["Cozinha", "Bar"],
    );
    expect(jobs).toEqual([
      { sector: "Cozinha", items: [{ qty: 1, name: "Batata" }] },
      { sector: "Bar", items: [{ qty: 3, name: "Chopp" }] },
    ]);
  });
  it("observação diferente não soma", () => {
    const jobs = roundJobs([{ number: 1001, lines: [item("Chopp", "Bar")] }, { number: 1002, lines: [item("Chopp", "Bar", 1, "sem colarinho")] }], ["Bar"]);
    expect(jobs[0].items).toEqual([{ qty: 1, name: "Chopp" }, { qty: 1, name: "Chopp", notes: "sem colarinho" }]);
  });
  it("passou do limite do papel: outro papel do mesmo setor", () => {
    const lines = Array.from({ length: MAX_ROUND_JOB_ITEMS + 1 }, (_, i) => item(`Item ${i}`, "Bar"));
    const jobs = roundJobs([{ number: 1001, lines }], ["Bar"]);
    expect(jobs.map((j) => [j.sector, j.items.length])).toEqual([["Bar", MAX_ROUND_JOB_ITEMS], ["Bar", 1]]);
  });
});

import { addToSelected, copyLine, MAX_JOINED_TABLES, roundTableLabel, sanitizeRoundPrint, MAX_MESA_COMANDAS, moveLine, parseMesaInput, parseTablesInput } from "../tableLaunch";
import { parseComandaInput } from "../orders";
import { clearMesaDraft, parseMesaDraft, readMesaDraft, writeMesaDraft } from "../launchDraft";

describe("mesa digitada", () => {
  it("aceita m42, M42 e m 42", () => {
    expect(parseMesaInput("m42")).toEqual([42]);
    expect(parseMesaInput(" M 7 ")).toEqual([7]);
    expect(parseMesaInput("M 1.2")).toEqual([1, 2]);
    expect(parseMesaInput("m1,2")).toEqual([1, 2]);
  });
  it("recusa o resto, e a comanda continua sendo comanda", () => {
    for (const bad of ["m", "m0", "m1000", "42", "mesa 4", "1001", "m1,2,3,4,5"]) expect(parseMesaInput(bad)).toBeNull();
    expect(parseComandaInput("m42")).toBeNull();
  });
});

describe("quem recebe o quê", () => {
  const groups = [
    { number: 1001, lines: [] },
    { number: 1002, lines: [] },
    { number: 1003, lines: [] },
  ];
  it("põe nas marcadas e deixa as outras", () => {
    const next = addToSelected(groups, [1001, 1003], (ls) => [...ls, item("Chopp", "Bar")]);
    expect(next.map((g) => g.lines.length)).toEqual([1, 0, 1]);
    // Cada comanda com a sua linha (chaves diferentes)
    expect(next[0].lines[0].key).not.toBe(next[2].lines[0].key);
  });
  it("copiar a linha para outras comandas (detalhes escolhidos uma vez)", () => {
    const base = [{ number: 1001, lines: [item("Pizza", "Cozinha", 1, "sem cebola")] }, { number: 1002, lines: [] }];
    const next = copyLine(base, 1001, base[0].lines[0].key, [1002]);
    expect(next[1].lines).toHaveLength(1);
    expect(next[1].lines[0]).toMatchObject({ name: "Pizza", notes: "sem cebola" });
    expect(next[1].lines[0].key).not.toBe(base[0].lines[0].key);
  });
  it("passar a linha para outra comanda junta com a igual", () => {
    const a = item("Chopp", "Bar");
    const b = { ...item("Chopp", "Bar", 2), refId: a.refId };
    const base = [{ number: 1001, lines: [a] }, { number: 1002, lines: [b] }];
    const next = moveLine(base, 1001, a.key, 1002);
    expect(next[0].lines).toEqual([]);
    expect(next[1].lines).toHaveLength(1);
    expect(next[1].lines[0].qty).toBe(3);
  });
  it("passar a linha diferente entra como linha nova", () => {
    const a = item("Chopp", "Bar", 1, "sem colarinho");
    const base = [{ number: 1001, lines: [a] }, { number: 1002, lines: [item("Chopp", "Bar")] }];
    expect(moveLine(base, 1001, a.key, 1002)[1].lines).toHaveLength(2);
  });
  it("limite de comandas", () => {
    expect(MAX_MESA_COMANDAS).toBe(10);
  });
});

describe("rascunho da mesa", () => {
  const now = 1_000_000;
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
  };
  it("volta como estava e fica separado do rascunho da comanda", () => {
    const store = mem();
    const draft = { tables: [1, 2], groups: [{ number: 1001, lines: [item("Chopp", "Bar")] }, { number: 1002, lines: [] }], savedAt: now };
    writeMesaDraft(store, "u1", draft);
    expect([...store.m.keys()]).toEqual(["carcassonne.lancar.mesa.u1"]);
    const back = readMesaDraft(store, "u1", now + 1000);
    expect(back?.tables).toEqual([1, 2]);
    expect(back?.groups.map((g) => [g.number, g.lines.length])).toEqual([[1001, 1], [1002, 0]]);
    clearMesaDraft(store, "u1");
    expect(store.m.size).toBe(0);
  });
  it("sem nenhum item, velho ou estranho: não volta", () => {
    expect(parseMesaDraft({ mesa: 42, groups: [{ number: 1001, lines: [] }], savedAt: now }, now)).toBeNull();
    expect(parseMesaDraft({ mesa: 42, groups: [{ number: 1001, lines: [item("A", "Bar")] }], savedAt: 0 }, now + 13 * 3600_000)).toBeNull();
    expect(parseMesaDraft({ mesa: 0, groups: [], savedAt: now }, now)).toBeNull();
    expect(parseMesaDraft("x", now)).toBeNull();
    expect(parseMesaDraft({ tables: [1, 2, 3, 4, 5], groups: [{ number: 1001, lines: [item("A", "Bar")] }], savedAt: now }, now)).toBeNull();
  });
  it("rascunho do formato antigo (uma mesa) ainda volta", () => {
    expect(parseMesaDraft({ mesa: 42, groups: [{ number: 1001, lines: [item("A", "Bar")] }], savedAt: now }, now)?.tables).toEqual([42]);
  });
});

describe("mesas (modo Mesa: uma ou várias juntas)", () => {
  it("uma mesa ou várias com vírgula, ponto, espaço ou +", () => {
    expect(parseTablesInput("42")).toEqual([42]);
    expect(parseTablesInput(" 1,2 ")).toEqual([1, 2]);
    expect(parseTablesInput("1.2")).toEqual([1, 2]);
    expect(parseTablesInput("1#2")).toEqual([1, 2]);
    expect(parseTablesInput("1,,.2")).toEqual([1, 2]);
    expect(parseTablesInput("1 2")).toEqual([1, 2]);
    expect(parseTablesInput("1+2")).toEqual([1, 2]);
    expect(parseTablesInput("2,2")).toEqual([2]);
  });
  it("recusa zero, mesa grande, lixo e mais que o limite", () => {
    expect(MAX_JOINED_TABLES).toBe(4);
    for (const bad of ["", "0", "1000", "m4", "1,,", "a", "1,2,3,4,5"]) expect(parseTablesInput(bad)).toBeNull();
    expect(parseTablesInput("1,2,3,4")).toEqual([1, 2, 3, 4]);
  });
});

describe("papel da mesa com mesas juntas", () => {
  it("o nome da mesa no papel", () => {
    expect(roundTableLabel([42])).toBe("42");
    expect(roundTableLabel([1, 2])).toBe("1+2");
  });
  it("a fila do aparelho guarda o nome; nome estranho cai", () => {
    expect(sanitizeRoundPrint({ printJobIds: [], jobs: [], orderIds: [], tableLabel: "1+2" })?.tableLabel).toBe("1+2");
    expect(sanitizeRoundPrint({ printJobIds: [], jobs: [], orderIds: [], tableLabel: "<b>" })?.tableLabel).toBeUndefined();
    expect(sanitizeRoundPrint({ printJobIds: [], jobs: [], orderIds: [] })?.tableLabel).toBeUndefined();
  });
});

import { applyChange, changeLines, copyChoices, nextPending, pendingRefs, sameItemRefs } from "../tableLaunch";
import type { LaunchEntry } from "../orders";

describe("completar os detalhes comanda por comanda", () => {
  const entry = (code: number, sides: string[]) =>
    ({ kind: "item", code, refId: `r${code}`, optionId: "o", name: `Item ${code}`, priceCents: 100, soldOut: false, sides, sidesOut: [], addons: [] }) as unknown as LaunchEntry;
  const index = new Map<number, LaunchEntry>([[1, entry(1, ["Batata", "Arroz"])], [2, entry(2, ["Mandioca"])]]);
  const l = (key: string, code: number, side: string | null = null): OrderLine => ({ ...item(`Item ${code}`, "Cozinha"), key, code, side });
  const groups = () => [
    { number: 1001, lines: [l("a", 1), l("b", 2)] },
    { number: 1002, lines: [l("c", 1, "Batata")] },
    { number: 1003, lines: [l("d", 1)] },
  ];
  it("junta o mesmo item de todas as comandas, na ordem", () => {
    expect(pendingRefs(groups(), index)).toEqual([{ number: 1001, key: "a" }, { number: 1003, key: "d" }, { number: 1001, key: "b" }]);
    expect(sameItemRefs(groups(), groups()[1].lines[0]).map((r) => r.number)).toEqual([1001, 1002, 1003]);
  });
  it("muda só uma, ou o mesmo em todas (o resto de cada linha fica)", () => {
    const refs = [{ number: 1001, key: "a" }, { number: 1003, key: "d" }];
    const one = changeLines(groups(), refs[0], { ...groups()[0].lines[0], side: "Arroz" });
    expect(one.map((g) => g.lines[0].side)).toEqual(["Arroz", "Batata", null]);
    const gs = groups();
    gs[2].lines[0].notes = "sem sal";
    const all = changeLines(gs, refs[0], { ...gs[0].lines[0], side: "Arroz" }, refs);
    expect(all.map((g) => [g.lines[0].key, g.lines[0].side, g.lines[0].notes])).toEqual([["a", "Arroz", ""], ["c", "Batata", ""], ["d", "Arroz", "sem sal"]]);
  });
  it("campo que saiu também sai nas outras", () => {
    const a = { ...l("a", 1), addonNote: "alho" } as OrderLine;
    const { addonNote: _n, ...b } = a;
    void _n;
    expect(applyChange({ ...a, key: "z" }, a, b as OrderLine)).not.toHaveProperty("addonNote");
  });
  it("ligar Igual para todas copia a escolha, e cada uma fica com a sua quantidade", () => {
    const gs = groups();
    gs[0].lines[0].side = "Arroz";
    gs[2].lines[0].qty = 3;
    const out = copyChoices(gs, { number: 1001, key: "a" }, [{ number: 1001, key: "a" }, { number: 1003, key: "d" }]);
    expect(out.map((g) => [g.lines[0].key, g.lines[0].side, g.lines[0].qty])).toEqual([["a", "Arroz", 1], ["c", "Batata", 1], ["d", "Arroz", 3]]);
  });
  it("vai para a próxima que falta e dá a volta", () => {
    let gs = groups();
    const refs = pendingRefs(gs, index);
    expect(nextPending(gs, refs, 0, index)).toBe(1);
    gs = changeLines(gs, refs[1], { ...gs[2].lines[0], side: "Batata" });
    gs = changeLines(gs, refs[2], { ...gs[0].lines[1], side: "Mandioca" });
    expect(nextPending(gs, refs, 2, index)).toBe(0);
    expect(nextPending(gs, refs, 0, index)).toBeNull();
  });
});
