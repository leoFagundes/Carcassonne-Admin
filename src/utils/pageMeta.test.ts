import { describe, expect, it } from "vitest";
import { PAGE_META, eventMeta, pageShareTitle } from "./pageMeta";

describe("pageShareTitle", () => {
  it("junta o nome da página com o nome da casa", () => {
    expect(pageShareTitle("Cardápio")).toBe("Cardápio · Carcassonne Pub");
  });

  it("sem nome de página fica só o nome da casa", () => {
    expect(pageShareTitle("   ")).toBe("Carcassonne Pub");
  });
});

describe("PAGE_META", () => {
  it("toda página tem título e descrição", () => {
    for (const meta of Object.values(PAGE_META)) {
      expect(meta.title.trim()).not.toBe("");
      expect(meta.description.trim()).not.toBe("");
    }
  });

  it("textos neutros, sem falar com o cliente na segunda pessoa", () => {
    for (const meta of Object.values(PAGE_META)) {
      expect(`${meta.title} ${meta.description}`).not.toMatch(/\bvoc[eê]s?\b/i);
    }
  });
});

describe("eventMeta", () => {
  it("usa o nome e a descrição do evento", () => {
    expect(eventMeta({ name: " Quiz de Natal ", description: "Perguntas sobre jogos.", subtype: "quiz" })).toEqual({
      title: "Quiz de Natal",
      description: "Perguntas sobre jogos.",
    });
  });

  it("sem descrição usa um texto pelo tipo do evento", () => {
    expect(eventMeta({ name: "Bolão da Copa", description: "", subtype: "bolao" }).description).toBe(
      "Bolão no Carcassonne Pub: palpites e classificação ao vivo.",
    );
    expect(eventMeta({ name: "Fantasias", description: " ", subtype: "votacao" }).description).toBe(
      "Votação no Carcassonne Pub: escolha do público, ao vivo.",
    );
  });

  it("evento não encontrado vira um título genérico", () => {
    expect(eventMeta(null)).toEqual({ title: "Evento", description: "Eventos e torneios do Carcassonne Pub." });
  });

  it("descrição longa é cortada no fim de uma palavra, com reticências", () => {
    const long = "palavra ".repeat(40).trim();
    const { description } = eventMeta({ name: "X", description: long, subtype: "quiz" });
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("palavra…")).toBe(true);
  });

  it("quebras de linha da descrição viram espaço", () => {
    expect(eventMeta({ name: "X", description: "Linha 1\n\nLinha 2", subtype: "quiz" }).description).toBe("Linha 1 Linha 2");
  });
});
