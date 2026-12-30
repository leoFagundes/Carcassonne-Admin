import { describe, expect, it } from "vitest";
import { billLinesFromOrders } from "../bill";
import { offersHalf, sanitizeMenuSale, type MenuSale } from "../catalog";
import { slotFits } from "../closingRules";
import type { PedidosConfig } from "../config";
import { billPrintRows, sanitizeConta } from "../contas";
import { daySummary } from "../daySummary";
import { addHalf, directHalf, halfChoices, halfName, halfPartners, halfPendingLine, parseHalfTerm, resolveHalf, withHalf, withoutHalf } from "../halfPizza";
import { addEntry, buildLaunchIndex, buildLaunchMenu, lineFromEntry, lineProblem, sanitizeComandaOrder, splitBySector, type LaunchItem, type OrderLine } from "../orders";
import { parseDraft } from "../launchDraft";
import { plainText } from "../printJobs";
import { favoriteEntries, repeatOrder } from "../quick";

const config: PedidosConfig = { sectors: ["Cozinha"], categorySectors: { Pizzas: "Cozinha", Porções: "Cozinha" }, codeRanges: {} };

const pizza = (id: string, name: string, broto: number, grande: number, over: { grandeCents?: number; half?: boolean; visible?: boolean } = {}) => ({
  id,
  name,
  type: "Pizzas",
  isVisible: over.visible ?? true,
  sale: {
    active: true,
    sector: null,
    options: [
      { id: "b", label: "Broto (4 pedaços)", code: broto, priceCents: 4900, ...(over.half === false ? {} : { half: true as const }) },
      { id: "g", label: "Grande (8 pedaços)", code: grande, priceCents: over.grandeCents ?? 7900, ...(over.half === false ? {} : { half: true as const }) },
    ],
    addons: [],
  } as MenuSale,
});

const catalog = {
  items: [
    pizza("p1", "Pizza de Cinco Queijos", 42, 43),
    pizza("p2", "Pizza de Calabresa", 46, 47),
    pizza("p3", "Pizza Portuguesa", 50, 51, { grandeCents: 8900 }),
    pizza("p4", "Pizza de Atum", 54, 55, { visible: false }),
    pizza("p5", "Pizza Doce", 58, 59, { half: false }),
    { id: "x1", name: "Batata frita", type: "Porções", sale: { active: true, sector: null, options: [{ id: "o", label: "", code: 70, priceCents: 3000, half: true as const }], addons: [] } as MenuSale },
  ],
  combos: [],
};
const index = buildLaunchIndex(catalog, config);
const item = (code: number) => index.get(code) as LaunchItem;

describe("pizza meio a meio: cadastro", () => {
  it("guarda a marca só quando é true", () => {
    const s = sanitizeMenuSale({ options: [{ id: "a", label: "Grande", code: 1, priceCents: 10, half: true }, { id: "b", label: "Broto", code: 2, priceCents: 10, half: "sim" }] });
    expect(s?.options[0].half).toBe(true);
    expect(s?.options[1]).not.toHaveProperty("half");
  });
  it("a escolha aparece só em item com pizza no nome", () => {
    expect(offersHalf("Pizza de Calabresa")).toBe(true);
    expect(offersHalf("Mini PIZZA")).toBe(true);
    expect(offersHalf("Pízza")).toBe(true);
    expect(offersHalf("Batata frita")).toBe(false);
  });
  it("no índice, só pizza marcada divide", () => {
    expect(item(43).half).toEqual({ itemName: "Pizza de Cinco Queijos", label: "Grande (8 pedaços)" });
    expect(item(59).half).toBeUndefined();
    expect(item(70).half).toBeUndefined();
  });
});

