import { describe, expect, it } from "vitest";
import { applyAnswer, applySeal, checkEngrave, hintsAt, renamedStone, rewindTo, newProgress, viewFor, type ChapterContent } from "../engine";
import { LENDA_SEASON, sanitizeProgress } from "../core";

const FAKE: ChapterContent[] = [
  { n: 1, title: "A", story: ["s"], riddle: "r", image: null, hints: ["h1", "h2", "h3"], spot: "ajuda", fragment: "PEDRA", answers: ["PEDRA"] },
  { n: 2, title: "B", story: ["s"], riddle: "r", image: null, hints: [], spot: null, fragment: null, answers: ["TORRE", "A TORRE"] },
];

describe("lenda engine", () => {
  it("newProgress começa no capítulo 1, com o selo dele e a temporada atual", () => {
    expect(newProgress(42, FAKE)).toEqual({
      season: LENDA_SEASON,
      chapter: 1,
      spot: "ajuda",
      seals: [],
      startedAt: 42,
      chapterAt: 42,
      lastTryAt: 0,
      finishedAt: null,
    });
  });

  it("viewFor mostra só os capítulos liberados", () => {
    const p = { ...newProgress(0, FAKE) };
    expect(viewFor(p, FAKE, 0).chapters.map((c) => c.n)).toEqual([1]);
    expect(viewFor(null, FAKE, 0).chapters).toEqual([]);
  });

  it("viewFor: resolvidos marcados, fragmento só com o selo achado, nada de respostas", () => {
    const p = { ...newProgress(0, FAKE), chapter: 2 };
    const v = viewFor(p, FAKE, 0);
    expect(v.chapters.map((c) => [c.n, c.solved, c.fragment])).toEqual([
      [1, true, null],
      [2, false, null],
    ]);
    expect(viewFor({ ...p, seals: ["ajuda"] }, FAKE, 0).chapters[0].fragment).toBe("PEDRA");
    expect(JSON.stringify(v.chapters)).not.toContain("answers");
    expect(JSON.stringify(v.chapters)).not.toContain("TORRE");
    // tudo resolvido: os capítulos continuam legíveis, sem passar do total
    expect(viewFor({ ...p, chapter: 3 }, FAKE, 0).chapters.map((c) => c.solved)).toEqual([true, true]);
  });

  it("viewFor: imagem depois de resolvido e imagem com a ferramenta do selo", () => {
    const withImages: ChapterContent[] = [
      { ...FAKE[0], image: "/a.png", imageWithTool: "/a-lente.png", imageAfter: "/a-foto.png", tool: { kind: "lente" } },
      { ...FAKE[1], image: "/b.png", grid: ["AB", "CD"], tool: { kind: "marcador", holes: [[0, 1]] } },
    ];
    const open = newProgress(0, withImages);
    const v0 = viewFor(open, withImages, 0).chapters[0];
    expect([v0.image, v0.lensImage, v0.tool]).toEqual(["/a.png", null, null]);
    const v1 = viewFor({ ...open, seals: ["ajuda"] }, withImages, 0).chapters[0];
    // a gravura à mostra continua a limpa; a das letras só vai para dentro da lente
    expect([v1.image, v1.lensImage, v1.tool]).toEqual(["/a.png", "/a-lente.png", { kind: "lente" }]);
    const solved = viewFor({ ...open, chapter: 2, seals: ["ajuda"] }, withImages, 0).chapters;
    expect([solved[0].image, solved[0].lensImage]).toEqual(["/a-foto.png", null]);
    // capítulo sem selo: a ferramenta já vem junto, e a grade sempre
    expect([solved[1].grid, solved[1].tool]).toEqual([["AB", "CD"], { kind: "marcador", holes: [[0, 1]] }]);
    expect(JSON.stringify(solved)).not.toContain("imageWithTool");
    expect(JSON.stringify(solved)).not.toContain("imageAfter");
  });

  it("hintsAt: uma dica a cada marca de tempo, e quando sai a próxima", () => {
    const min = 60_000;
    expect(hintsAt(["a", "b", "c"], 0, 29 * min)).toEqual({ hints: [], nextHintAt: 30 * min });
    expect(hintsAt(["a", "b", "c"], 0, 30 * min)).toEqual({ hints: ["a"], nextHintAt: 60 * min });
    expect(hintsAt(["a", "b", "c"], 1000, 95 * min)).toEqual({ hints: ["a", "b", "c"], nextHintAt: null });
    expect(hintsAt(["a"], 0, 0)).toEqual({ hints: [], nextHintAt: 30 * min });
    expect(hintsAt([], 0, 0)).toEqual({ hints: [], nextHintAt: null });
  });

  it("viewFor: dicas contam desde a abertura do capítulo, e somem depois de resolvido", () => {
    const p = { ...newProgress(0, FAKE), chapterAt: 10 * 60_000 };
    expect(viewFor(p, FAKE, 45 * 60_000).chapters[0].hints).toEqual(["h1"]);
    expect(viewFor({ ...p, chapter: 2 }, FAKE, 999 * 60_000).chapters[0]).toMatchObject({ hints: [], nextHintAt: null });
  });

  it("acertar reinicia o relógio das dicas", () => {
    const r = applyAnswer(newProgress(0, FAKE), "PEDRA", 7000, FAKE);
    expect("progress" in r && r.progress.chapterAt).toBe(7000);
  });

  it("progresso de outra temporada não vale (começa de novo)", () => {
    const p = newProgress(5, FAKE);
    expect(sanitizeProgress(p)).toEqual(p);
    expect(sanitizeProgress({ ...p, season: LENDA_SEASON - 1 })).toBeNull();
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

  it("rewindTo: volta ao capítulo, desfaz ele e os seguintes, mantém os anteriores", () => {
    const three: ChapterContent[] = [
      FAKE[0],
      { ...FAKE[1], spot: "fosso", fragment: "MURO" },
      { ...FAKE[1], n: 3, spot: "perdida", fragment: "FITA", answers: ["FIM"] },
    ];
    // tudo resolvido e gravado na muralha
    const done = { ...newProgress(0, three), chapter: 4, spot: null, seals: ["ajuda", "fosso", "perdida"] as const, finishedAt: 50, lastTryAt: 40 };
    const r = rewindTo({ ...done, seals: [...done.seals] }, 2, 999, three);
    if (!("progress" in r)) throw new Error("esperava progresso");
    expect(r.progress).toMatchObject({ chapter: 2, spot: "fosso", seals: ["ajuda"], chapterAt: 999, lastTryAt: 0, finishedAt: 50 });
    const v = viewFor(r.progress, three, 999).chapters;
    expect(v.map((c) => [c.n, c.solved])).toEqual([[1, true], [2, false]]);
    // capítulo ainda não alcançado ou inexistente: nada muda
    expect(rewindTo({ ...newProgress(0, three) }, 2, 1, three)).toEqual({ error: "bad_chapter" });
    expect(rewindTo({ ...done, seals: [] }, 0, 1, three)).toEqual({ error: "bad_chapter" });
    expect(rewindTo({ ...done, seals: [] }, 1.5, 1, three)).toEqual({ error: "bad_chapter" });
  });

  it("rewindTo no capítulo aberto: só o selo dele some", () => {
    const p = { ...newProgress(0, FAKE), seals: ["ajuda" as const] };
    const r = rewindTo(p, 1, 5, FAKE);
    expect("progress" in r && [r.progress.chapter, r.progress.seals]).toEqual([1, []]);
  });

  it("selo de capítulo resolvido abre sempre", () => {
    const p = { ...newProgress(0, FAKE), chapter: 2, spot: null, seals: [] };
    const again = applySeal(p, "ajuda", FAKE);
    expect("fragment" in again && again.fragment).toBe("PEDRA");
    expect("progress" in again && again.progress.seals).toEqual(["ajuda"]);
  });

  it("applySeal: selo de capítulo ainda não alcançado → wrong_spot", () => {
    const two: ChapterContent[] = [FAKE[0], { ...FAKE[1], spot: "fosso", fragment: "MURO" }];
    expect(applySeal(newProgress(0, two), "fosso", two)).toEqual({ error: "wrong_spot" });
    const r = applySeal({ ...newProgress(0, two), chapter: 2 }, "fosso", two);
    expect("fragment" in r && r.fragment).toBe("MURO");
    // tudo resolvido: os selos continuam abrindo
    expect("fragment" in applySeal({ ...newProgress(0, two), chapter: 3 }, "ajuda", two)).toBe(true);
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

  it("renamedStone: pedra com os nomes do cadastro acompanha; nome escrito à mão fica", () => {
    const names = { a: "Leo", b: "Ana" };
    // nova (marcada)
    expect(renamedStone({ name: "Leonardo & Ana", adminIds: ["a", "b"], custom: false }, "a", null, names)).toBe("Leo & Ana");
    expect(renamedStone({ name: "Mesa 7", adminIds: ["a"], custom: true }, "a", "Leonardo", names)).toBeNull();
    // antiga (sem marca): só se o gravado era o nome de antes
    expect(renamedStone({ name: "Leonardo & Ana", adminIds: ["a", "b"] }, "a", "Leonardo", names)).toBe("Leo & Ana");
    expect(renamedStone({ name: "Os Guardiões", adminIds: ["a", "b"] }, "a", "Leonardo", names)).toBeNull();
    expect(renamedStone({ name: "Leonardo", adminIds: ["a"] }, "a", null, names)).toBeNull();
    // sem nome, longo demais, outra pessoa ou nada mudou: fica
    expect(renamedStone({ name: "X", adminIds: ["a", "c"], custom: false }, "a", null, names)).toBeNull();
    expect(renamedStone({ name: "Leo", adminIds: ["a"], custom: false }, "a", null, { a: "x".repeat(40) })).toBeNull();
    expect(renamedStone({ name: "Ana", adminIds: ["b"], custom: false }, "a", null, names)).toBeNull();
    expect(renamedStone({ name: "Leo", adminIds: ["a"], custom: false }, "a", null, names)).toBeNull();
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
