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
    expect(has(buf, 0x1b, 0x61, 1, 0x1d, 0x21, 0x11, 0x1b, 0x45, 1)).toBe(true);
    expect(has(buf, 0x1d, 0x21, 0x00, 0x1b, 0x45, 0)).toBe(true);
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
});