describe("pizza meio a meio: par", () => {
  it("divide com a mesma opção das outras pizzas marcadas e visíveis", () => {
    expect(halfPartners(index, item(43)).map((e) => e.code)).toEqual([47, 51]);
    expect(halfPartners(index, item(42)).map((e) => e.code)).toEqual([46, 50]);
  });
  it("em falta não entra no par", () => {
    const idx = new Map(index);
    idx.set(47, { ...item(47), soldOut: true });
    expect(halfPartners(idx, item(43)).map((e) => e.code)).toEqual([51]);
  });
  it("item que não divide não tem par", () => {
    expect(halfPartners(index, item(59))).toEqual([]);
  });
  it("nome da linha com os dois sabores", () => {
    expect(halfName(item(43), item(47))).toBe("Pizza ½ Cinco Queijos + ½ Calabresa (Grande (8 pedaços))");
    expect(halfName(item(43), item(51))).toBe("Pizza ½ Cinco Queijos + ½ Portuguesa (Grande (8 pedaços))");
  });
  it("sem 'Pizza' no começo, usa o nome inteiro", () => {
    const a = { ...item(43), half: { itemName: "Margherita pizza", label: "" } };
    const b = { ...item(47), half: { itemName: "Calabresa pizza", label: "" } };
    expect(halfName(a, b)).toBe("½ Margherita pizza + ½ Calabresa pizza");
  });
});

