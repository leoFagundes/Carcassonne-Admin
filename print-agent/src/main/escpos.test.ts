import { describe, expect, it } from "vitest";
import { ticketLayout, type PrintJob } from "../../../src/pedidos/printJobs";
import { encodeTicket } from "./escpos";

const has = (buf: Buffer, ...bytes: number[]) => buf.includes(Buffer.from(bytes));

const job: PrintJob = {
  id: "abc123xyz",
  kind: "comanda",
  sector: "Cozinha",
  comanda: "42",
  waiter: "João",
  items: [{ qty: 1, name: "Pão de queijo", notes: "sem cebola" }],
  status: "imprimindo",
  createdAt: Date.UTC(2026, 11, 6, 23, 0),
  createdBy: "u1",
  attempts: 1,
};

describe("comanda em ESC/POS", () => {
  it("reinicia no começo e corta no fim", () => {
    const buf = encodeTicket(ticketLayout(job, 32), { cols: 32, cut: true });
    expect([...buf.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...buf.subarray(-4)]).toEqual([0x1d, 0x56, 66, 0]);
  });

  it("sai sem acentos e sem comando de tabela de letras", () => {
    const buf = encodeTicket(ticketLayout(job, 32), { cols: 32, cut: false });
    expect(has(buf, 0x1b, 0x74)).toBe(false);
    expect(buf.includes(Buffer.from("Pao de queijo"))).toBe(true);
    expect(buf.includes(Buffer.from("Garcom: Joao"))).toBe(true);
    expect([...buf].every((b) => b < 0x80)).toBe(true);
  });

  it("letra grande e negrito ligam e desligam", () => {
    const buf = encodeTicket([{ kind: "text", text: "BAR", big: true, bold: true, align: "center" }], { cols: 32, cut: false });
    expect(has(buf, 0x1d, 0x21, 0x11, 0x1b, 0x45, 1)).toBe(true);
    expect(has(buf, 0x1d, 0x21, 0x00, 0x1b, 0x45, 0)).toBe(true);
  });

  it("tamanhos: alta só estica; média é a letra B dobrada, e volta para a letra A", () => {
    const one = (size: "alta" | "media" | "mediaAlta") => encodeTicket([{ kind: "text", text: "BAR", size }], { cols: 42, left: 3, cut: false });
    expect(has(one("alta"), 0x1d, 0x21, 0x01)).toBe(true);
    expect(has(one("alta"), 0x1b, 0x4d)).toBe(false);
    expect(has(one("media"), 0x1b, 0x4d, 1, 0x1d, 0x21, 0x11)).toBe(true);
    expect(has(one("mediaAlta"), 0x1b, 0x4d, 1, 0x1d, 0x21, 0x12)).toBe(true);
    expect(has(one("media"), 0x0a, 0x1b, 0x4d, 0)).toBe(true);
  });

  it("no tamanho padrão nenhum comando novo vai para a impressora", () => {
    expect(has(encodeTicket(ticketLayout(job, 42), { cols: 42, left: 3, cut: true }), 0x1b, 0x4d)).toBe(false);
  });

  it("a linha depois do título grande sai na letra normal", () => {
    const buf = encodeTicket([{ kind: "text", text: "BAR", big: true }, { kind: "rule" }], { cols: 32, cut: false });
    const rule = buf.indexOf(Buffer.from("-".repeat(32)));
    expect(buf.lastIndexOf(Buffer.from([0x1d, 0x21, 0x00]), rule)).toBeGreaterThan(buf.indexOf(Buffer.from("BAR")));
  });

  it("linha divisória na largura do papel e avanço de papel", () => {
    const buf = encodeTicket([{ kind: "rule" }, { kind: "feed", lines: 3 }], { cols: 48, cut: false });
    expect(buf.includes(Buffer.from("-".repeat(48) + "\n"))).toBe(true);
    expect(has(buf, 0x1b, 0x64, 3)).toBe(true);
  });

  it("margem esquerda: espaços na letra normal antes de cada linha, mesmo na letra grande", () => {
    const buf = encodeTicket([{ kind: "text", text: "COMANDA 1001", big: true, bold: true }], { cols: 42, left: 3, cut: false });
    // normal + sem negrito, 3 espaços, depois letra grande + negrito
    expect(has(buf, 0x1d, 0x21, 0x00, 0x1b, 0x45, 0, 0x20, 0x20, 0x20, 0x1d, 0x21, 0x11, 0x1b, 0x45, 1)).toBe(true);
  });

  it("centraliza dentro da área (não usa o centralizar da impressora, que ignoraria a margem)", () => {
    const buf = encodeTicket([{ kind: "text", text: "BAR", big: true, align: "center" }], { cols: 42, left: 3, cut: false });
    expect(has(buf, 0x1b, 0x61, 1)).toBe(false);
    expect(buf.includes(Buffer.from(" ".repeat(9) + "BAR\n"))).toBe(true);
    const small = encodeTicket([{ kind: "text", text: "abcd", align: "center" }], { cols: 42, left: 3, cut: false });
    expect(small.includes(Buffer.from(" ".repeat(19) + "abcd\n"))).toBe(true);
  });

  it("linha divisória com margem", () => {
    const buf = encodeTicket([{ kind: "rule" }], { cols: 42, left: 3, cut: false });
    expect(buf.includes(Buffer.from("   " + "-".repeat(42) + "\n"))).toBe(true);
    expect(buf.includes(Buffer.from("-".repeat(43)))).toBe(false);
  });

  it("texto maior que a área quebra em várias linhas, cada uma com a margem (nunca encosta na borda)", () => {
    const buf = encodeTicket([{ kind: "text", text: "a".repeat(50) }], { cols: 42, left: 3, cut: false });
    expect(buf.includes(Buffer.from("a".repeat(43)))).toBe(false);
    expect(buf.includes(Buffer.from("a".repeat(42) + "\n"))).toBe(true);
    expect(buf.includes(Buffer.from("a".repeat(8) + "\n"))).toBe(true);
    const count = buf.toString("latin1").split("   ").length - 1;
    expect(count).toBeGreaterThanOrEqual(2);
    const big = encodeTicket([{ kind: "text", text: "B".repeat(30), big: true }], { cols: 42, left: 3, cut: false });
    expect(big.includes(Buffer.from("B".repeat(22)))).toBe(false);
  });
});
