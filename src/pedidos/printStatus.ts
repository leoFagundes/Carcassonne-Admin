/**
 * Selo "Impressão" no topo de Pedidos e Lançar: junta o sinal de vida dos
 * computadores (printAgents) com os setores do site.
 * - verde: todo setor tem impressora ligada e sem problema;
 * - laranja: algum setor sem impressora, com problema ou pausado;
 * - vermelho: nenhum computador com o programa ligado.
 */
import { isAgentOnline, printerForSector, type PrintAgentInfo } from "./printJobs";

export type SectorState = "ok" | "problema" | "pausado" | "sem";

export type SectorStatus = {
  sector: string;
  state: SectorState;
  printer?: string;
  computer?: string;
  error?: string;
};

export type PrintStatus = {
  tone: "ok" | "warn" | "bad";
  label: string;
  /** Versão curta para tela estreita (celular); só nos rótulos compridos. */
  short?: string;
  /** Algum computador com o programa ligado. */
  online: boolean;
  sectors: SectorStatus[];
};

const RANK: Record<SectorState, number> = { ok: 3, problema: 2, pausado: 1, sem: 0 };

function sectorStatus(sector: string, agents: PrintAgentInfo[]): SectorStatus {
  let best: SectorStatus = { sector, state: "sem" };
  for (const a of agents) {
    const p = printerForSector(a.printers, sector);
    if (!p) continue;
    const state: SectorState = a.paused ? "pausado" : p.ok ? "ok" : "problema";
    if (RANK[state] > RANK[best.state]) best = { sector, state, printer: p.name, computer: a.computer, ...(p.error && !p.ok ? { error: p.error } : {}) };
  }
  return best;
}

export function printStatus(agents: PrintAgentInfo[], sectors: string[], now: number): PrintStatus {
  const online = agents.filter((a) => isAgentOnline(a, now));
  const list = sectors.map((s) => sectorStatus(s, online));
  if (!online.length) return { tone: "bad", label: "Programa de impressão desligado", short: "Impressão desligada", online: false, sectors: list };
  const bad = list.filter((s) => s.state !== "ok");
  if (!bad.length) return { tone: "ok", label: "Impressão ok", online: true, sectors: list };
  if (bad.every((s) => s.state === "pausado")) return { tone: "warn", label: "Impressão pausada", online: true, sectors: list };
  if (bad.length > 1) return { tone: "warn", label: `${bad.length} setores sem imprimir`, online: true, sectors: list };
  const [one] = bad;
  const label = one.state === "problema" ? `${one.sector}: impressora com problema` : one.state === "pausado" ? `${one.sector}: impressão pausada` : `${one.sector} sem impressora`;
  return { tone: "warn", label, ...(one.state === "problema" ? { short: `${one.sector} com problema` } : {}), online: true, sectors: list };
}

/** Aviso para quem lança um pedido que vai para setor sem imprimir agora (null: tudo certo ou ainda carregando). */
export function sectorWarning(status: PrintStatus | null, orderSectors: string[]): string | null {
  if (!status) return null;
  if (!status.online) return "O programa de impressão está desligado: o pedido fica na fila e sai quando ele abrir.";
  const wanted = new Set(orderSectors.map((s) => s.trim().toLowerCase()));
  const hit = status.sectors.find((s) => s.state !== "ok" && wanted.has(s.sector.trim().toLowerCase()));
  if (!hit) return null;
  const tail = "o pedido fica na fila e sai quando ela voltar.";
  if (hit.state === "problema") {
    const why = hit.error ? ` (${hit.error.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())})` : "";
    return `A impressora do setor ${hit.sector} está com problema${why}: ${tail}`;
  }
  if (hit.state === "pausado") return `A impressão do setor ${hit.sector} está pausada no computador do pub: o pedido fica na fila e sai quando retomar.`;
  return `O setor ${hit.sector} está sem impressora agora: ${tail}`;
}
