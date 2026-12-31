import { describe, expect, it } from "vitest";
import { cleanNotice, moveNotice, noticeItems } from "../notice";
import { moveFailText, planMesaMove, runMoves } from "../mesaMove";
import { handOutLabel, handOutProblem, handOutText, liveHandOut, nextHandOut, parseHandOut, withSeparator } from "../handOut";
import { ordersOf, waiterGroups } from "../whoLaunched";
import { jobType } from "../printQueueView";
import { sanitizePrintJob, ticketLayout, ticketText } from "../printJobs";
import type { Comanda, ComandaOrder, OrderLine } from "../orders";

const NOW = Date.parse("2026-12-30T22:00:00-03:00");
const comanda = (number: number, table: number, openedAt = NOW - 3_600_000) => ({ id: `c${number}`, number, table, openedAt, status: "aberta" }) as Comanda;

describe("aviso impresso", () => {
  it("tira emoji e linhas vazias, e vai como observação", () => {
    expect(cleanNotice("  Mesa 7   mudou 🍕\n\n para a 1 ")).toBe("Mesa 7 mudou\npara a 1");
    expect(noticeItems("Acabou o abacaxi")).toEqual([
      { qty: 1, name: "*** AVISO ***", obs: true },
      { qty: 1, name: "Acabou o abacaxi", obs: true },
    ]);
    expect(noticeItems("   ")).toHaveLength(1);
  });
  it("texto longo não perde nada (o programa corta cada linha em 120)", () => {
    const text = Array.from({ length: 60 }, (_, i) => `pal${i}`).join(" ");
    const items = noticeItems(text);
    expect(items.every((i) => i.name.length <= 120)).toBe(true);
    expect(items.slice(1).map((i) => i.name).join(" ")).toBe(text);
  });
  it("texto da mudança de mesa", () => {
    expect(moveNotice([7], 1, [1001, 1002])).toBe("MESA 7 MUDOU PARA A MESA 1\nComandas 1001 e 1002");
    expect(moveNotice([1, 2], 5, [1001])).toBe("MESAS 1 E 2 MUDARAM PARA A MESA 5\nComanda 1001");
  });
  it("no papel e na fila: aviso, sem quantidade nem comanda", () => {
    const job = sanitizePrintJob("abc123", { kind: "comanda", notice: true, sector: "Cozinha", items: noticeItems("Mesa 7 mudou para a 1"), status: "pendente", createdAt: NOW, createdBy: "u" });
    expect(jobType(job)).toBe("aviso");
    const paper = ticketText(ticketLayout(job, 32, NOW), 32);
    expect(paper.replace(/ /g, "")).toContain("***AVISO***");
    expect(paper).not.toMatch(/1 ?x|C ?O ?M ?A ?N ?D ?A/);
  });
});

describe("mesa inteira muda de lugar", () => {
  it("leva todas, menos quem já está lá", () => {
    const p = planMesaMove([comanda(1001, 7), comanda(1002, 7)], 1);
    expect(p).toMatchObject({ ok: true, from: [7], message: "Mesa 7 mudou para a 1." });
    expect(p.ok && p.moves.map((m) => [m.number, m.from, m.to])).toEqual([[1001, 7, 1], [1002, 7, 1]]);
    expect(planMesaMove([comanda(1001, 1), comanda(1002, 2)], 2)).toMatchObject({ ok: true, from: [1], message: "Mesa 1 mudou para a 2." });
  });
  it("recusa a mesma mesa, mesa inválida e mesa vazia", () => {
    expect(planMesaMove([comanda(1001, 7)], 7).ok).toBe(false);
    expect(planMesaMove([comanda(1001, 7)], 0).ok).toBe(false);
    expect(planMesaMove([], 3).ok).toBe(false);
  });
  it("uma não mudou: diz qual, e as outras dão para desfazer", async () => {
    const p = planMesaMove([comanda(1001, 7), comanda(1002, 7)], 1);
    if (!p.ok) throw new Error("plano");
    const r = await runMoves(p.moves, async (id) => {
      if (id === "c1002") throw new Error("A comanda já fechou: a mesa não mudou.");
    });
    expect(r.done.map((m) => m.number)).toEqual([1001]);
    expect(moveFailText(r)).toBe("Não mudou de mesa: 1002 (já fechou).");
    expect(moveFailText({ done: r.done, failed: [], error: null })).toBe("");
  });
});

