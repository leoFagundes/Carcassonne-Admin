import { describe, expect, it } from "vitest";
import { idleLabel, idleMinutes, isIdle } from "../idle";

const NOW = Date.parse("2026-12-11T23:00:00Z");
const min = (m: number) => NOW - m * 60_000;
const rule = { enabled: true, minutes: 120 };

describe("comanda esquecida", () => {
  it("conta desde o último pedido (ou desde que abriu)", () => {
    expect(idleMinutes({ lastOrderAt: min(30), openedAt: min(200) }, NOW)).toBe(30);
    expect(idleMinutes({ lastOrderAt: null, openedAt: min(50) }, NOW)).toBe(50);
    expect(idleMinutes({ lastOrderAt: null, openedAt: null }, NOW)).toBe(0);
  });
  it("só acusa com a regra ligada e passado o tempo", () => {
    expect(isIdle({ lastOrderAt: min(121), openedAt: null }, rule, NOW)).toBe(true);
    expect(isIdle({ lastOrderAt: min(119), openedAt: null }, rule, NOW)).toBe(false);
    expect(isIdle({ lastOrderAt: min(500), openedAt: null }, { ...rule, enabled: false }, NOW)).toBe(false);
    expect(isIdle({ lastOrderAt: min(500), openedAt: null }, null, NOW)).toBe(false);
  });
  it("texto curto do tempo parado", () => {
    expect(idleLabel(45)).toBe("45 min");
    expect(idleLabel(120)).toBe("2h");
    expect(idleLabel(130)).toBe("2h10");
  });
});
