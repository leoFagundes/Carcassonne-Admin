import { describe, expect, it } from "vitest";
import { fromLaunchField, pickComandas } from "../pickComandas";

const c = (id: string, number: number, table: number) => ({ id, number, table, treino: false });
const open = [c("a", 1001, 4), c("b", 1002, 4), c("d", 1010, 7)];
const on = { entrada: true };

describe("fromLaunchField (o que já estava digitado no Lançar)", () => {
  const from = (t: string, by: "comanda" | "mesa" = "comanda") => fromLaunchField(t, by, open);
  it("comanda,mesa vira só a comanda; m42 e o modo Mesa viram mesa", () => {
    expect(from("1001,5")).toEqual({ text: "1001", by: "comanda" });
    expect(from("1001,")).toEqual({ text: "1001", by: "comanda" });
    expect(from("m42")).toEqual({ text: "42", by: "mesa" });
    expect(from("4,7", "mesa")).toEqual({ text: "4,7", by: "mesa" });
  });
  it("duas comandas abertas continuam duas", () => {
    expect(from("1001,1002")).toEqual({ text: "1001,1002", by: "comanda" });
    expect(from("1001,1002,1010")).toEqual({ text: "1001,1002,1010", by: "comanda" });
    // Comanda com o mesmo número da mesa em que a primeira está: é a mesa
    expect(fromLaunchField("1001,4", "comanda", [...open, c("z", 4, 9)])).toEqual({ text: "1001", by: "comanda" });
  });
});

describe("pickComandas", () => {
  it("uma, várias (na ordem digitada) ou a mesa", () => {
    expect(pickComandas("1001", "comanda", open, on)).toEqual({ kind: "ok", comandas: [{ id: "a", number: 1001 }], byTable: false });
    expect(pickComandas("1010,1001", "comanda", open, on)).toMatchObject({ comandas: [{ id: "d" }, { id: "a" }] });
    expect(pickComandas("4", "mesa", open, on)).toMatchObject({ comandas: [{ id: "a" }, { id: "b" }], byTable: true });
    expect(pickComandas("4,7", "mesa", open, on)).toMatchObject({ comandas: [{ id: "a" }, { id: "b" }, { id: "d" }] });
  });
  it("a que não pediu nada pergunta antes; confirmada, entra só com a entrada", () => {
    expect(pickComandas("1001,1050", "comanda", open, on)).toEqual({ kind: "vazias", numbers: [1050] });
    expect(pickComandas("1001,1050", "comanda", open, { entrada: true, confirmEmpty: true })).toMatchObject({ comandas: [{ id: "a", number: 1001 }, { id: "vazia:1050", number: 1050 }] });
    expect(pickComandas("1050", "comanda", open, { entrada: false })).toEqual({ kind: "erro", error: "A comanda 1050 não está aberta." });
  });
  it("mesa vazia, texto sem sentido e gente demais: avisa", () => {
    expect(pickComandas("30", "mesa", open, on)).toMatchObject({ kind: "erro" });
    expect(pickComandas("", "comanda", open, on)).toMatchObject({ kind: "erro" });
    expect(pickComandas("0", "comanda", open, on)).toMatchObject({ kind: "erro" });
    expect(pickComandas("1,2,3,4,5,6,7,8,9,10,11", "comanda", open, { entrada: true, confirmEmpty: true })).toMatchObject({ kind: "erro" });
  });
});