describe("entregar comandas", () => {
  it("lê números, blocos e misturas, sem repetir", () => {
    expect(parseHandOut("1001-1003, 1010 1002").numbers).toEqual([1001, 1002, 1003, 1010]);
    expect(parseHandOut("1001-1003,1010,1015-1017").numbers).toEqual([1001, 1002, 1003, 1010, 1015, 1016, 1017]);
    expect(parseHandOut("1001,1004,1005").numbers).toEqual([1001, 1004, 1005]);
    expect(parseHandOut("1001 a 1003").numbers).toEqual([1001, 1002, 1003]);
    expect(parseHandOut("").numbers).toEqual([]);
    expect(parseHandOut("1001 até 1003 e 1010").numbers).toEqual([1001, 1002, 1003, 1010]);
    expect(parseHandOut("1001#1004").numbers).toEqual([1001, 1004]);
  });
  it("enquanto digita, mostra o que já dá para entender", () => {
    expect(liveHandOut("1001-")).toEqual({ numbers: [1001], error: null });
    expect(liveHandOut("1001,")).toEqual({ numbers: [1001], error: null });
    expect(liveHandOut("1001-10")).toEqual({ numbers: [1001], error: null });
    expect(liveHandOut("990,1001-1").numbers).toEqual([990, 1001]);
    expect(liveHandOut("1001-1003").numbers).toEqual([1001, 1002, 1003]);
    // Já inteiro e errado: explica
    expect(liveHandOut("1006-1001").error).toMatch(/menor/);
    expect(liveHandOut("1001-1099").error).toMatch(/máximo/);
  });
  it("escreve os números de volta no campo e por extenso", () => {
    expect(handOutText([1003, 1001, 1002, 1010])).toBe("1001-1003,1010");
    expect(handOutText([1001, 1002])).toBe("1001,1002");
    expect(handOutText([])).toBe("");
    expect(parseHandOut(handOutText([1, 2, 3, 7, 9, 10])).numbers).toEqual([1, 2, 3, 7, 9, 10]);
    expect(handOutLabel([1001, 1002, 1003, 1010])).toBe("1001 até 1003 e 1010");
    expect(handOutLabel([1001])).toBe("1001");
  });
  it("botões até e e: um sinal só", () => {
    expect(withSeparator("1001", "-")).toBe("1001-");
    expect(withSeparator("1001,", "-")).toBe("1001-");
    expect(withSeparator("1001-1003 ", ",")).toBe("1001-1003,");
  });
  it("explica o que está errado", () => {
    expect(parseHandOut("abc").error).toMatch(/números/);
    expect(parseHandOut("1006-1001").error).toMatch(/menor/);
    expect(parseHandOut("1-500").error).toMatch(/máximo/);
    expect(parseHandOut("0").error).toMatch(/Comanda de 1/);
  });
  it("avisa a que já está aberta e sugere a próxima livre", () => {
    const open = [comanda(1003, 4), comanda(1005, 2, NOW - 3 * 86_400_000)];
    expect(handOutProblem(1001, open, NOW)).toBeNull();
    expect(handOutProblem(1003, open, NOW)).toBe("já na mesa 4");
    expect(handOutProblem(1005, open, NOW)).toBe("aberta de outro dia");
    expect(nextHandOut([1001, 1002], open)).toBe(1004);
    expect(nextHandOut([], open)).toBeNull();
  });
});

describe("quem lançou", () => {
  const line = (key: string, qty: number, extra: Partial<OrderLine> = {}) => ({ key, kind: "item", refId: key, optionId: "o", code: 1, name: key, qty, unitCents: 1000, addons: [], side: null, notes: "", sector: "Bar", parts: [], ...extra }) as OrderLine;
  const order = (id: string, by: string, items: OrderLine[], extra: Partial<ComandaOrder> = {}) =>
    ({ id, comandaId: "c", number: 1001, table: 5, treino: false, createdAt: NOW, createdBy: by, waiterName: by, totalCents: 0, items, printJobIds: [], canceled: {}, moved: {}, transfer: null, ...extra }) as ComandaOrder;
  const orders = [
    order("1", "Ana", [line("a", 2)]),
    order("t", "Caixa", [line("z", 1)], { transfer: { fromNumber: 1003, fromOrderId: "x" } }),
    order("2", "Bruno", [line("b", 1), line("o", 1, { tag: "obs", unitCents: 0 })]),
    order("3", "Ana", [line("c", 3)], { canceled: { c: [{ qty: 1, byName: "G", at: NOW }] } }),
  ];
  it("soma por garçom, sem cancelado nem observação; transferido fica à parte", () => {
    expect(waiterGroups(orders).map((g) => [g.name, g.items, g.totalCents, g.orders])).toEqual([
      ["Ana", 4, 4000, 2],
      ["Bruno", 1, 1000, 1],
      ["De outra comanda", 1, 1000, 1],
    ]);
  });
  it("filtra os envios; garçom que sumiu volta para todos", () => {
    const ana = waiterGroups(orders)[0].key;
    expect(ordersOf(orders, ana).map((o) => o.id)).toEqual(["1", "3"]);
    expect(ordersOf(orders, null)).toBe(orders);
    expect(ordersOf(orders, "ninguem")).toBe(orders);
  });
});
