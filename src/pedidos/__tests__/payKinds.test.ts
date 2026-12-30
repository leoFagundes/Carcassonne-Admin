import { describe, expect, it } from "vitest";
import type { CashMethod } from "@/caixa/types";
import { kindMethods, kindOfMethodId } from "../payKinds";

const m = (id: string, kind: CashMethod["kind"], active = true): CashMethod => ({ id, name: id, kind, feeBps: 250, active, order: 0 });

describe("kindMethods (fechamento só com o tipo)", () => {
  it("um item por tipo que tem forma ativa, na ordem Dinheiro, Crédito, Débito, Pix", () => {
    const out = kindMethods([m("stone-deb", "debito"), m("cielo-deb", "debito"), m("pix", "pix"), m("din", "dinheiro"), m("visa", "credito")]);
    expect(out.map((x) => [x.id, x.name, x.kind])).toEqual([
      ["tipo:dinheiro", "Dinheiro", "dinheiro"],
      ["tipo:credito", "Crédito", "credito"],
      ["tipo:debito", "Débito", "debito"],
      ["tipo:pix", "Pix", "pix"],
    ]);
    expect(out.every((x) => x.active && x.feeBps === 0)).toBe(true);
  });

  it("tipo sem forma ativa não aparece; Outros só se o Caixa tiver", () => {
    expect(kindMethods([m("pix", "pix"), m("deb", "debito", false)]).map((x) => x.kind)).toEqual(["pix"]);
    expect(kindMethods([m("vale", "outro")]).map((x) => x.name)).toEqual(["Outros"]);
  });

  it("segue a ordem das formas do Caixa (o tipo da primeira forma vem primeiro)", () => {
    const at = (id: string, kind: CashMethod["kind"], order: number, active = true): CashMethod => ({ ...m(id, kind, active), order });
    const out = kindMethods([at("din", "dinheiro", 3), at("pix", "pix", 0), at("visa", "credito", 2), at("elo-deb", "debito", 1), at("velho", "dinheiro", -1, false)]);
    expect(out.map((x) => x.kind)).toEqual(["pix", "debito", "credito", "dinheiro"]);
    expect(out.map((x) => x.order)).toEqual([0, 1, 2, 3]);
  });

  it("reconhece o id de tipo", () => {
    expect(kindOfMethodId("tipo:debito")).toBe("debito");
    expect(kindOfMethodId("tipo:xyz")).toBeNull();
    expect(kindOfMethodId("stone-deb")).toBeNull();
  });
});
