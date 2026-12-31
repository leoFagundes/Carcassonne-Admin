import { describe, expect, it } from "vitest";
import { heldName } from "../heldLaunch";
import type { LaunchCombo, LaunchItem } from "../orders";

const item = (name: string, code = 101) => ({ kind: "item", name, code }) as LaunchItem;

describe("heldName", () => {
  it("um item só, sem quantidade", () => {
    expect(heldName({ kind: "item", entry: item("Chopp Pilsen"), qty: 1 })).toBe("Chopp Pilsen");
  });
  it("com quantidade, item e combo", () => {
    expect(heldName({ kind: "item", entry: item("Chopp Pilsen"), qty: 3 })).toBe("3x Chopp Pilsen");
    expect(heldName({ kind: "combo", entry: { kind: "combo", name: "Combo Dupla", code: 901 } as LaunchCombo, qty: 2 })).toBe("2x Combo Dupla");
  });
  it("meio a meio ainda sem a outra metade", () => {
    expect(heldName({ kind: "half", entry: item("Pizza de Atum") })).toBe("Pizza de Atum, meio a meio");
  });
});
