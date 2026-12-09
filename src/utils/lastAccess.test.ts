import { describe, expect, it } from "vitest";
import { lastAccess } from "./lastAccess";

// 09/12/2026 20:00 em Brasília (23:00 UTC)
const NOW = Date.UTC(2026, 11, 9, 23, 0);
const sp = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h + 3, m);

describe("lastAccess", () => {
  it("nunca entrou", () => {
    expect(lastAccess([null, null], NOW)).toEqual({ at: null, label: "nunca entrou" });
  });

  it("usa o mais recente dos horários (login, sessão, sinal de vida)", () => {
    const r = lastAccess([sp(1, 10), sp(9, 14, 32), null], NOW);
    expect(r.at).toBe(sp(9, 14, 32));
    expect(r.label).toBe("hoje às 14:32");
  });

  it("ontem, pelo dia de Brasília (23h de ontem ainda é ontem)", () => {
    expect(lastAccess([sp(8, 23, 5), null], NOW).label).toBe("ontem às 23:05");
  });

  it("antes de ontem: só a data", () => {
    expect(lastAccess([sp(2, 18)], NOW).label).toBe("02/12/2026");
  });
});
