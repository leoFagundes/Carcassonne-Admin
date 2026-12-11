import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/services/server/lenda/content";
import { normalizeAnswer, splitRich } from "../core";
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

  it("lugares, fragmentos e imagens como no desenho", () => {
    expect(CHAPTERS.map((c) => c.spot)).toEqual(["ajuda", null, "fosso", "retrato", null]);
    expect(CHAPTERS.map((c) => c.fragment)).toEqual(["CITÉ", null, "TREZE", "ESTANTE", null]);
    expect(CHAPTERS.map((c) => c.image)).toEqual([
      "/images/lenda/cap-1.svg",
      "/images/lenda/cap-2.png",
      null,
      null,
      "/images/lenda/cap-5.png",
    ]);
    expect(CHAPTERS[0].answers).toContain("CITE");
    expect(CHAPTERS[1].answers).toContain("KLAUS JURGEN");
    expect(CHAPTERS[2].answers).toContain("TREZE");
    expect(CHAPTERS[3].answers).toContain("ESTANTE");
    expect(CHAPTERS[4].answers).toEqual(expect.arrayContaining(["JOGOS", "JOGOS DE TABULEIRO"]));
  });

  it("capítulo 2: a foto (que mostra o nome) só vai depois de resolvido", () => {
    const base = { season: 1, spot: null, seals: [], startedAt: 0, lastTryAt: 0, finishedAt: null };
    expect(viewFor({ ...base, chapter: 2 }, CHAPTERS).chapters[1].image).toBeNull();
    expect(viewFor({ ...base, chapter: 3 }, CHAPTERS).chapters[1].image).toBe("/images/lenda/cap-2.png");
  });

  it("o fragmento de cada selo é aceito como resposta", () => {
    for (const c of CHAPTERS) {
      if (c.fragment) expect(c.answers).toContain(normalizeAnswer(c.fragment));
    }
  });

  it("nada que vai para o navegador (título, história, enigma, imagem) entrega a própria resposta", () => {
    for (const c of CHAPTERS) {
      const fields: Record<string, string> = {
        título: c.title,
        história: c.story.map(plain).join(" "),
        enigma: c.riddle,
        // nome do arquivo com separadores virando espaço ("klaus-jurgen.png" pegaria)
        imagem: (c.image ?? "").replace(/[/_.&-]+/g, " "),
      };
      // cada resposta aceita inteira, e cada palavra da principal (ex.: "KLAUS" sozinho)
      const needles = new Set<string>(c.answers);
      for (const w of c.answers[0].split(/[ -]/)) if (w.length >= 4) needles.add(w);
      for (const [field, text] of Object.entries(fields)) {
        for (const n of needles) expect(containsWords(text, n), `capítulo ${c.n}, ${field}: ${n}`).toBe(false);
      }
      expect(c.image === null || /^\/images\/lenda\/cap-\d\.(png|svg)$/.test(c.image)).toBe(true);
    }
  });

  it("histórias de 2 a 4 parágrafos (o capítulo 2 leva as seis frases), sem você/vocês", () => {
    for (const c of CHAPTERS) {
      if (c.n !== 2) {
        expect(c.story.length).toBeGreaterThanOrEqual(2);
        expect(c.story.length).toBeLessThanOrEqual(4);
      }
      for (const p of c.story) expect(p).not.toMatch(/\bvoc[eê]s?\b/i);
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.riddle.length).toBeGreaterThan(0);
    }
  });

  it("capítulo 2: as letras douradas, na ordem anotada, formam a resposta", () => {
    const c = CHAPTERS[1];
    const facts = new Map<number, string>();
    for (const p of c.story) {
      const m = /^(\d)\.\s/.exec(p);
      if (m) facts.set(Number(m[1]), splitRich(p).filter((s) => s.gold).map((s) => s.text).join(""));
    }
    expect([...facts.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    for (const golden of facts.values()) expect(golden.length).toBeGreaterThan(0);

    const orderLine = c.story.find((p) => /espaço/.test(p) && !/^\d\.\s/.test(p));
    expect(orderLine).toBeDefined();
    const [first, second] = orderLine!.split("espaço").map((part) => (part.match(/\d/g) ?? []).map(Number));
    expect(first).toEqual([4, 1, 3]);
    expect(second).toEqual([6, 2, 5]);

    const word = (ns: number[]) => ns.map((n) => facts.get(n)).join("");
    expect(`${word(first)} ${word(second)}`).toBe("KLAUS JÜRGEN");
    expect(c.answers).toContain(normalizeAnswer(`${word(first)} ${word(second)}`));
  });
});
