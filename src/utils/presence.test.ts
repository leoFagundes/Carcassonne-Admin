import { describe, expect, it } from "vitest";
import { IDLE_MS, OFFLINE_MS, awayFor, heartbeatDue, presenceOf, sanitizePresence } from "./presence";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

describe("sanitizePresence", () => {
  it("lê o horário do servidor (Timestamp) e o tempo parado", () => {
    const p = sanitizePresence({ seenAt: { toMillis: () => NOW }, idleMs: 30_000, offline: false });
    expect(p).toEqual({ seenAt: NOW, idleMs: 30_000, offline: false });
  });

  it("documento estranho vira 'sem sinal'", () => {
    expect(sanitizePresence({ seenAt: "x", idleMs: -5 })).toEqual({ seenAt: null, idleMs: 0, offline: false });
    expect(sanitizePresence(null)).toEqual({ seenAt: null, idleMs: 0, offline: false });
  });
});

describe("presenceOf", () => {
  it("sem documento: fora", () => {
    expect(presenceOf(undefined, NOW)).toEqual({ kind: "fora", lastActiveAt: null });
  });

  it("sinal recente e mexeu há pouco: ativo", () => {
    const r = presenceOf({ seenAt: NOW - MIN, idleMs: 20_000, offline: false }, NOW);
    expect(r).toEqual({ kind: "ativo", lastActiveAt: NOW - MIN - 20_000 });
  });

  it("sinal recente mas parado há mais de 5 min: ausente", () => {
    const r = presenceOf({ seenAt: NOW - MIN, idleMs: IDLE_MS, offline: false }, NOW);
    expect(r.kind).toBe("ausente");
  });

  it("vira ausente sozinho com o tempo, entre um sinal e outro", () => {
    const p = { seenAt: NOW - MIN, idleMs: IDLE_MS - 2 * MIN, offline: false };
    expect(presenceOf(p, NOW - MIN).kind).toBe("ativo");
    expect(presenceOf(p, NOW + 2 * MIN).kind).toBe("ausente");
  });

  it("sem sinal há mais de 4 min: fora, guardando quando mexeu por último", () => {
    const r = presenceOf({ seenAt: NOW - OFFLINE_MS - 1, idleMs: 0, offline: false }, NOW);
    expect(r).toEqual({ kind: "fora", lastActiveAt: NOW - OFFLINE_MS - 1 });
  });

  it("fechou o admin (avisou ao sair): fora na hora", () => {
    expect(presenceOf({ seenAt: NOW - 1000, idleMs: 0, offline: true }, NOW).kind).toBe("fora");
  });
});

describe("heartbeatDue", () => {
  it("manda quando o último sinal (de qualquer aba) tem mais de 75 s", () => {
    expect(heartbeatDue(NOW, NOW - 74_000)).toBe(false);
    expect(heartbeatDue(NOW, NOW - 76_000)).toBe(true);
    expect(heartbeatDue(NOW, null)).toBe(true);
  });
});

describe("awayFor", () => {
  it("minutos até 1 hora, depois horas", () => {
    expect(awayFor(5 * MIN)).toBe("5 min");
    expect(awayFor(59 * MIN)).toBe("59 min");
    expect(awayFor(60 * MIN)).toBe("1 h");
    expect(awayFor(150 * MIN)).toBe("2 h");
  });
});
