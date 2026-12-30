/**
 * Aviso impresso (Ao vivo → Aviso, e "Mudar de mesa"): um texto livre que sai
 * na impressora do setor. Vai como observações, linha por linha, então o
 * programa já instalado imprime sem atualizar.
 */
import { wrap, type PrintJobItem } from "./printJobs";

export const MAX_NOTICE = 400;
/** Letras por linha gravada (o programa quebra de novo na largura do papel). */
const LINE = 120;
const MAX_LINES = 20;

/** Tira o que a impressora não escreve (emoji) e os espaços sobrando; as quebras de linha ficam. */
export function cleanNotice(raw: string): string {
  return raw
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_NOTICE)
    .trim();
}

export function noticeItems(raw: string): PrintJobItem[] {
  const lines = cleanNotice(raw).split("\n").filter(Boolean).flatMap((l) => wrap(l, LINE));
  return ["*** AVISO ***", ...lines].slice(0, MAX_LINES).map((name) => ({ qty: 1, name, obs: true }));
}

const list = (ns: (number | string)[]) => (ns.length > 1 ? `${ns.slice(0, -1).join(", ")} e ${ns[ns.length - 1]}` : String(ns[0] ?? ""));

/** "MESA 7 MUDOU PARA A MESA 1" e, embaixo, as comandas. */
export function moveNotice(from: number[], to: number, numbers: number[]): string {
  const old = from.filter((t) => t !== to);
  const head = old.length > 1 ? `MESAS ${list(old)} MUDARAM PARA A MESA ${to}` : `MESA ${old[0] ?? "?"} MUDOU PARA A MESA ${to}`;
  return `${head.replace(" e ", " E ")}\n${numbers.length === 1 ? "Comanda" : "Comandas"} ${list(numbers)}`;
}
