import { describe, expect, it } from "vitest";
import { compareVersions, isOutdated, outdatedAgents, RECENT_AGENT_MS } from "../agentVersion";
import type { PrintAgentInfo } from "../printJobs";

const NOW = Date.UTC(2026, 11, 24, 20);
const agent = (id: string, version: string, lastSeen: number | null = NOW): PrintAgentInfo => ({
  id,
  computer: `PC ${id}`,
  version,
  lastSeen,
  offline: false,
  paused: false,
  printers: [],
});

describe("compareVersions", () => {
  it("compara número a número, não como texto", () => {
    expect(compareVersions("0.6.2", "0.6.10")).toBeLessThan(0);
    expect(compareVersions("0.10.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
  });
});

describe("isOutdated", () => {
  it("versão abaixo da publicada está desatualizada", () => {
    expect(isOutdated("0.5.0", "0.6.2")).toBe(true);
    expect(isOutdated("0.6.2", "0.6.2")).toBe(false);
  });

  it("versão acima da publicada (teste local) não está desatualizada", () => {
    expect(isOutdated("0.7.0", "0.6.2")).toBe(false);
  });

  it("sem versão publicada, nada fica desatualizado", () => {
    expect(isOutdated("0.1.0", null)).toBe(false);
  });

  it("programa que não informa a versão é antigo", () => {
    expect(isOutdated("", "0.6.2")).toBe(true);
    expect(isOutdated("abc", "0.6.2")).toBe(true);
  });
});

describe("outdatedAgents", () => {
  it("lista só os computadores com versão antiga", () => {
    const list = outdatedAgents([agent("a", "0.6.2"), agent("b", "0.5.0"), agent("c", "")], "0.6.2", NOW);
    expect(list.map((a) => a.id)).toEqual(["b", "c"]);
  });

  it("ignora computador sem sinal há mais de 14 dias (provavelmente fora de uso)", () => {
    const old = agent("velho", "0.3.0", NOW - RECENT_AGENT_MS - 1);
    const recent = agent("ontem", "0.3.0", NOW - 24 * 3600_000);
    const never = agent("nunca", "0.3.0", null);
    expect(outdatedAgents([old, recent, never], "0.6.2", NOW).map((a) => a.id)).toEqual(["ontem"]);
  });

  it("sem versão publicada, lista vazia", () => {
    expect(outdatedAgents([agent("b", "0.1.0")], null, NOW)).toEqual([]);
  });
});
