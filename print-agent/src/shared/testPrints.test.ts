import { describe, expect, it } from "vitest";
import { DEFAULT_TICKET_STYLE, plainText, ticketLayout, ticketText, type PrintJob } from "../../../src/pedidos/printJobs";
import type { PrinterConfig } from "./settings";
import { CURIOSITIES, curiosityFor, curiosityLayout, jobLines, pickCuriosity, sampleBill, sampleJob } from "./testPrints";

const NOW = Date.UTC(2026, 11, 9, 1, 31);

describe("teste da impressora: curiosidade", () => {
  it("tem bastante curiosidade e nenhuma repetida", () => {
    expect(CURIOSITIES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(CURIOSITIES).size).toBe(CURIOSITIES.length);
  });

  it("sorteia uma da lista", () => {
    expect(pickCuriosity(() => 0)).toBe(CURIOSITIES[0]);
    expect(pickCuriosity(() => 0.9999)).toBe(CURIOSITIES.at(-1));
  });

  it("sai com o título, a curiosidade inteira e o fim do papel", () => {
    const lines = curiosityLayout({ title: "Bar", subtitle: "Impressora Bar · 58 mm", text: CURIOSITIES[0], cols: 32, now: NOW, feed: 4 });
    const text = ticketText(lines, 32);
    expect(lines[0]).toMatchObject({ text: "BAR", big: true, align: "center" });
    expect(text).toContain("Impressora Bar - 58 mm");
    expect(text).toContain("VOCE SABIA?");
    expect(text.replace(/\s+/g, " ")).toContain(plainText(CURIOSITIES[0]).replace(/\s+/g, " "));
    expect(text).toContain("Carcassonne Pub");
    expect(lines.at(-1)).toEqual({ kind: "feed", lines: 4 });
  });

  it("nenhuma curiosidade passa da largura do papel nem tem acento", () => {
    for (const cols of [32, 48])
      for (const c of CURIOSITIES)
        for (const l of curiosityLayout({ title: "Cozinha", subtitle: "x", text: c, cols, now: NOW, feed: 3 })) {
          if (l.kind !== "text") continue;
          expect(l.text.length, l.text).toBeLessThanOrEqual(l.big ? cols / 2 : cols);
          expect(/[^\x20-\x7e]/.test(l.text), l.text).toBe(false);
        }
  });
});

describe("papel de cada pedido no programa", () => {
  const printer = (style = {}): PrinterConfig => ({
    id: "p1",
    name: "Cozinha",
    kind: "windows",
    windowsName: "POS-58",
    ip: "",
    port: 9100,
    width: 58,
    sectors: ["Cozinha"],
    cut: true,
    style: { ...DEFAULT_TICKET_STYLE, ...style },
  });
  const job = (over: Partial<PrintJob>): PrintJob => ({ id: "job123456", kind: "comanda", sector: "Cozinha", items: [{ qty: 1, name: "Batata" }], status: "pendente", createdAt: NOW, createdBy: "u", attempts: 0, ...over });

  it("comanda sai com os ajustes da impressora", () => {
    const lines = jobLines(job({}), printer({ itemSize: "grande", feed: 5, topFeed: 2 }), NOW);
    expect(lines.find((l) => l.kind === "text" && l.text === "1x Batata")).toMatchObject({ big: true });
    expect(lines.at(-1)).toEqual({ kind: "feed", lines: 5 });
    expect(lines[0]).toEqual({ kind: "feed", lines: 2 });
  });

  it("a curiosidade também respeita o espaço em cima", () => {
    expect(jobLines(job({ kind: "teste" }), printer({ topFeed: 2 }), NOW)[0]).toEqual({ kind: "feed", lines: 2 });
    expect(jobLines(job({ kind: "teste" }), printer(), NOW)[0]).toMatchObject({ kind: "text" });
  });

  it("conta de exemplo da prévia: marcada TESTE, com o total", () => {
    const text = ticketText(ticketLayout(sampleBill(NOW), 42, NOW), 42);
    expect(text).toContain("*** TESTE ***");
    expect(text).toMatch(/TOTAL +R\$ 167,09/);
  });

  it("teste enviado pelo site sai como curiosidade, sempre a mesma para o mesmo pedido", () => {
    const t = job({ kind: "teste", createdByName: "Leo" });
    // 58 mm com a margem padrão: 26 letras por linha, o subtítulo quebra
    const text = ticketText(jobLines(t, printer(), NOW), 26);
    expect(text).toContain("VOCE SABIA?");
    expect(text.replace(/\s+/g, " ")).toContain("Teste enviado pelo site por Leo");
    expect(text.split("\n").every((l) => l.length <= 26)).toBe(true);
    expect(text).toContain(plainText(curiosityFor("job123456")).split(" ").slice(0, 3).join(" "));
    expect(jobLines(t, printer(), NOW)).toEqual(jobLines(t, printer(), NOW));
  });

  it("conta de teste continua sendo conta", () => {
    const text = ticketText(jobLines(job({ kind: "teste", bill: [{ left: "TOTAL", right: "R$ 1,00" }] }), printer(), NOW), 32);
    expect(text).toContain("C O N T A");
  });
});

describe("teste dos ajustes: comanda de exemplo", () => {
  it("é uma comanda de teste com observações, combo e OBS", () => {
    const job = sampleJob("Cozinha", NOW);
    expect(job.kind).toBe("teste");
    const text = ticketText(ticketLayout(job, 32, NOW, DEFAULT_TICKET_STYLE), 32);
    expect(text).toContain("*** TESTE ***");
    expect(text).toContain("M E S A   5");
    expect(text).toContain("Comanda 1001");
    expect(text).toContain("> Combo");
    expect(text).toContain("OBS:");
    expect(job.items.filter((i) => !i.obs).length).toBeGreaterThanOrEqual(3);
  });
});
