import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CACHE_WAIT_MS, createCacheGate } from "../cacheGate";

describe("leitura da comanda: cópia do aparelho x servidor", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("com internet, ignora a cópia do aparelho e espera o servidor (a comanda aberta não vira 'nova')", () => {
    const got: (string | null)[] = [];
    const gate = createCacheGate<string | null>((v) => got.push(v), { online: () => true });
    gate.push(null, true); // cópia velha: "não existe"
    expect(got).toEqual([]);
    gate.push("1001 na mesa 5", false); // servidor
    expect(got).toEqual(["1001 na mesa 5"]);
    vi.advanceTimersByTime(CACHE_WAIT_MS * 2);
    expect(got).toEqual(["1001 na mesa 5"]);
  });

  it("servidor demorando demais: usa a cópia do aparelho para não travar", () => {
    const got: (string | null)[] = [];
    const gate = createCacheGate<string | null>((v) => got.push(v), { online: () => true });
    gate.push("cópia", true);
    vi.advanceTimersByTime(CACHE_WAIT_MS - 1);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(got).toEqual(["cópia"]);
  });

  it("cópia mais nova substitui a anterior enquanto espera (vale a última)", () => {
    const got: (string | null)[] = [];
    const gate = createCacheGate<string | null>((v) => got.push(v), { online: () => true });
    gate.push("a", true);
    gate.push("b", true);
    vi.advanceTimersByTime(CACHE_WAIT_MS);
    expect(got).toEqual(["b"]);
  });

  it("sem internet, a cópia do aparelho vale na hora", () => {
    const got: (string | null)[] = [];
    const gate = createCacheGate<string | null>((v) => got.push(v), { online: () => false });
    gate.push("cópia", true);
    expect(got).toEqual(["cópia"]);
  });

  it("depois do servidor, as próximas mudanças chegam direto; parar cancela a espera", () => {
    const got: (string | null)[] = [];
    const gate = createCacheGate<string | null>((v) => got.push(v), { online: () => true });
    gate.push("servidor", false);
    gate.push("mudou aqui", true); // escrita local, já confirmada pelo servidor antes
    expect(got).toEqual(["servidor", "mudou aqui"]);

    const other: string[] = [];
    const g2 = createCacheGate<string>((v) => other.push(v), { online: () => true });
    g2.push("cópia", true);
    g2.stop();
    vi.advanceTimersByTime(CACHE_WAIT_MS * 2);
    expect(other).toEqual([]);
  });
});
