import { describe, expect, it } from "vitest";
import { applyAnswer, applySeal, checkEngrave, newProgress, viewFor, type ChapterContent } from "../engine";
import { LENDA_SEASON } from "../core";

const FAKE: ChapterContent[] = [
  { n: 1, title: "A", story: ["s"], riddle: "r", image: null, spot: "ajuda", fragment: "PEDRA", answers: ["PEDRA"] },
  { n: 2, title: "B", story: ["s"], riddle: "r", image: null, spot: null, fragment: null, answers: ["TORRE", "A TORRE"] },
];

describe("lenda engine", () => {
  it("newProgress começa no capítulo 1, com o selo dele e a temporada atual", () => {
    expect(newProgress(42, FAKE)).toEqual({
      season: LENDA_SEASON,
      chapter: 1,
      spot: "ajuda",
      seals: [],
      startedAt: 42,
      lastTryAt: 0,
      finishedAt: null,
    });
  });

  it("viewFor mostra só os capítulos liberados", () => {
    const p = { ...newProgress(0, FAKE) };
    expect(viewFor(p, FAKE).chapters.map((c) => c.n)).toEqual([1]);
    expect(viewFor(null, FAKE).chapters).toEqual([]);
  });

  it("viewFor: resolvidos marcados, fragmento só com o selo achado, nada de respostas", () => {
    const p = { ...newProgress(0, FAKE), chapter: 2 };
    const v = viewFor(p, FAKE);
    expect(v.chapters.map((c) => [c.n, c.solved, c.fragment])).toEqual([
      [1, true, null],
      [2, false, null],
    ]);
    expect(viewFor({ ...p, seals: ["ajuda"] }, FAKE).chapters[0].fragment).toBe("PEDRA");
    expect(JSON.stringify(v.chapters)).not.toContain("answers");
    expect(JSON.stringify(v.chapters)).not.toContain("TORRE");
    // tudo resolvido: os capítulos continuam legíveis, sem passar do total
    expect(viewFor({ ...p, chapter: 3 }, FAKE).chapters.map((c) => c.solved)).toEqual([true, true]);
  });

  it("viewFor: imagem marcada 'solved' só vai depois do capítulo resolvido", () => {
    const withImages: ChapterContent[] = [
      { ...FAKE[0], image: "/a.png", imageWhen: "solved" },
      { ...FAKE[1], image: "/b.png" },
    ];
    const open = { ...newProgress(0, withImages), chapter: 1 };
    expect(viewFor(open, withImages).chapters[0].image).toBeNull();
    const solved = { ...open, chapter: 2 };
    expect(viewFor(solved, withImages).chapters.map((c) => c.image)).toEqual(["/a.png", "/b.png"]);
    expect(JSON.stringify(viewFor(solved, withImages).chapters)).not.toContain("imageWhen");
  });

  it("applySeal: só o selo do capítulo atual devolve o fragmento", () => {
    const p = newProgress(0, FAKE);
    expect(applySeal(p, "fosso", FAKE)).toEqual({ error: "wrong_spot" });
    expect(applySeal(p, "zzz", FAKE)).toEqual({ error: "wrong_spot" });
    const r = applySeal(p, "ajuda", FAKE);
    expect("fragment" in r && r.fragment).toBe("PEDRA");
    expect("progress" in r && r.progress.seals).toEqual(["ajuda"]);
  });

  it("applySeal: clicar de novo devolve o mesmo fragmento sem duplicar o selo", () => {
    const p = { ...newProgress(0, FAKE), seals: ["ajuda" as const] };
    const r = applySeal(p, "ajuda", FAKE);
    expect("progress" in r && r.progress.seals).toEqual(["ajuda"]);
  });

  it("applySeal: capítulo sem selo ou já tudo resolvido → wrong_spot", () => {
    expect(applySeal({ ...newProgress(0, FAKE), chapter: 2 }, "ajuda", FAKE)).toEqual({ error: "wrong_spot" });
    expect(applySeal({ ...newProgress(0, FAKE), chapter: 3 }, "ajuda", FAKE)).toEqual({ error: "wrong_spot" });
  });

  it("applyAnswer: certa avança e troca o spot; errada só marca a tentativa", () => {
    const p = newProgress(0, FAKE);
    const wrong = applyAnswer(p, "x", 5000, FAKE);
    expect("correct" in wrong && wrong.correct).toBe(false);
    expect("progress" in wrong && wrong.progress).toEqual({ ...p, lastTryAt: 5000 });
    const right = applyAnswer(p, " pedra ", 5000, FAKE);
    expect("correct" in right && right.correct).toBe(true);
    expect("progress" in right && right.progress.chapter).toBe(2);
    expect("progress" in right && right.progress.spot).toBeNull();
    expect("progress" in right && right.progress.lastTryAt).toBe(5000);
  });

  it("applyAnswer aceita qualquer forma listada, sem acento nem maiúscula", () => {
    const p = { ...newProgress(0, FAKE), chapter: 2, spot: null };
    const r = applyAnswer(p, "a  tórre", 5000, FAKE);
    expect("progress" in r && r.progress.chapter).toBe(3);
  });

  it("applyAnswer respeita a espera de 2 s", () => {
    const p = { ...newProgress(0, FAKE), lastTryAt: 1000 };
    expect(applyAnswer(p, "PEDRA", 2500, FAKE)).toEqual({ error: "cooldown" });
    const ok = applyAnswer(p, "PEDRA", 3000, FAKE);
    expect("correct" in ok && ok.correct).toBe(true);
  });

  it("applyAnswer depois do último capítulo: done (outra aba já resolveu)", () => {
    const p = { ...newProgress(0, FAKE), chapter: 3 };
    expect(applyAnswer(p, "TORRE", 9000, FAKE)).toEqual({ error: "done" });
  });

  it("checkEngrave", () => {
    const ready = { ...newProgress(0, FAKE), chapter: 6 };
    expect(checkEngrave(ready, ["a"], ["a", "b"], null)).toEqual({ ok: true });
    expect(checkEngrave(ready, [], ["a"], "Mesa 7")).toEqual({ ok: true });
    expect(checkEngrave(null, ["a"], ["a"], null)).toEqual({ error: "not_ready" });
    expect(checkEngrave({ ...ready, chapter: 5 }, ["a"], ["a"], null)).toEqual({ error: "not_ready" });
    expect(checkEngrave({ ...ready, finishedAt: 1 }, ["a"], ["a"], null)).toEqual({ error: "already" });
    expect(checkEngrave(ready, ["zz"], ["a"], null)).toEqual({ error: "unknown_admin" });
    expect(checkEngrave(ready, ["a", "zz"], ["a"], "Nome")).toEqual({ error: "unknown_admin" });
    expect(checkEngrave(ready, [], ["a"], null)).toEqual({ error: "empty" });
    expect(checkEngrave(ready, [], ["a"], "   ")).toEqual({ error: "empty" });
  });
});
