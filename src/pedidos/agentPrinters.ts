/**
 * Impressoras de cada computador do pub, gerenciadas pelo site (programa 0.6.0).
 *
 * A configuração continua morando no computador (o programa imprime mesmo sem
 * internet). O programa conta ao site, no sinal de vida, as impressoras dele
 * (`manage`), com uma chave da configuração atual. O site manda um pedido de
 * mudança (printAgentCommands/{agentId}) com a lista inteira desejada e a
 * chave que viu; o programa só aplica se a chave ainda for a mesma (ninguém
 * mexeu no computador nesse meio-tempo), responde no sinal de vida e apaga o
 * pedido. "Como sai o papel" fica só no programa.
 *
 * Sem imports com "@/": o print-agent junta este arquivo no programa dele.
 */

export const PRINT_AGENT_COMMANDS_COLLECTION = "printAgentCommands";
/** Primeira versão do programa que aceita mudanças pelo site. */
export const MANAGE_MIN_VERSION = "0.6.0";
export const MAX_PRINTERS = 10;
/** Setor "todos": atende qualquer setor sem impressora própria. */
export const ALL_SECTORS = "*";
const MAX_WINDOWS_PRINTERS = 40;

export type PrinterKind = "windows" | "rede";

/** "0.5.3" é mais velha que "0.6.0"? (número a número) */
export function olderVersion(version: string, than: string): boolean {
  const a = version.split(".").map((x) => parseInt(x, 10) || 0);
  const b = than.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

/** O que o site vê e muda de cada impressora. */
export type RemotePrinter = {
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
};

export const isIp = (ip: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ip.trim());
export const isPort = (port: number) => Number.isInteger(port) && port > 0 && port < 65536;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const millis = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const o = obj(v) as { toMillis?: () => number } | null;
  return o && typeof o.toMillis === "function" ? o.toMillis() : null;
};

export function cleanSectors(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of raw) {
    const s = str(v, 40);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
  }
  return out.slice(0, 20);
}

export function sanitizeRemotePrinter(raw: unknown): RemotePrinter | null {
  const r = obj(raw) ?? {};
  const id = str(r.id, 40);
  if (!id) return null;
  return {
    id,
    name: str(r.name, 40) || "Impressora",
    kind: r.kind === "rede" ? "rede" : "windows",
    windowsName: str(r.windowsName, 200),
    ip: str(r.ip, 15),
    port: typeof r.port === "number" && isPort(r.port) ? r.port : 9100,
    width: r.width === 80 ? 80 : 58,
    sectors: cleanSectors(r.sectors),
    cut: r.cut !== false,
  };
}

/** Só os campos que o site vê (tira "Como sai o papel" e o que mais o programa tiver). */
export const toRemote = (p: RemotePrinter): RemotePrinter => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  windowsName: p.windowsName,
  ip: p.ip,
  port: p.port,
  width: p.width,
  sectors: [...p.sectors],
  cut: p.cut,
});

/** O que falta preencher na impressora (null: pode salvar). */
export function printerProblem(p: RemotePrinter): string | null {
  if (!p.name.trim()) return "Dê um nome para a impressora.";
  if (p.kind === "windows" && !p.windowsName) return "Escolha a impressora do Windows.";
  if (p.kind === "rede" && !isIp(p.ip)) return "IP inválido. Exemplo: 192.168.0.50";
  if (p.kind === "rede" && !isPort(p.port)) return "Porta inválida (normalmente 9100).";
  if (!p.sectors.length) return "Marque pelo menos um setor.";
  return null;
}

/** "Windows: EPSON TM-T20" / "Rede: 192.168.0.50:9100". */
export const printerTarget = (p: RemotePrinter) => (p.kind === "rede" ? `Rede: ${p.ip}:${p.port}` : `Windows: ${p.windowsName}`);

/** Chave curta da configuração (impressoras na ordem + pausa). Igual dos dois lados. */
export function configKey(printers: RemotePrinter[], paused: boolean): string {
  const text = JSON.stringify([paused, printers.map(toRemote)]);
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + c) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

