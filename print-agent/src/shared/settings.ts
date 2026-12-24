/**
 * Configuração do programa neste computador (arquivo config.json na pasta do
 * programa no Windows): as impressoras, os setores de cada uma e a pausa.
 * Fica só no computador do pub; o site vê um resumo pelo sinal de vida.
 */
import { DEFAULT_TICKET_STYLE, paperArea, sanitizeTicketStyle, type PaperArea, type TicketStyle } from "../../../src/pedidos/printJobs";
import { MAX_PRINTERS, sanitizeRemotePrinter, type RemotePrinter } from "../../../src/pedidos/agentPrinters";

// Regras das impressoras: as mesmas do site (o site também muda a lista, v0.6.0)
export { ALL_SECTORS, cleanSectors, isIp, isPort, MAX_PRINTERS, printerProblem, printerTarget, type PrinterKind } from "../../../src/pedidos/agentPrinters";

export type PrinterConfig = RemotePrinter & {
  /** Como sai o papel (letra, espaços, o que aparece). v0.5.0. Só no programa. */
  style: TicketStyle;
};

export type AgentSettings = {
  /** Identidade deste computador no banco (printAgents/{agentId}). */
  agentId: string;
  paused: boolean;
  printers: PrinterConfig[];
  /** Já perguntou/ligou "abrir com o Windows" na primeira vez. */
  autoStartSet: boolean;
};


/** Letras por linha na letra normal. */
export const colsFor = (width: 58 | 80) => (width === 80 ? 48 : 32);

/** Onde o texto cabe nesta impressora: margem esquerda e letras por linha, tirando as margens dela. */
export const areaFor = (printer: Pick<PrinterConfig, "width" | "style">): PaperArea => paperArea(colsFor(printer.width), printer.style);

export const isAgentId = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id);

export function sanitizePrinter(raw: unknown): PrinterConfig | null {
  const remote = sanitizeRemotePrinter(raw);
  if (!remote) return null;
  const r = raw as Record<string, unknown>;
  return { ...remote, style: sanitizeTicketStyle(r.style) };
}

/** Impressora mandada pelo site: guarda "Como sai o papel" da que já existia. */
export const fromRemote = (remote: RemotePrinter, old: PrinterConfig | undefined): PrinterConfig => ({
  ...remote,
  style: old ? old.style : { ...DEFAULT_TICKET_STYLE },
});

export function sanitizeSettings(raw: unknown, newId: () => string): AgentSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const agentId = typeof r.agentId === "string" && isAgentId(r.agentId) ? r.agentId : newId();
  const printers: PrinterConfig[] = [];
  for (const p of Array.isArray(r.printers) ? r.printers : []) {
    const clean = sanitizePrinter(p);
    if (clean && !printers.some((x) => x.id === clean.id)) printers.push(clean);
  }
  return { agentId, paused: r.paused === true, printers: printers.slice(0, MAX_PRINTERS), autoStartSet: r.autoStartSet === true };
}
