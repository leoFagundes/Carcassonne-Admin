import { describe, expect, it } from "vitest";
import { hiddenUntilEndOfNight, isPopupHidden, popupHideKey } from "./popupHide";

describe("hiddenUntilEndOfNight", () => {
  it("escondido à noite: volta a aparecer às 6h da manhã seguinte", () => {
    expect(hiddenUntilEndOfNight(new Date(2026, 11, 25, 21, 30))).toEqual(new Date(2026, 11, 26, 6, 0));
  });

  it("escondido de madrugada: ainda é a mesma noite (6h do mesmo dia)", () => {
    expect(hiddenUntilEndOfNight(new Date(2026, 11, 26, 0, 40))).toEqual(new Date(2026, 11, 26, 6, 0));
  });

  it("escondido de manhã: vale até as 6h do dia seguinte", () => {
    expect(hiddenUntilEndOfNight(new Date(2026, 11, 26, 6, 0))).toEqual(new Date(2026, 11, 27, 6, 0));
  });
});

describe("isPopupHidden", () => {
  const now = new Date(2026, 11, 25, 22, 0);

  it("esconde só enquanto a data guardada não passou", () => {
    expect(isPopupHidden(new Date(2026, 11, 26, 6, 0).toISOString(), now)).toBe(true);
    expect(isPopupHidden(new Date(2026, 11, 25, 21, 0).toISOString(), now)).toBe(false);
  });

  it("sem nada guardado (ou guardado errado), mostra", () => {
    expect(isPopupHidden(null, now)).toBe(false);
    expect(isPopupHidden("ontem", now)).toBe(false);
  });

  it("cada popup tem a sua chave: esconder um não esconde os outros", () => {
    expect(popupHideKey("abc")).not.toBe(popupHideKey("xyz"));
  });
});
