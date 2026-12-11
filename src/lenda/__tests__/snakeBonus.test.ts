import { describe, expect, it } from "vitest";
import { createInitialState, step, withBonus, type GameState } from "@/app/(admin)/snake/gameLogic";

// O selo do fosso é comida especial da cobrinha
const base = (): GameState => ({
  ...createInitialState(20, "normal"),
  snake: [
    { x: 5, y: 5 },
    { x: 4, y: 5 },
    { x: 3, y: 5 },
  ],
  direction: "right",
  food: { x: 15, y: 15 },
});

describe("cobrinha: selo como comida", () => {
  it("comer o selo avisa uma vez, some, e não vale ponto nem cresce", () => {
    const s = { ...base(), bonus: { x: 6, y: 5 } };
    const ate = step(s, "right");
    expect(ate.bonusEaten).toBe(true);
    expect(ate.bonus).toBeNull();
    expect(ate.score).toBe(0);
    expect(ate.snake).toHaveLength(3);
    const next = step(ate, "right");
    expect(next.bonusEaten).toBe(false);
  });

  it("passar longe do selo não muda nada nele", () => {
    const s = { ...base(), bonus: { x: 10, y: 10 } };
    const moved = step(s, "right");
    expect(moved.bonus).toEqual({ x: 10, y: 10 });
    expect(moved.bonusEaten).toBe(false);
  });

  it("withBonus põe o selo numa casa livre, fora da cobra, da comida e longe da cabeça", () => {
    for (let i = 0; i < 50; i++) {
      const s = withBonus(base());
      const b = s.bonus!;
      expect(s.snake.some((p) => p.x === b.x && p.y === b.y)).toBe(false);
      expect(b).not.toEqual(s.food);
      expect(Math.max(Math.abs(b.x - 5), Math.abs(b.y - 5))).toBeGreaterThan(3);
    }
  });

  it("a comida nova nunca nasce em cima do selo", () => {
    for (let i = 0; i < 50; i++) {
      const s = { ...base(), food: { x: 6, y: 5 }, bonus: { x: 9, y: 9 } };
      const ate = step(s, "right");
      expect(ate.food).not.toEqual({ x: 9, y: 9 });
    }
  });
});
