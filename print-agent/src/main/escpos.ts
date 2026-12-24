/**
 * Comanda (linhas do printJobs.ts) → bytes ESC/POS, a "língua" das
 * impressoras térmicas (Epson, Knup, Elgin, Bematech…). Sai sempre sem
 * acentos: funciona em qualquer impressora sem configurar tabela de letras.
 *
 * Margem (v0.6.2): feita com espaços na letra normal no começo de cada linha,
 * e não com o comando de margem da impressora (que nem toda marca entende).
 * Pelo mesmo motivo o centralizar é feito aqui, com espaços, dentro da área.
 */
import { plainText, type TicketLine } from "../../../src/pedidos/printJobs";

const ESC = 0x1b;
const GS = 0x1d;

const cmd = (...bytes: number[]) => Buffer.from(bytes);
const text = (s: string) => Buffer.from(plainText(s), "ascii");

/** `cols`: letras de texto por linha (já sem as margens); `left`: margem esquerda em letras. */
export type EncodeOptions = { cols: number; left?: number; cut: boolean };

/** Quebra em pedaços que cabem na área: a impressora nunca quebra sozinha (perderia a margem). */
function fit(value: string, avail: number): string[] {
  const t = value.replace(/\s+$/, "");
  if (avail <= 0 || t.length <= avail) return [t];
  const out: string[] = [];
  for (let i = 0; i < t.length; i += avail) out.push(t.slice(i, i + avail));
  return out;
}

export function encodeTicket(lines: TicketLine[], { cols, left = 0, cut }: EncodeOptions): Buffer {
  const margin = " ".repeat(Math.max(0, left));
  // Começo de toda linha: alinhado à esquerda, letra normal, sem negrito, e a margem
  const lineStart = () => [cmd(ESC, 0x61, 0), cmd(GS, 0x21, 0x00), cmd(ESC, 0x45, 0), ...(margin ? [text(margin)] : [])];
  const parts: Buffer[] = [cmd(ESC, 0x40)]; // reinicia a impressora

  for (const line of lines) {
    if (line.kind === "rule") {
      parts.push(...lineStart(), text("-".repeat(cols) + "\n"));
      continue;
    }
    if (line.kind === "feed") {
      parts.push(cmd(ESC, 0x64, Math.max(0, Math.min(10, line.lines))));
      continue;
    }
    const avail = line.big ? Math.floor(cols / 2) : cols; // letra grande ocupa o dobro
    for (const chunk of fit(line.text, avail)) {
      const pad = line.align === "center" ? Math.max(0, Math.floor((avail - chunk.length) / 2)) : 0;
      parts.push(
        ...lineStart(),
        cmd(GS, 0x21, line.big ? 0x11 : 0x00), // letra dupla (altura e largura)
        cmd(ESC, 0x45, line.bold ? 1 : 0),
        text(" ".repeat(pad) + chunk + "\n"),
      );
    }
  }
  parts.push(cmd(GS, 0x21, 0x00), cmd(ESC, 0x45, 0), cmd(ESC, 0x61, 0));
  if (cut) parts.push(cmd(GS, 0x56, 66, 0)); // corta o papel (se tiver guilhotina)
  return Buffer.concat(parts);
}