/** Pedido de mudança do site para um computador. */
export type PrinterCommand = {
  /** Chave da configuração que o site viu (o programa confere). */
  baseKey: string;
  /** A lista inteira desejada, na ordem. */
  printers: RemotePrinter[];
  paused: boolean;
  /** Nome de quem mandou. */
  by: string;
  sentAt: number | null;
};

export function sanitizePrinterCommand(raw: unknown): PrinterCommand | null {
  const r = obj(raw);
  if (!r || typeof r.baseKey !== "string" || !r.baseKey || !Array.isArray(r.printers)) return null;
  return {
    baseKey: r.baseKey.slice(0, 40),
    printers: r.printers
      .slice(0, MAX_PRINTERS + 1)
      .map(sanitizeRemotePrinter)
      .filter((p): p is RemotePrinter => p !== null),
    paused: r.paused === true,
    by: str(r.by, 60),
    sentAt: millis(r.sentAt),
  };
}

export type ApplyResult<P> = { ok: true; printers: P[]; paused: boolean } | { ok: false; message: string };

/**
 * O programa aplica o pedido do site: confere a chave e cada impressora;
 * `build` monta a impressora do programa (guardando "Como sai o papel" da
 * que já existia com o mesmo id).
 */
export function applyPrinterCommand<P extends RemotePrinter>(
  current: { printers: P[]; paused: boolean },
  cmd: PrinterCommand,
  build: (remote: RemotePrinter, old: P | undefined) => P,
): ApplyResult<P> {
  const now = configKey(current.printers, current.paused);
  // Já aplicado (o programa reabriu antes de apagar o pedido): vale, sem mexer
  if (cmd.baseKey !== now && now === configKey(cmd.printers, cmd.paused)) return { ok: true, printers: current.printers, paused: current.paused };
  if (cmd.baseKey !== now) {
    return { ok: false, message: "A configuração mudou no computador enquanto isso. Confira e mande de novo." };
  }
  if (cmd.printers.length > MAX_PRINTERS) return { ok: false, message: `No máximo ${MAX_PRINTERS} impressoras por computador.` };
  const ids = new Set<string>();
  for (const p of cmd.printers) {
    if (ids.has(p.id)) return { ok: false, message: "Impressora repetida na lista." };
    ids.add(p.id);
    const problem = printerProblem(p);
    if (problem) return { ok: false, message: `${p.name}: ${problem}` };
  }
  const byId = new Map(current.printers.map((p) => [p.id, p]));
  return { ok: true, printers: cmd.printers.map((p) => build(p, byId.get(p.id))), paused: cmd.paused };
}

/** Resposta do programa ao último pedido do site. */
export type CommandResult = { sentAt: number; ok: boolean; message: string };

/** O que o programa (0.6.0+) conta ao site para gerenciar as impressoras. */
export type AgentManage = {
  key: string;
  printers: RemotePrinter[];
  /** Impressoras instaladas no Windows desse computador (para escolher ao adicionar). */
  windowsPrinters: string[];
  lastCommand: CommandResult | null;
};

/** Lê `manage` do documento do computador; null = programa antigo. */
export function sanitizeAgentManage(rawAgent: unknown): AgentManage | null {
  const m = obj(obj(rawAgent)?.manage);
  if (!m || typeof m.key !== "string" || !m.key) return null;
  const last = obj(m.lastCommand);
  const sentAt = millis(last?.sentAt);
  return {
    key: m.key.slice(0, 40),
    printers: (Array.isArray(m.printers) ? m.printers.slice(0, MAX_PRINTERS) : []).map(sanitizeRemotePrinter).filter((p): p is RemotePrinter => p !== null),
    windowsPrinters: (Array.isArray(m.windowsPrinters) ? m.windowsPrinters : [])
      .map((n) => str(n, 200))
      .filter(Boolean)
      .slice(0, MAX_WINDOWS_PRINTERS),
    lastCommand: last && sentAt !== null ? { sentAt, ok: last.ok === true, message: str(last.message, 200) } : null,
  };
}
