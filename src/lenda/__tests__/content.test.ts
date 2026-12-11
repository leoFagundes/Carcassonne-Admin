import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/services/server/lenda/content";
import { normalizeAnswer, SPOT_CHAPTER, splitRich } from "../core";
import { viewFor } from "../engine";

const plain = (text: string) => splitRich(text).map((p) => p.text).join("");
// a resposta como palavra(s) inteira(s) dentro do texto normalizado
const containsWords = (text: string, words: string) =>
  new RegExp(`(^|[^A-Z0-9])${words.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}($|[^A-Z0-9])`).test(normalizeAnswer(text));

describe("lenda: conteúdo real", () => {
  it("conteúdo real: 5 capítulos, toda resposta já normalizada, selo ⇔ fragmento", () => {
    expect(CHAPTERS.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
    for (const c of CHAPTERS) {
      expect(c.answers.length).toBeGreaterThan(0);
      for (const a of c.answers) expect(normalizeAnswer(a)).toBe(a);
      expect(c.spot === null).toBe(c.fragment === null);
    }
  });

  it("lugares, ferramentas e imagens como no desenho", () => {
    expect(CHAPTERS.map((c) => c.spot)).toEqual(["ajuda", null, "fosso", "perdida", null]);
    expect(CHAPTERS.map((c) => c.tool?.kind ?? null)).toEqual(["lente", null, null, "marcador", null]);
    expect(CHAPTERS.map((c) => c.image)).toEqual([
      "/images/lenda/cap-1.svg",
      "/images/lenda/cap-2-tabuleiro.svg",
      null,
      null,
      "/images/lenda/cap-5-salao.svg",
    ]);
    // as fotos que entregam a resposta só depois de resolvido
    expect(CHAPTERS.map((c) => c.imageAfter ?? null)).toEqual([null, "/images/lenda/cap-2.png", null, null, "/images/lenda/cap-5.png"]);
    // o jogo ficou sem dicas
    for (const c of CHAPTERS) expect(c.hints).toEqual([]);
  });

  it("o mapa selo → capítulo do cliente bate com o conteúdo", () => {
    for (const c of CHAPTERS) if (c.spot) expect(SPOT_CHAPTER[c.spot]).toBe(c.n);
    expect(Object.keys(SPOT_CHAPTER).length).toBe(CHAPTERS.filter((c) => c.spot).length);
  });

  it("capítulo 1: a gravura com as letras só vai depois do selo, e só para a lente", () => {
    const base = { season: 2, chapter: 1, spot: "ajuda" as const, seals: [], startedAt: 0, chapterAt: 0, lastTryAt: 0, finishedAt: null };
    expect(viewFor(base, CHAPTERS, 0).chapters[0].image).toBe("/images/lenda/cap-1.svg");
    expect(viewFor(base, CHAPTERS, 0).chapters[0].lensImage).toBeNull();
    const sealed = viewFor({ ...base, seals: ["ajuda"] }, CHAPTERS, 0).chapters[0];
    expect([sealed.image, sealed.lensImage]).toEqual(["/images/lenda/cap-1.svg", CHAPTERS[0].imageWithTool]);
  });

  it("capítulo 4: pelos furos do marcador, na casa certa, sai a resposta (e só nela)", () => {
    const c = CHAPTERS[3];
    const grid = c.grid!;
    const holes = c.tool!.kind === "marcador" ? c.tool!.holes : [];
    const read = (r0: number, c0: number) => holes.map(([r, k]) => grid[r0 + r][c0 + k]).join("");
    expect(read(2, 3)).toBe(c.answers[0]);
    for (let r = 0; r + 5 <= grid.length; r++)
      for (let k = 0; k + 5 <= grid[0].length; k++) if (r !== 2 || k !== 3) expect(c.answers).not.toContain(read(r, k));
  });

  it("nada que vai para o navegador (título, história, enigma, imagem) entrega a própria resposta", () => {
    for (const c of CHAPTERS) {
      const fields: Record<string, string> = {
        título: c.title,
        história: c.story.map(plain).join(" "),
        enigma: c.riddle,
        // nome do arquivo com separadores virando espaço ("klaus-jurgen.png" pegaria)
        imagem: (c.image ?? "").replace(/[/_.&-]+/g, " "),
        dicas: c.hints.join(" "),
        "achado do selo": c.fragment ?? "",
      };
      // cada resposta aceita inteira, e cada palavra da principal (ex.: "KLAUS" sozinho)
      const needles = new Set<string>(c.answers);
      for (const w of c.answers[0].split(/[ -]/)) if (w.length >= 4) needles.add(w);
      for (const [field, text] of Object.entries(fields)) {
        for (const n of needles) expect(containsWords(text, n), `capítulo ${c.n}, ${field}: ${n}`).toBe(false);
      }
      expect(c.image === null || /^\/images\/lenda\/cap-\d(-[a-z0-9]+)?\.(png|svg)$/.test(c.image)).toBe(true);
    }
  });

  it("histórias de 2 a 4 parágrafos, sem você/vocês", () => {
    for (const c of CHAPTERS) {
      expect(c.story.length).toBeGreaterThanOrEqual(2);
      expect(c.story.length).toBeLessThanOrEqual(4);
      for (const p of [...c.story, ...c.hints, c.riddle]) expect(p).not.toMatch(/\bvoc[eê]s?\b/i);
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.riddle.length).toBeGreaterThan(0);
    }
  });

  it("capítulo 5: as quatro respostas anteriores estão no chão do salão", () => {
    const words = CHAPTERS.slice(0, 4).map((c) => c.answers[0]);
    expect(words).toEqual(["CITE", "KLAUS", "LICAS", "ESTANTE"]);
  });
});
