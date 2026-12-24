/**
 * Versão do programa de impressão em cada computador × a versão publicada na
 * aba Impressão (o .exe enviado por último). Só avisa: versão antiga continua
 * imprimindo.
 */
import type { PrintAgentInfo } from "./printJobs";

/** Computador sem sinal há mais que isto: provavelmente fora de uso, não entra no aviso. */
export const RECENT_AGENT_MS = 14 * 24 * 3600_000;

const parse = (v: string): number[] | null => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** Negativo se a < b, zero se iguais, positivo se a > b (número a número). */
export function compareVersions(a: string, b: string): number {
  const pa = parse(a) ?? [0, 0, 0];
  const pb = parse(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** A versão do computador está abaixo da publicada? Sem versão publicada: não. */
export function isOutdated(version: string, latest: string | null): boolean {
  if (!latest || !parse(latest)) return false;
  // Programa que não informa a versão é dos primeiros
  if (!parse(version)) return true;
  return compareVersions(version, latest) < 0;
}

/** Computadores em uso (sinal nos últimos 14 dias) com versão antiga. */
export function outdatedAgents(agents: PrintAgentInfo[], latest: string | null, now: number): PrintAgentInfo[] {
  return agents.filter((a) => a.lastSeen !== null && now - a.lastSeen <= RECENT_AGENT_MS && isOutdated(a.version, latest));
}
