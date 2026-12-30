import { describe, expect, it } from "vitest";
import { bumpRecents, MAX_RECENTS, readRecents, RECENT_MAX_AGE_MS, recentsKey, sanitizeRecents, writeRecents } from "../recentComandas";

const NOW = 100 * 60 * 60 * 1000;
const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("comandas recentes", () => {
  it("a última lançada vem primeiro, sem repetir e com a mesa de agora", () => {
    let list = bumpRecents([], [{ number: 1001, table: 5 }], NOW);
    list = bumpRecents(list, [{ number: 1002, table: 5 }], NOW + 1);
    list = bumpRecents(list, [{ number: 1001, table: 8 }], NOW + 2);
    expect(list.map((r) => [r.number, r.table])).toEqual([[1001, 8], [1002, 5]]);
  });
  it("guarda no máximo o limite", () => {
    const list = bumpRecents([], Array.from({ length: 10 }, (_, i) => ({ number: i + 1, table: 1 })), NOW);
    expect(list).toHaveLength(MAX_RECENTS);
  });
  it("some depois de um turno e ignora o que não vale", () => {
    expect(sanitizeRecents([{ number: 1, table: 1, at: NOW - RECENT_MAX_AGE_MS - 1 }, { number: "2", table: 1, at: NOW }, null, { number: 3, table: 1, at: NOW }], NOW)).toEqual([{ number: 3, table: 1, at: NOW }]);
    expect(sanitizeRecents("x", NOW)).toEqual([]);
  });
  it("cada conta tem a sua, e guardado estragado vira lista vazia", () => {
    const s = store({ [recentsKey("b")]: "{estragado" });
    writeRecents(s, "a", [{ number: 7, table: 2, at: NOW }]);
    expect(readRecents(s, "a", NOW)).toEqual([{ number: 7, table: 2, at: NOW }]);
    expect(readRecents(s, "b", NOW)).toEqual([]);
  });
});
