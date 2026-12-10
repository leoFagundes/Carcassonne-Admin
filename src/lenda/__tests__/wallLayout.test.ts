import { describe, expect, it } from "vitest";
import type { WallStone } from "../core";
import { layoutWall, unitsFor } from "../wallLayout";

const stone = (i: number, name = `Nome ${i}`): WallStone => ({ id: `id${i}`, name, adminIds: [], solvedAt: 1000 + i });
const many = (n: number) => Array.from({ length: n }, (_, i) => stone(i));
const spans = (c: { pieces: { span: number }[] }) => c.pieces.reduce((s, p) => s + p.span, 0);
const named = (courses: ReturnType<typeof layoutWall>) =>
  courses.flatMap((c) => c.pieces).flatMap((p) => (p.kind === "stone" ? [p.stone.id] : []));

describe("layoutWall", () => {
  it("toda fiada fecha exatamente a largura, sem lasca menor que 2", () => {
    for (const width of [320, 375, 768, 1440, 2560]) {
      const units = unitsFor(width);
      for (const n of [0, 1, 5, 60]) {
        for (const variant of ["login", "full"] as const) {
          for (const c of layoutWall(many(n), units, variant, true)) {
            expect(spans(c)).toBe(units);
            for (const p of c.pieces) expect(p.span).toBeGreaterThanOrEqual(p.kind === "stone" ? 4 : 2);
          }
        }
      }
    }
  });

  it("muralha vazia: login tem 2 fiadas, completa tem 4, só pedras vazias", () => {
    const login = layoutWall([], 20, "login", false);
    const full = layoutWall([], 20, "full", false);
    expect(login).toHaveLength(2);
    expect(full).toHaveLength(4);
    expect(named(full)).toEqual([]);
  });

  it("completa: todas as pedras entram, mais novas primeiro", () => {
    const stones = many(60);
    const ids = named(layoutWall(stones, 30, "full", false));
    expect(ids).toEqual([...stones].reverse().map((s) => s.id));
  });

  it("login: só o que cabe em 2 fiadas, mais novas primeiro", () => {
    const ids = named(layoutWall(many(60), 14, "login", true));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThan(60);
    expect(ids[0]).toBe("id59");
  });

  it("pedra solta sempre na primeira fiada, uma só, mesmo com a faixa cheia de nomes", () => {
    for (const units of [8, 14, 40, 64]) {
      const courses = layoutWall(many(60), units, "login", true);
      const loose = courses.flatMap((c, r) => c.pieces.filter((p) => p.kind === "loose").map(() => r));
      expect(loose).toEqual([0]);
    }
    const none = layoutWall(many(3), 20, "login", false).flatMap((c) => c.pieces).filter((p) => p.kind === "loose");
    expect(none).toEqual([]);
  });

  it("fiadas alternadas começam desencontradas e o desenho é estável", () => {
    const a = layoutWall(many(10), 30, "full", false);
    const b = layoutWall(many(10), 30, "full", false);
    expect(a).toEqual(b);
    expect(a[1].pieces[0]).toMatchObject({ kind: "empty", span: 2 });
    expect(a[0].pieces[0].span).toBeGreaterThan(2);
  });
});
