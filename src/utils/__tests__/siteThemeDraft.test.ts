import { describe, expect, it } from "vitest";
import { FULL_PARTS, MINIMAL_PARTS } from "../siteThemes";
import {
  draftChanges,
  draftParts,
  draftPayload,
  draftStyle,
  emptyDraft,
  isDraftDirty,
  withParts,
  withStyle,
  type SavedThemeState,
} from "../siteThemeDraft";

const saved: SavedThemeState = { theme: "natal", styles: { halloween: "minimal" }, customs: {} };

describe("rascunho da aba Temas", () => {
  it("começa limpo e igual ao que está no ar", () => {
    const draft = emptyDraft("natal");
    expect(isDraftDirty(saved, draft)).toBe(false);
    expect(draftStyle("halloween", saved, draft)).toBe("minimal");
    expect(draftParts("natal", saved, draft)).toEqual(FULL_PARTS);
  });

  it("escolher outro tema é uma mudança (e voltar desfaz)", () => {
    expect(draftChanges(saved, emptyDraft("junina"))).toEqual([{ theme: "junina", label: "Colocar o tema Festa Junina no ar" }]);
    expect(draftChanges(saved, emptyDraft("default"))[0].label).toBe("Voltar ao visual padrão");
    expect(isDraftDirty(saved, emptyDraft("natal"))).toBe(false);
  });

  it("trocar a versão fica no rascunho; voltar para a salva tira a mudança", () => {
    let draft = withStyle(saved, emptyDraft("natal"), "natal", "minimal");
    expect(draftStyle("natal", saved, draft)).toBe("minimal");
    expect(draftParts("natal", saved, draft).landscape).toBe(false);
    expect(draftChanges(saved, draft).map((c) => c.label)).toEqual(["Natal: versão minimalista"]);
    draft = withStyle(saved, draft, "natal", "full");
    expect(isDraftDirty(saved, draft)).toBe(false);
  });

  it("a personalizada começa igual ao que estava aparecendo", () => {
    const draft = withStyle(saved, emptyDraft("halloween"), "halloween", "custom");
    // Halloween estava na minimalista (com a lua)
    expect(draftParts("halloween", saved, draft)).toEqual({ ...MINIMAL_PARTS, sky: true });
  });

  it("mexer nas partes só conta com a personalizada escolhida", () => {
    let draft = withStyle(saved, emptyDraft("natal"), "natal", "custom");
    draft = withParts(saved, draft, "natal", { ...FULL_PARTS, particles: "high" });
    expect(draftParts("natal", saved, draft).particles).toBe("high");
    // Volta para a completa: as partes mexidas não entram (mas ficam guardadas no rascunho)
    draft = withStyle(saved, draft, "natal", "full");
    expect(isDraftDirty(saved, draft)).toBe(false);
    expect(draftPayload(saved, draft)).toEqual({ styles: {}, customs: {} });
    draft = withStyle(saved, draft, "natal", "custom");
    expect(draftParts("natal", saved, draft).particles).toBe("high");
  });

  it("aplicar grava só o que mudou", () => {
    let draft = emptyDraft("halloween");
    draft = withStyle(saved, draft, "halloween", "custom");
    draft = withParts(saved, draft, "halloween", { ...FULL_PARTS, actors: false });
    const payload = draftPayload(saved, draft);
    expect(payload.theme).toBe("halloween");
    expect(payload.styles).toEqual({ halloween: "custom" });
    expect(payload.customs.halloween?.actors).toBe(false);
    expect(draftChanges(saved, draft).map((c) => c.label)).toEqual([
      "Colocar o tema Halloween no ar",
      "Halloween: versão personalizada",
    ]);
  });

  it("partes iguais às salvas não contam como mudança", () => {
    const withCustom: SavedThemeState = { theme: "natal", styles: { natal: "custom" }, customs: { natal: { ...FULL_PARTS, top: false } } };
    let draft = withParts(withCustom, emptyDraft("natal"), "natal", { ...FULL_PARTS, top: true });
    expect(draftChanges(withCustom, draft).map((c) => c.label)).toEqual(["Natal: partes da versão personalizada"]);
    draft = withParts(withCustom, draft, "natal", { ...FULL_PARTS, top: false });
    expect(isDraftDirty(withCustom, draft)).toBe(false);
  });
});
