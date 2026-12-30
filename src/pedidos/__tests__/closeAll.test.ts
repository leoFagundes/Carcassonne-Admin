import { describe, expect, it } from "vitest";
import { fillPayments, totalsByMethod } from "../closeAll";
import type { Payment } from "../contas";

const pix = { id: "m1", name: "Pix", kind: "pix" as const };
let n = 0;
const id = () => `p${++n}`;
const paid = (person: string, amountCents: number) => ({ id: id(), methodId: "m2", methodName: "Dinheiro", kind: "dinheiro", amountCents, receivedCents: null, person }) as Payment;
const view = (l: Payment[]) => l.map((p) => [p.person, p.amountCents]);

describe("fechar todas: o que falta em cada conta", () => {
  it("conta sem divisão: um pagamento com o que falta", () => {
    const [p, ...rest] = fillPayments(4000, [], [], pix, id);
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ methodId: "m1", methodName: "Pix", kind: "pix", amountCents: 4000, receivedCents: null, person: "" });
  });
  it("já paga: nada a lançar", () => expect(fillPayments(0, [{ label: "Pessoa 1", cents: 10 }], [], pix, id)).toEqual([]));
  it("dividida: um por parte que ainda deve", () => {
    const shares = [{ label: "Pessoa 1", cents: 1000 }, { label: "Pessoa 2", cents: 1000 }, { label: "Pessoa 3", cents: 1000 }];
    expect(view(fillPayments(1600, shares, [paid("Pessoa 1", 1000), paid("Pessoa 2", 400)], pix, id))).toEqual([["Pessoa 2", 600], ["Pessoa 3", 1000]]);
  });
  it("a soma é sempre o que falta (pagamento sem dono no meio, ou parte sem dono)", () => {
    const shares = [{ label: "Pessoa 1", cents: 1000 }, { label: "Pessoa 2", cents: 1000 }];
    expect(view(fillPayments(1500, shares, [paid("", 500)], pix, id))).toEqual([["Pessoa 1", 1000], ["Pessoa 2", 500]]);
    expect(view(fillPayments(2500, shares, [], pix, id))).toEqual([["Pessoa 1", 1000], ["Pessoa 2", 1000], ["", 500]]);
  });
  it("passou do limite de pagamentos: um só", () => {
    const shares = Array.from({ length: 20 }, (_, i) => ({ label: `Pessoa ${i + 1}`, cents: 100 }));
    expect(view(fillPayments(2000, shares, Array.from({ length: 15 }, () => paid("", 1)), pix, id))).toEqual([["", 2000]]);
  });
  it("resumo por forma, só as usadas", () => {
    expect(totalsByMethod([{ remainingCents: 100, methodId: "a" }, { remainingCents: 50, methodId: "b" }, { remainingCents: 30, methodId: "a" }, { remainingCents: 0, methodId: null }], [{ id: "c", name: "C" }, { id: "a", name: "A" }, { id: "b", name: "B" }])).toEqual([
      { id: "a", name: "A", cents: 130 },
      { id: "b", name: "B", cents: 50 },
    ]);
  });
});
