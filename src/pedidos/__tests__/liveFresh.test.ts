import { describe, expect, it } from "vitest";
import { FRESH_MAX_AGE_MS, freshComandas } from "../liveFresh";

const NOW = 1_000_000_000;
const c = (id: string, lastOrderAt: number | null) => ({ id, lastOrderAt });

describe("Ao vivo: comanda que acabou de receber pedido", () => {
  it("a primeira leitura só guarda (abrir a tela não toca nem destaca)", () => {
    const r = freshComandas(null, [c("a", NOW - 1000)], NOW);
    expect(r.fresh).toEqual([]);
    expect(r.seen.get("a")).toBe(NOW - 1000);
  });

  it("envio novo numa comanda que já estava na tela", () => {
    const first = freshComandas(null, [c("a", NOW - 60_000), c("b", NOW - 60_000)], NOW);
    const r = freshComandas(first.seen, [c("a", NOW - 1000), c("b", NOW - 60_000)], NOW);
    expect(r.fresh).toEqual(["a"]);
  });

  it("comanda nova que chega com pedido", () => {
    const first = freshComandas(null, [c("a", NOW - 60_000)], NOW);
    expect(freshComandas(first.seen, [c("a", NOW - 60_000), c("n", NOW - 500)], NOW).fresh).toEqual(["n"]);
  });

  it("não conta: pedido antigo (internet voltou), comanda aberta sem pedido, nada mudou", () => {
    const first = freshComandas(null, [c("a", NOW - 60_000)], NOW);
    expect(freshComandas(first.seen, [c("a", NOW - FRESH_MAX_AGE_MS - 1)], NOW).fresh).toEqual([]);
    expect(freshComandas(first.seen, [c("a", NOW - 60_000), c("v", null)], NOW).fresh).toEqual([]);
    expect(freshComandas(first.seen, [c("a", NOW - 60_000)], NOW).fresh).toEqual([]);
  });

  it("comanda que saiu (fechada) é esquecida", () => {
    const first = freshComandas(null, [c("a", NOW - 60_000), c("b", NOW - 60_000)], NOW);
    const r = freshComandas(first.seen, [c("a", NOW - 60_000)], NOW);
    expect([...r.seen.keys()]).toEqual(["a"]);
  });
});