describe("pizza meio a meio: linha", () => {
  it("põe e tira a outra metade (preço: o maior)", () => {
    const base = { ...lineFromEntry(item(43)), qty: 2, notes: "sem cebola" };
    const half = withHalf(base, item(43), item(51));
    expect(half.name).toBe("Pizza ½ Cinco Queijos + ½ Portuguesa (Grande (8 pedaços))");
    expect(half.unitCents).toBe(8900);
    expect(half.half).toEqual({ refId: "p3", optionId: "g", code: 51, names: ["Pizza de Cinco Queijos (Grande (8 pedaços))", "Pizza Portuguesa (Grande (8 pedaços))"] });
    expect(half.qty).toBe(2);
    expect(half.notes).toBe("sem cebola");
    const back = withoutHalf(half, item(43));
    expect(back.name).toBe("Pizza de Cinco Queijos (Grande (8 pedaços))");
    expect(back.unitCents).toBe(7900);
    expect(back).not.toHaveProperty("half");
  });
  it("lê 43/47 na busca", () => {
    expect(parseHalfTerm("43/47")).toEqual([43, 47]);
    expect(parseHalfTerm(" 43 / 47 ")).toEqual([43, 47]);
    expect(parseHalfTerm("43")).toBeNull();
    expect(parseHalfTerm("43/")).toBeNull();
    expect(parseHalfTerm("calabresa/atum")).toBeNull();
  });
  it("confere o par digitado", () => {
    expect(resolveHalf(index, 43, 47)).toEqual({ entry: item(43), partner: item(47) });
    expect(resolveHalf(index, 43, 43)).toBe("Os dois códigos são do mesmo sabor.");
    expect(resolveHalf(index, 43, 46)).toBe("Pizza de Calabresa (Broto (4 pedaços)) não divide com Pizza de Cinco Queijos (Grande (8 pedaços)).");
    expect(resolveHalf(index, 43, 999)).toBe("Código 999 não existe ou está fora dos pedidos.");
    expect(resolveHalf(index, 59, 43)).toBe("Pizza Doce (Grande (8 pedaços)) não é vendida meio a meio.");
    expect(resolveHalf(index, 70, 43)).toBe("Batata frita não é vendida meio a meio.");
    const idx = new Map(index);
    idx.set(47, { ...item(47), soldOut: true });
    expect(resolveHalf(idx, 43, 47)).toBe("Pizza de Calabresa (Grande (8 pedaços)) está em falta agora.");
  });
  it("lançar o mesmo par soma; inteira não se mistura com meio a meio", () => {
    let lines: OrderLine[] = addHalf([], item(43), item(47), 1);
    lines = addHalf(lines, item(43), item(47), 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(3);
    lines = addEntry(lines, item(43));
    expect(lines).toHaveLength(2);
    lines = addHalf(lines, item(43), item(51), 1);
    expect(lines).toHaveLength(3);
  });
  it("outra metade em falta ou fora do cardápio trava o envio", () => {
    const line = withHalf(lineFromEntry(item(43)), item(43), item(47));
    expect(lineProblem(line, index)).toBeNull();
    const out = new Map(index);
    out.set(47, { ...item(47), soldOut: true });
    expect(lineProblem(line, out)).toBe("Outra metade em falta: escolha outra.");
    const gone = new Map(index);
    gone.delete(47);
    expect(lineProblem(line, gone)).toBe("Outra metade saiu do cardápio: escolha outra.");
  });
  it("lida do banco: guarda a outra metade; quebrada some", () => {
    const line = withHalf(lineFromEntry(item(43)), item(43), item(47));
    const ok = sanitizeComandaOrder("o1", { items: [line] }).items[0];
    expect(ok.half).toEqual(line.half);
    const broken = sanitizeComandaOrder("o1", { items: [{ ...line, half: { refId: "p2", code: "x", names: ["a"] } }] }).items[0];
    expect(broken).not.toHaveProperty("half");
  });
  it("pedir de novo repete o par ou deixa de fora com o motivo", () => {
    const line = { ...withHalf(lineFromEntry(item(43)), item(43), item(47)), qty: 2 };
    const again = repeatOrder([line], index);
    expect(again.skipped).toEqual([]);
    expect(again.lines[0]).toMatchObject({ name: line.name, qty: 2, half: line.half });
    const out = new Map(index);
    out.set(47, { ...item(47), soldOut: true });
    expect(repeatOrder([line], out)).toEqual({ lines: [], skipped: [`${line.name} (outra metade em falta)`] });
  });
});

describe("pizza meio a meio: conta e estatísticas", () => {
  const line = withHalf(lineFromEntry(item(43)), item(43), item(47));
  const order = { id: "o1", items: [line], canceled: {}, moved: {}, transfer: null } as never;

  it("a linha da conta leva a outra metade", () => {
    const [b] = billLinesFromOrders([order]);
    expect(b.ref).toBe("p1:g");
    expect(b.half).toEqual({ code: 47, ref: "p2:g", names: line.half!.names });
  });
  it("no combo, cabe só se os dois sabores cabem", () => {
    const [b] = billLinesFromOrders([order]);
    expect(slotFits({ codes: [43, 47], refs: ["p1:g", "p2:g"] } as never, b)).toBe(true);
    expect(slotFits({ codes: [43], refs: ["p1:g"] } as never, b)).toBe(false);
    expect(slotFits({ codes: [43, 47] } as never, b)).toBe(true);
    expect(slotFits({ codes: [47] } as never, b)).toBe(false);
  });
  it("mais pedidos: cada sabor conta meia pizza", () => {
    const names = line.half!.names;
    const row = { key: "k", type: "item", label: line.name, detail: "", qty: 3, grossCents: 23700, discountCents: 0, netCents: 23701, adjust: null, adjustAmount: 0, reason: "", auto: null, comandaId: "c", halves: names };
    const whole = { ...row, key: "k2", label: names[0], qty: 1, grossCents: 7900, netCents: 7900, halves: undefined };
    const conta = { reopenedAt: null, canceled: null, totalCents: 0, numbers: [1], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, rows: [row, whole] } as never;
    const top = daySummary([conta]).topItems;
    expect(top).toEqual([
      { label: names[0], qty: 2.5, cents: 11851 + 7900 },
      { label: names[1], qty: 1.5, cents: 11850 },
    ]);
  });
  it("conta gravada guarda os dois sabores da linha", () => {
    const c = sanitizeConta("c1", { rows: [{ key: "k", type: "item", label: "x", qty: 1, halves: ["A", "B"] }, { key: "k2", type: "item", label: "y", qty: 1, halves: ["A"] }] });
    expect(c.rows[0].halves).toEqual(["A", "B"]);
    expect(c.rows[1]).not.toHaveProperty("halves");
  });
});

describe("pizza meio a meio: papel", () => {
  const line = withHalf(lineFromEntry(item(43)), item(43), item(47));
  it("a impressora (só ASCII) recebe 1/2 no lugar de ½", () => {
    expect(plainText("Pizza ½ A + ½ B")).toBe("Pizza 1/2 A + 1/2 B");
    const [job] = splitBySector([line], ["Cozinha"]);
    expect(job.items[0].name).toBe("Pizza 1/2 Cinco Queijos + 1/2 Calabresa (Grande (8 pedaços))");
  });
  it("a conta impressa também", () => {
    const rows = billPrintRows({ rows: [{ key: "k", type: "item", label: line.name, detail: "", qty: 1, grossCents: 7900, discountCents: 0, netCents: 7900, adjust: null, adjustAmount: 0, reason: "", auto: null, comandaId: "c" }], subtotalCents: 7900, contaAdjustments: [], serviceBps: 0, serviceCents: 0, totalCents: 7900 }, { serviceOn: true });
    expect((rows[0] as { left: string }).left).toBe("1x Pizza 1/2 Cinco Queijos + 1/2 Calabresa (Grande (8 pedaços))");
  });
});

describe("pizza meio a meio: lista para o garçom", () => {
  it("mostra também as em falta e as invisíveis, no fim e marcadas", () => {
    const idx = new Map(index);
    idx.set(47, { ...item(47), soldOut: true });
    expect(halfChoices(idx, item(43)).map((c) => [c.entry.code, c.out])).toEqual([
      [51, null],
      [55, "indisponível"],
      [47, "em falta"],
    ]);
  });
});

describe("Lançar: invisível sempre por último", () => {
  it("na categoria, o item invisível vai para o fim", () => {
    const cats = [{ name: "Pizzas", order: 1, subtypes: [] }, { name: "Porções", order: 2, subtypes: [] }];
    const menu = buildLaunchMenu(catalog, index, cats);
    expect(menu.categories[0].groups.map((g) => g.name)).toEqual(["Pizza de Calabresa", "Pizza de Cinco Queijos", "Pizza Doce", "Pizza Portuguesa", "Pizza de Atum"]);
  });
  it("nos mais pedidos também", () => {
    expect(favoriteEntries({ "55": 9, "43": 5, "47": 1 }, index).map((e) => e.code)).toEqual([43, 47, 55]);
  });
});

describe("pizza meio a meio: tamanho direto no cardápio", () => {
  it("com um só tamanho que divide, vai direto nele", () => {
    const broto = { ...item(42), half: undefined };
    expect(directHalf([broto, item(43)])?.code).toBe(43);
  });
  it("tamanho em falta não conta: o outro vai direto", () => {
    expect(directHalf([{ ...item(42), soldOut: true }, item(43)])?.code).toBe(43);
  });
  it("com dois tamanhos que dividem, pergunta qual", () => {
    expect(directHalf([item(42), item(43)])).toBeNull();
  });
  it("sem tamanho que divide, nada", () => {
    expect(directHalf([item(58), item(59)])).toBeNull();
  });
});

describe("esperando a outra metade", () => {
  const pend = () => halfPendingLine(item(43));
  const partner = halfPartners(index, item(43))[0];
  it("não envia até escolher a metade ou fazer inteira", () => {
    expect(lineProblem(pend(), index)).toBe("Falta a outra metade.");
    const done = withHalf(pend(), item(43), partner);
    expect(done.needsHalf).toBeUndefined();
    expect(lineProblem(done, index)).toBeNull();
    const whole = withoutHalf(pend(), item(43));
    expect(whole).toEqual({ ...lineFromEntry(item(43)), key: whole.key });
    expect(lineProblem(whole, index)).toBeNull();
  });
  it("a mesma pizza lançada inteira não soma nela", () => {
    const lines = addEntry([pend()], item(43));
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.qty)).toEqual([1, 1]);
  });
  it("continua esperando depois de recarregar a tela", () => {
    const now = 1_000_000;
    const back = parseDraft({ number: 110, table: 5, lines: [pend()], savedAt: now }, now);
    expect(back?.lines[0].needsHalf).toBe(true);
  });
});
