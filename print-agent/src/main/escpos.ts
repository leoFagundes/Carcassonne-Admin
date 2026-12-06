/**
 * Comanda (linhas do printJobs.ts) → bytes ESC/POS, a "língua" das
 * impressoras térmicas (Epson, Knup, Elgin, Bematech…). Sai sempre sem
 * acentos: funciona em qualquer impressora sem configurar tabela de letras.
 */
import { plainText, type TicketLine } from "../../../src/pedidos/printJobs";

const ESC = 0x1b;
const GS = 0x1d;

const cmd = (...bytes: number[]) => Buffer.from(bytes);
const text = (s: string) => Buffer.from(plainText(s), "ascii");

export type EncodeOptions = { cols: number; cut: boolean };

export function encodeTicket(lines: TicketLine[], { cols, cut }: EncodeOptions): Buffer {
  const parts: Buffer[] = [cmd(ESC, 0x40)]; // reinicia a impressora

  for (const line of lines) {
    if (line.kind === "rule") {
      // Volta para a letra normal: a linha não pode herdar a letra grande do título
      parts.push(cmd(ESC, 0x61, 0), cmd(GS, 0x21, 0x00), cmd(ESC, 0x45, 0), text("-".repeat(cols) + "\n"));
      continue;
    }
    if (line.kind === "feed") {
      parts.push(cmd(ESC, 0x64, Math.max(0, Math.min(10, line.lines))));
      continue;
    }
    parts.push(
      cmd(ESC, 0x61, line.align === "center" ? 1 : 0),
      cmd(GS, 0x21, line.big ? 0x11 : 0x00), // letra dupla (altura e largura)
      cmd(ESC, 0x45, line.bold ? 1 : 0),
      text(line.text + "\n"),
    );
  }
  parts.push(cmd(GS, 0x21, 0x00), cmd(ESC, 0x45, 0), cmd(ESC, 0x61, 0));
  if (cut) parts.push(cmd(GS, 0x56, 66, 0)); // corta o papel (se tiver guilhotina)
  return Buffer.concat(parts);
}
