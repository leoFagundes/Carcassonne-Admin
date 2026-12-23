import { describe, expect, it } from "vitest";
import { itemSummary, liveMapView, shortBRL, tableNumberOf } from "../liveMap";
import type { OrderLine } from "../orders";

type C = { id: string; table: number; totalCents: number };
const c = (id: string, table: number, totalCents = 1000): C => ({ id, table, totalCents });
const t = (id: string, label: string | undefined, level = "terreo") => ({ id, label, level });
type Opts = { printed: (c: C) => boolean; idle: (c: C) => boolean; fresh: (c: C) => boolean };
const none: Opts = { printed: () => false, idle: () => false, fresh: () => false };

describe("Mapa do Ao vivo: número da mesa na planta", () => {
  it("aceita '12', 'Mesa 12' e '012'", () => {
    expect(tableNumberOf("12")).toBe(12);
    expect(tableNumberOf("Mesa 12")).toBe(12);
    expect(tableNumberOf("012")).toBe(12);
  });

  it("nome que não é número (ou vazio) não é mesa de comanda", () => {
    expect(tableNumberOf("Salas")).toBeNull();
    expect(tableNumberOf("")).toBeNull();
    expect(tableNumberOf(undefined)).toBeNull();
    expect(tableNumberOf("0")).toBeNull();
  });
});

describe("Mapa do Ao vivo: comandas em cada mesa", () => {
  it("junta as comandas da mesma mesa, com o total", () => {
    const v = liveMapView([t("e12", "12"), t("e5", "5")], [c("a", 12, 1500), c("b", 12, 2500), c("x", 5)], none);
    expect(v.byElement.get("e12")?.comandas.map((x) => x.id)).toEqual(["a", "b"]);
    expect(v.byElement.get("e12")?.totalCents).toBe(4000);
    expect(v.byElement.get("e5")?.comandas.map((x) => x.id)).toEqual(["x"]);
  });

  it("mesa sem comanda fica fora (livre)", () => {
    const v = liveMapView([t("e12", "12"), t("e7", "7")], [c("a", 12)], none);
    expect(v.byElement.has("e7")).toBe(false);
  });

  it("comanda numa mesa que não está na planta vai para 'fora do mapa'", () => {
    const v = liveMapView([t("e12", "12")], [c("a", 12), c("b", 99), c("d", 99), c("e", 40)], none);
    expect(v.offMap.map((m) => m.table)).toEqual([40, 99]);
    expect(v.offMap[1].comandas.map((x) => x.id)).toEqual(["b", "d"]);
  });

  it("a mesma mesa desenhada duas vezes mostra as comandas nas duas", () => {
    const v = liveMapView([t("e12a", "12"), t("e12b", "Mesa 12", "cima")], [c("a", 12)], none);
    expect(v.byElement.get("e12a")?.table).toBe(12);
    expect(v.byElement.get("e12b")?.table).toBe(12);
    expect(v.offMap).toEqual([]);
  });

  it("conta as mesas ocupadas de cada andar", () => {
    const v = liveMapView([t("e1", "1"), t("e2", "2"), t("e30", "30", "cima")], [c("a", 1), c("b", 2), c("d", 30)], none);
    expect(v.levelBusy.get("terreo")).toBe(2);
    expect(v.levelBusy.get("cima")).toBe(1);
  });
});

describe("Mapa do Ao vivo: situação da mesa", () => {
  const list = [c("a", 1), c("b", 1)];
  const view = (opts: Partial<Opts>) => liveMapView([t("e1", "1")], list, { ...none, ...opts }).byElement.get("e1");

  it("com comanda aberta", () => {
    expect(view({})?.state).toBe("aberta");
  });

  it("conta impressa só quando todas as comandas da mesa têm a conta impressa", () => {
    expect(view({ printed: (x) => x.id === "a" })?.state).toBe("aberta");
    expect(view({ printed: () => true })?.state).toBe("impressa");
  });

  it("comanda esquecida (sem conta impressa) marca a mesa", () => {
    expect(view({ idle: (x) => x.id === "b" })?.state).toBe("esquecida");
  });

  it("conta impressa vale mais que esquecida (já está sendo cobrada)", () => {
    expect(view({ idle: () => true, printed: () => true })?.state).toBe("impressa");
  });

  it("pedido novo em qualquer comanda da mesa", () => {
    expect(view({})?.fresh).toBe(false);
    expect(view({ fresh: (x) => x.id === "b" })?.fresh).toBe(true);
  });
});

const line = (name: string, qty: number, extra: Partial<OrderLine> = {}): OrderLine => ({
  key: name + qty,
  kind: "item",
  refId: "r",
  optionId: null,
  code: 1,
  name,
  qty,
  unitCents: 100,
  addons: [],
  side: null,
  notes: "",
  sector: null,
  parts: [],
  ...extra,
});

describe("Mapa do Ao vivo: o que tem na comanda", () => {
  it("soma o mesmo item de envios diferentes, na ordem em que apareceu", () => {
    const r = itemSummary([{ items: [line("Chopp", 2), line("Batata", 1)] }, { items: [line("Chopp", 1, { key: "k2" })] }]);
    expect(r).toEqual([
      { name: "Chopp", qty: 3 },
      { name: "Batata", qty: 1 },
    ]);
  });

  it("tira o que foi cancelado ou transferido e não mostra observação", () => {
    const chopp = line("Chopp", 3);
    const r = itemSummary([
      {
        items: [chopp, line("levar junto", 1, { tag: "obs", key: "o" }), line("Água", 1, { key: "a" })],
        canceled: { [chopp.key]: [{ qty: 1, byName: "x", at: 1 }] },
        moved: { a: [{ qty: 1, byName: "x", at: 1, toNumber: 5 }] },
      },
    ]);
    expect(r).toEqual([{ name: "Chopp", qty: 2 }]);
  });

  it("acompanhamento diferente fica em linha separada", () => {
    const r = itemSummary([{ items: [line("Burger", 1, { side: "Fritas" }), line("Burger", 1, { side: "Salada", key: "b2" })] }]);
    expect(r).toEqual([
      { name: "Burger · Fritas", qty: 1 },
      { name: "Burger · Salada", qty: 1 },
    ]);
  });
});

describe("Mapa do Ao vivo: valor curto na mesa", () => {
  it("reais sem centavos, com ponto no milhar", () => {
    expect(shortBRL(15_490)).toBe("R$ 155");
    expect(shortBRL(125_400)).toBe("R$ 1.254");
    expect(shortBRL(0)).toBe("R$ 0");
  });
});
