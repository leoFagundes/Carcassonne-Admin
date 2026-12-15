import { describe, expect, it } from "vitest";
import { liveMatches, liveTargets, missingNumbers, parseLiveQuery } from "../liveSearch";

const c = (id: string, number: number, table: number, treino = false) => ({ id, number, table, treino });
const OPEN = [c("a", 1001, 42), c("b", 1002, 42), c("c", 1010, 7), c("d", 10021, 9), c("t", 1001, 3, true)];

describe("busca do Ao vivo: o que foi digitado", () => {
  it("um número, vários números (vírgula, espaço ou +) e mesa (m42)", () => {
    expect(parseLiveQuery("")).toEqual({ kind: "vazio" });
    expect(parseLiveQuery(" 1002 ")).toEqual({ kind: "uma", number: 1002 });
    expect(parseLiveQuery("1001,1002")).toEqual({ kind: "varias", numbers: [1001, 1002] });
    expect(parseLiveQuery("1001 + 1002, 1001")).toEqual({ kind: "varias", numbers: [1001, 1002] });
    expect(parseLiveQuery("m42")).toEqual({ kind: "mesa", tables: [42] });
    expect(parseLiveQuery("M 42")).toEqual({ kind: "mesa", tables: [42] });
    expect(parseLiveQuery("m1,2")).toEqual({ kind: "mesa", tables: [1, 2] });
    expect(parseLiveQuery("abc")).toEqual({ kind: "invalido" });
  });
});

describe("busca do Ao vivo: o que aparece", () => {
  it("um número mostra quem tem o número (ou a mesa) e põe o número exato primeiro", () => {
    expect(liveMatches(parseLiveQuery("1002"), OPEN).map((x) => x.id)).toEqual(["b", "d"]);
    expect(liveMatches(parseLiveQuery("7"), OPEN).map((x) => x.id)).toEqual(["c"]);
  });
  it("vários números e mesa mostram só essas", () => {
    expect(liveMatches(parseLiveQuery("1002,1010"), OPEN).map((x) => x.id)).toEqual(["b", "c"]);
    expect(liveMatches(parseLiveQuery("m42"), OPEN).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("busca do Ao vivo: quem o atalho abre", () => {
  it("um número abre a comanda daquele número, mesmo com outras parecidas na lista (a de verdade antes do treino)", () => {
    expect(liveTargets(parseLiveQuery("1002"), OPEN)).toEqual({ comandas: [OPEN[1]], error: null });
    expect(liveTargets(parseLiveQuery("1001"), OPEN).comandas.map((x) => x.id)).toEqual(["a"]);
  });
  it("vários números abrem juntas, na ordem digitada; número fechado avisa", () => {
    expect(liveTargets(parseLiveQuery("1010,1002"), OPEN).comandas.map((x) => x.id)).toEqual(["c", "b"]);
    expect(liveTargets(parseLiveQuery("1002,1999"), OPEN)).toEqual({ comandas: [], error: "A comanda 1999 não está aberta." });
  });
  it("mesa abre todas as comandas abertas dela", () => {
    expect(liveTargets(parseLiveQuery("m42"), OPEN).comandas.map((x) => x.id)).toEqual(["a", "b"]);
    expect(liveTargets(parseLiveQuery("m5"), OPEN).error).toBe("Nenhuma comanda aberta na mesa 5.");
    expect(liveTargets(parseLiveQuery("m42,7"), OPEN).comandas.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(liveTargets(parseLiveQuery("m5,6"), OPEN).error).toBe("Nenhuma comanda aberta nas mesas 5+6.");
  });
  it("sem nada ou com texto estranho, explica o formato", () => {
    expect(liveTargets(parseLiveQuery(""), OPEN).error).toMatch(/Digite/);
    expect(liveTargets(parseLiveQuery("x"), OPEN).error).toMatch(/Digite/);
  });
  it("respeita o máximo de comandas numa conta", () => {
    const many = Array.from({ length: 12 }, (_, i) => c(`x${i}`, 2000 + i, 50));
    expect(liveTargets(parseLiveQuery("m50"), many).error).toMatch(/No máximo 10/);
  });
});

describe("missingNumbers (comanda que não pediu nada, só a entrada)", () => {
  it("os números digitados que não estão abertos", () => {
    expect(missingNumbers(parseLiveQuery("1005"), OPEN)).toEqual([1005]);
    expect(missingNumbers(parseLiveQuery("1001,1005,1006"), OPEN)).toEqual([1005, 1006]);
    expect(missingNumbers(parseLiveQuery("1001"), OPEN)).toEqual([]);
  });
  it("mesa e busca inválida não abrem comanda", () => {
    expect(missingNumbers(parseLiveQuery("m9"), OPEN)).toEqual([]);
    expect(missingNumbers(parseLiveQuery("abc"), OPEN)).toEqual([]);
  });
});
