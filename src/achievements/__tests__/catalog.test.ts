import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, achievementInfo, earnedAchievements, parseClaim, SNAKE_ACHIEVEMENT_SCORE, snakeAchievementFor, withAchievement } from "../catalog";

describe("lista de conquistas", () => {
  it("quatro, na ordem: lenda, cobrinha normal, cobrinha com obstáculos, selo perdido", () => {
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual(["muralha", "cobra-normal", "cobra-obstaculos", "selo-perdido"]);
    expect(achievementInfo("cobra-normal")?.name).toBeTruthy();
    expect(achievementInfo("nao-existe")).toBeNull();
  });

  it("cobrinha: a partir de 25 pontos, por modo", () => {
    expect(SNAKE_ACHIEVEMENT_SCORE).toBe(25);
    expect(snakeAchievementFor("normal", 24)).toBeNull();
    expect(snakeAchievementFor("normal", 25)).toBe("cobra-normal");
    expect(snakeAchievementFor("obstacles", 31)).toBe("cobra-obstaculos");
  });

  it("conquistas de alguém: só as conhecidas, na ordem da lista, sem repetir", () => {
    const list = [
      { id: "selo-perdido", at: 3 },
      { id: "lixo", at: 1 },
      { id: "muralha", at: 2 },
      { id: "selo-perdido", at: 9 },
      "x",
    ];
    expect(earnedAchievements(list)).toEqual([
      { id: "muralha", at: 2 },
      { id: "selo-perdido", at: 3 },
    ]);
    expect(earnedAchievements(undefined)).toEqual([]);
  });

  it("dar uma conquista: acrescenta uma vez; quem já tem fica igual (null)", () => {
    expect(withAchievement(undefined, "cobra-normal", 5)).toEqual([{ id: "cobra-normal", at: 5 }]);
    const prev = [{ id: "muralha", at: 1 }];
    expect(withAchievement(prev, "cobra-normal", 5)).toEqual([...prev, { id: "cobra-normal", at: 5 }]);
    expect(withAchievement([...prev, { id: "cobra-normal", at: 2 }], "cobra-normal", 9)).toBeNull();
  });
});

describe("pedido de conquista (vindo do navegador)", () => {
  it("cobrinha: precisa do modo certo e de 25 pontos ou mais", () => {
    expect(parseClaim({ id: "cobra-normal", mode: "normal", score: 25 })).toBe("cobra-normal");
    expect(parseClaim({ id: "cobra-obstaculos", mode: "obstacles", score: 40 })).toBe("cobra-obstaculos");
    expect(parseClaim({ id: "cobra-normal", mode: "normal", score: 24 })).toBeNull();
    expect(parseClaim({ id: "cobra-normal", mode: "obstacles", score: 30 })).toBeNull();
    expect(parseClaim({ id: "cobra-normal", mode: "normal", score: 25.5 })).toBeNull();
    expect(parseClaim({ id: "cobra-normal", mode: "normal", score: 1e9 })).toBeNull();
  });

  it("selo perdido: só o id", () => {
    expect(parseClaim({ id: "selo-perdido" })).toBe("selo-perdido");
  });

  it("a da lenda nunca vem por aqui; lixo é recusado", () => {
    expect(parseClaim({ id: "muralha" })).toBeNull();
    expect(parseClaim({ id: "qualquer" })).toBeNull();
    expect(parseClaim(null)).toBeNull();
    expect(parseClaim("selo-perdido")).toBeNull();
  });
});
