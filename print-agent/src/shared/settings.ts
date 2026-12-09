/**
 * Configuração do programa neste computador (arquivo config.json na pasta do
 * programa no Windows): as impressoras, os setores de cada uma e a pausa.
 * Fica só no computador do pub; o site vê um resumo pelo sinal de vida.
 */
import { sanitizeTicketStyle, type TicketStyle } from "../../../src/pedidos/printJobs";

export type PrinterKind = "windows" | "rede";

export type PrinterConfig = {
  id: string;
  /** Nome que aparece na tela e no site ("Bar", "Cozinha"). */
  name: string;
  kind: PrinterKind;
  /** kind "windows": nome da impressora instalada no Windows. */
  windowsName: string;
  /** kind "rede": IP e porta (normalmente 9100). */
  ip: string;
  port: number;
  /** Largura do papel em mm. */
  width: 58 | 80;
  /** Setores que esta impressora atende; "*" = qualquer setor sem impressora própria. */
  sectors: string[];
  /** Cortar o papel no fim (impressora com guilhotina). */
  cut: boolean;
  /** Como sai o papel (letra, espaços, o que aparece). v0.5.0. */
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

export const MAX_PRINTERS = 10;
export const ALL_SECTORS = "*";

/** Letras por linha na letra normal. */
export const colsFor = (width: 58 | 80) => (width === 80 ? 48 : 32);

export const isIp = (ip: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ip.trim());
export const isPort = (port: number) => Number.isInteger(port) && port > 0 && port < 65536;
export const isAgentId = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id);

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanSectors(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of raw) {
    const s = str(v, 40);
    const key = s.toLowerCase();
    if (!s || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out.slice(0, 20);
}

export function sanitizePrinter(raw: unknown): PrinterConfig | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = str(r.id, 40);
  if (!id) return null;
  const port = typeof r.port === "number" && isPort(r.port) ? r.port : 9100;
  return {
    id,
    name: str(r.name, 40) || "Impressora",
    kind: r.kind === "rede" ? "rede" : "windows",
    windowsName: str(r.windowsName, 200),
    ip: str(r.ip, 15),
    port,
    width: r.width === 80 ? 80 : 58,
    sectors: cleanSectors(r.sectors),
    cut: r.cut !== false,
    style: sanitizeTicketStyle(r.style),
  };
}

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

/** O que falta preencher na impressora (null: pode salvar). */
export function printerProblem(p: PrinterConfig): string | null {
  if (!p.name.trim()) return "Dê um nome para a impressora.";
  if (p.kind === "windows" && !p.windowsName) return "Escolha a impressora do Windows.";
  if (p.kind === "rede" && !isIp(p.ip)) return "IP inválido. Exemplo: 192.168.0.50";
  if (p.kind === "rede" && !isPort(p.port)) return "Porta inválida (normalmente 9100).";
  if (!p.sectors.length) return "Marque pelo menos um setor.";
  return null;
}

/** "Windows: EPSON TM-T20" / "Rede: 192.168.0.50:9100". */
export const printerTarget = (p: PrinterConfig) => (p.kind === "rede" ? `Rede: ${p.ip}:${p.port}` : `Windows: ${p.windowsName}`);
