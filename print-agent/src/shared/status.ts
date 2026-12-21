/**
 * Situação ao vivo das impressoras (versão 0.4.0):
 * - Windows (USB ou instalada): o que o Windows diz da impressora e da fila
 *   dele (papel parado lá = impressora não está imprimindo).
 * - Rede: teste de conexão; só cai depois de 2 falhas seguidas.
 * Funções puras: o processo principal coleta, a tela mostra e avisa.
 */
import { isJobExpired, JOB_MAX_AGE_MS, printerForSector, type PrintJob } from "../../../src/pedidos/printJobs";

export type LiveHealth = { ok: boolean; error?: string };

export type SpoolerPrinter = {
  name: string;
  workOffline: boolean;
  printerStatus: number;
  extendedStatus: number;
  detectedError: number;
  /** Bits do PRINTER_STATUS do Windows. */
  state: number;
};

export type SpoolerSnapshot = { printers: SpoolerPrinter[]; jobs: { printer: string; ageSec: number }[] };

/** Papel na fila do Windows há mais que isto: a impressora não está imprimindo. */
export const STUCK_JOB_SEC = 30;
/** De quanto em quanto tempo confere (Windows e rede). */
export const WINDOWS_CHECK_MS = 5_000;
export const NETWORK_CHECK_MS = 10_000;

// Bits do PRINTER_STATUS (winspool)
const PAUSED = 0x1;
const PAPER_JAM = 0x8;
const PAPER_OUT = 0x10;
const OFFLINE = 0x80;
const NOT_AVAILABLE = 0x1000;
const DOOR_OPEN = 0x400000;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Uma linha do script do PowerShell ({"p": impressoras, "j": fila}). null se não der para ler. */
export function parseSpoolerSnapshot(line: string): SpoolerSnapshot | null {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const printers = asList(r.p)
    .map(obj)
    .filter((p) => typeof p.Name === "string" && p.Name)
    .map((p) => ({
      name: p.Name as string,
      workOffline: p.WorkOffline === true,
      printerStatus: num(p.PrinterStatus),
      extendedStatus: num(p.ExtendedPrinterStatus),
      detectedError: num(p.DetectedErrorState),
      state: num(p.PrinterState),
    }));
  const jobs = asList(r.j)
    .map(obj)
    .filter((j) => typeof j.Printer === "string")
    .map((j) => ({ printer: j.Printer as string, ageSec: num(j.Age) }));
  return { printers, jobs };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Situação de uma impressora do Windows (pelo nome instalado). */
export function windowsHealth(windowsName: string, snap: SpoolerSnapshot): LiveHealth {
  const p = snap.printers.find((x) => same(x.name, windowsName));
  if (!p) return { ok: false, error: "Não encontrada no Windows." };
  if (p.workOffline || p.printerStatus === 7 || p.extendedStatus === 7 || p.extendedStatus === 11 || p.detectedError === 9 || p.state & OFFLINE || p.state & NOT_AVAILABLE)
    return { ok: false, error: "Desligada ou desconectada." };
  if (p.detectedError === 4 || p.state & PAPER_OUT) return { ok: false, error: "Sem papel." };
  if (p.detectedError === 7 || p.state & DOOR_OPEN) return { ok: false, error: "Tampa aberta." };
  if (p.detectedError === 8 || p.state & PAPER_JAM) return { ok: false, error: "Papel enroscado." };
  if (p.extendedStatus === 8 || p.state & PAUSED) return { ok: false, error: "Pausada no Windows." };
  const stuck = snap.jobs.filter((j) => same(j.printer, windowsName) && j.ageSec > STUCK_JOB_SEC).length;
  if (stuck) return { ok: false, error: `Travada: ${stuck} ${stuck === 1 ? "impressão parada" : "impressões paradas"} na fila do Windows.` };
  if (p.extendedStatus === 9) return { ok: false, error: "Com erro no Windows." };
  return { ok: true };
}

/** Impressora de rede: conta as falhas seguidas do teste de conexão. */
export function nextNetHealth(prevFails: number, success: boolean): { fails: number; down: boolean } {
  const fails = success ? 0 : prevFails + 1;
  return { fails, down: fails >= 2 };
}

/** Impressoras fora do ar com pedido esperando por elas (para avisar no computador). */
export function printersDownWithJobs<P extends { id: string; name: string; sectors: string[] }>(
  printers: P[],
  health: Record<string, LiveHealth | undefined>,
  jobs: PrintJob[],
  now: number,
  /** Regra "Fila de impressão" do site (null = sem limite). */
  maxAgeMs: number | null = JOB_MAX_AGE_MS,
): { id: string; name: string; count: number; error?: string }[] {
  const out: { id: string; name: string; count: number; error?: string }[] = [];
  for (const p of printers) {
    const h = health[p.id];
    if (!h || h.ok) continue;
    const count = jobs.filter(
      (j) => (j.status === "pendente" || j.status === "erro") && !isJobExpired(j, now, maxAgeMs) && printerForSector(printers, j.sector)?.id === p.id,
    ).length;
    if (count) out.push({ id: p.id, name: p.name, count, ...(h.error ? { error: h.error } : {}) });
  }
  return out;
}

/** "0.10.0" é mais nova que "0.9.5"? Texto que não é versão: não. */
export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string) => (/^\d+\.\d+\.\d+$/.test(v.trim()) ? v.trim().split(".").map(Number) : null);
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
