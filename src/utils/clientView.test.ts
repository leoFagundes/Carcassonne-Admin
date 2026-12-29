import { describe, expect, it } from "vitest";
import { clientPageUrl, siteAreaOff } from "./clientView";

describe("siteAreaOff", () => {
  it("área desligada em Configurações → Geral", () => {
    expect(siteAreaOff({ disabledAreas: { cardapio: true }, isMusicRecommendationEnable: true }, { area: "cardapio" })).toBe(true);
    expect(siteAreaOff({ disabledAreas: { cardapio: true }, isMusicRecommendationEnable: true }, { area: "ludoteca" })).toBe(false);
  });

  it("recomendação de música tem a própria chave", () => {
    expect(siteAreaOff({ isMusicRecommendationEnable: false }, { music: true })).toBe(true);
    expect(siteAreaOff({ isMusicRecommendationEnable: true }, { music: true })).toBe(false);
  });

  it("sem configurações ainda, ou página sem área, não avisa", () => {
    expect(siteAreaOff(null, { area: "cardapio" })).toBe(false);
    expect(siteAreaOff({ isMusicRecommendationEnable: true }, {})).toBe(false);
  });
});

describe("clientPageUrl", () => {
  it("monta o endereço completo", () => {
    expect(clientPageUrl("/clientMenu", "https://www.carcassonnepub.com.br")).toBe("https://www.carcassonnepub.com.br/clientMenu");
    expect(clientPageUrl("/clientEventos/abc", "http://localhost:3000")).toBe("http://localhost:3000/clientEventos/abc");
  });
});
