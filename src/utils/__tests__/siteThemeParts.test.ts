import { describe, expect, it } from "vitest";
import {
  FULL_PARTS,
  MINIMAL_PARTS,
  minimalParts,
  normalizeThemeCustoms,
  normalizeThemeParts,
  normalizeThemeStyle,
  normalizeThemeStyles,
  resolveThemeParts,
  themeHighlights,
} from "../siteThemes";

describe("versões dos temas", () => {
  it("aceita completa, minimalista e personalizada (o resto vira completa)", () => {
    expect(normalizeThemeStyle("custom")).toBe("custom");
    expect(normalizeThemeStyle("minimal")).toBe("minimal");
    expect(normalizeThemeStyle("qualquer")).toBe("full");
    expect(normalizeThemeStyles({ natal: "custom", halloween: "minimal", junina: "full", inventado: "custom" })).toEqual({
      natal: "custom",
      halloween: "minimal",
    });
  });

  it("partes vindas do banco: o que faltar ou vier errado fica como na completa", () => {
    expect(normalizeThemeParts({ landscape: false, particles: "high" })).toEqual({ ...FULL_PARTS, landscape: false, particles: "high" });
    expect(normalizeThemeParts({ top: "sim", particles: "muitas" })).toEqual(FULL_PARTS);
    expect(normalizeThemeParts(null)).toEqual(FULL_PARTS);
  });

  it("personalizadas: só temas de verdade (e não o padrão)", () => {
    const customs = normalizeThemeCustoms({ natal: { sky: false }, default: { sky: false }, inventado: {}, junina: "x" });
    expect(Object.keys(customs)).toEqual(["natal"]);
    expect(customs.natal?.sky).toBe(false);
  });

  it("resolve o que cada versão mostra", () => {
    expect(resolveThemeParts("junina", "full")).toEqual(FULL_PARTS);
    expect(resolveThemeParts("junina", "minimal")).toEqual(MINIMAL_PARTS);
    // Na minimalista do Halloween a lua fica
    expect(resolveThemeParts("halloween", "minimal").sky).toBe(true);
    expect(minimalParts("natal").sky).toBe(true);
    // Personalizada sem nada salvo começa igual à completa
    expect(resolveThemeParts("carnaval", "custom")).toEqual(FULL_PARTS);
    const mine = { ...FULL_PARTS, actors: false, particles: "low" as const };
    expect(resolveThemeParts("carnaval", "custom", { carnaval: mine })).toEqual(mine);
  });

  it("lista do que aparece segue as partes ligadas", () => {
    const all = themeHighlights("halloween", FULL_PARTS);
    expect(all).toContain("Lua cheia com nuvens passando");
    expect(all).toContain("Brasas subindo");
    const few = themeHighlights("halloween", { ...MINIMAL_PARTS, sky: true });
    expect(few).not.toContain("Morcegos e um espectro passando");
    expect(few).toContain("Brasas subindo (pouco)");
    expect(themeHighlights("halloween", { ...FULL_PARTS, particles: "off" })).not.toContain("Brasas subindo");
    // Parte que o tema não tem não aparece (a Oktoberfest não tem animações passando)
    expect(themeHighlights("oktoberfest", FULL_PARTS).length).toBe(6);
  });
});
