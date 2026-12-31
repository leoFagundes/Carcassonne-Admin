import { describe, expect, it } from "vitest";
import type { Payment } from "../contas";
import { cashSuggestions, computerPayments, importedId, mergePayments, paymentsFor, tableView, WHOLE_PART, type PartPayment, type TablePayment } from "../tablePay";

const pay = (person: string, amountCents: number, over: Partial<PartPayment> = {}): PartPayment => ({ id: `${person}-${amountCents}`, kind: "pix", amountCents, receivedCents: null, person, ...over });
const igual = (total: number, n: number) => Array.from({ length: n }, (_, i) => ({ label: `Pessoa ${i + 1}`, cents: Math.floor(total / n) + (i < total % n ? 1 : 0) }));
const comandas = (a: number, b: number, c = 0) => [{ label: "Comanda 1001", cents: a }, { label: "Comanda 1002", cents: b }, ...(c ? [{ label: "Comanda 1003", cents: c }] : [])];
const lefts = (v: ReturnType<typeof tableView>) => v.parts.map((p) => p.leftCents);

describe("tableView", () => {
  it("sem pagamento: as partes como na divisão", () => {
    const v = tableView(10000, igual(10000, 3), [], "igual");
    expect(v.parts.map((p) => p.cents)).toEqual([3334, 3333, 3333]);
    expect(v).toMatchObject({ paidCents: 0, leftCents: 10000, overCents: 0, note: "" });
  });
  it("Igual: quem paga a mais diminui a parte dos outros por igual", () => {
    const v = tableView(12000, igual(12000, 3), [pay("Pessoa 1", 6000)], "igual");
    expect(lefts(v)).toEqual([0, 3000, 3000]);
    expect(v.note).toContain("Pessoa 1 pagou");
  });
  it("Comandas: a sobra sai de quem vem depois", () => {
    const v = tableView(10000, comandas(4000, 3000, 3000), [pay("Comanda 1002", 5000)], "comanda");
    expect(lefts(v)).toEqual([4000, 0, 1000]);
  });
  it("pagamento sem nome (computador) abate do total antes de dividir", () => {
    const v = tableView(10000, igual(10000, 2), [pay("", 4000, { computer: "Crédito" })], "igual");
    expect(lefts(v)).toEqual([3000, 3000]);
    expect(v.loose).toHaveLength(1);
  });
  it("mudou de Comandas para Igual depois de um pagar: o resto divide entre quem ficou", () => {
    const v = tableView(9000, igual(9000, 2), [pay("Comanda 1001", 3000)], "igual");
    expect(lefts(v)).toEqual([3000, 3000]);
  });
  it("sem nome em Comandas: sai na proporção do que cada uma ainda deve, sem mexer em quem já pagou", () => {
    const v = tableView(10000, comandas(4000, 4000, 2000), [pay("Comanda 1001", 4000), pay("", 3000)], "comanda");
    expect(lefts(v)).toEqual([0, 2000, 1000]);
  });
  it("inteira: uma parte só", () => {
    const v = tableView(5000, [{ label: WHOLE_PART, cents: 5000 }], [pay(WHOLE_PART, 2000)], "livre");
    expect(lefts(v)).toEqual([3000]);
  });
  it("algo saiu da conta depois de pago: ninguém deve e mostra quanto passou", () => {
    const v = tableView(5000, igual(5000, 2), [pay("Pessoa 1", 4000), pay("Pessoa 2", 4000)], "igual");
    expect(v).toMatchObject({ leftCents: 0, overCents: 3000 });
    expect(lefts(v)).toEqual([0, 0]);
  });
  it("a soma do que falta nas partes é sempre o que falta na conta", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 3000; k++) {
      const n = 1 + rnd(6);
      const mode = (["igual", "comanda", "itens"] as const)[rnd(3)];
      const raw = Array.from({ length: n }, () => rnd(9000));
      const total = raw.reduce((a, b) => a + b, 0);
      const base = mode === "igual" ? igual(total, n) : raw.map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
      const pays: PartPayment[] = [];
      let left = total;
      for (let j = rnd(5); j > 0 && left > 0; j--) {
        const cents = 1 + rnd(left);
        left -= cents;
        pays.push(pay(rnd(4) ? `Pessoa ${1 + rnd(n)}` : "outra", cents, { id: `p${j}` }));
      }
      const v = tableView(total, base, pays, mode);
      expect(v.leftCents).toBe(left);
      expect(lefts(v).reduce((a, b) => a + b, 0)).toBe(left);
      expect(v.parts.every((p) => p.cents >= 0)).toBe(true);
    }
  });
});

describe("paymentsFor (uma ou mais partes de uma vez)", () => {
  let n = 0;
  const id = () => `n${++n}`;
  const a = { label: "Comanda 1001", leftCents: 4000 };
  const b = { label: "Comanda 1002", leftCents: 3000 };
  it("o casal paga junto: um pagamento por parte, troco no último", () => {
    const r = paymentsFor([a, b], 7000, "dinheiro", 10000, id);
    expect(r.map((p) => [p.person, p.amountCents, p.receivedCents])).toEqual([["Comanda 1001", 4000, null], ["Comanda 1002", 3000, 6000]]);
  });
  it("valor maior que a parte fica com ela; menor paga um pedaço", () => {
    expect(paymentsFor([a], 5000, "pix", null, id).map((p) => p.amountCents)).toEqual([5000]);
    expect(paymentsFor([a, b], 4500, "pix", null, id).map((p) => p.amountCents)).toEqual([4000, 500]);
  });
  it("dinheiro exato não tem troco", () => {
    expect(paymentsFor([a], 4000, "dinheiro", 4000, id)[0].receivedCents).toBeNull();
  });
});

describe("o que o computador já lançou", () => {
  const pc = (id: string, person: string, amountCents: number): Payment => ({ id, methodId: "x", methodName: "Visa", kind: "credito", amountCents, receivedCents: null, person });
  it("entra só para ler, e o que veio da própria mesa não conta duas vezes", () => {
    const mine: TablePayment[] = [{ id: "abc", kind: "pix", amountCents: 1000, receivedCents: null, person: "Pessoa 1" }];
    const r = computerPayments([pc(importedId("abc"), "Pessoa 1", 1000), pc("z", "", 2500)], mine);
    expect(r).toEqual([{ id: "pc:z", kind: "credito", amountCents: 2500, receivedCents: null, person: "", computer: "Visa" }]);
  });
});

describe("mergePayments (dois aparelhos na mesma conta)", () => {
  const p = (id: string): TablePayment => ({ id, kind: "pix", amountCents: 100, receivedCents: null, person: "Pessoa 1" });
  const ids = (l: TablePayment[]) => l.map((x) => x.id);
  it("junta o que cada um recebeu", () => {
    expect(ids(mergePayments([p("a")], [p("b")], []))).toEqual(["a", "b"]);
  });
  it("o que foi apagado lá sai daqui; o que foi apagado aqui não volta", () => {
    expect(ids(mergePayments([p("a"), p("b")], [p("b")], ["a", "b"]))).toEqual(["b"]);
    expect(ids(mergePayments([p("b")], [p("a"), p("b")], ["a", "b"]))).toEqual(["b"]);
  });
});

describe("cashSuggestions", () => {
  it("o valor exato e as próximas notas", () => {
    expect(cashSuggestions(4350)).toEqual([4350, 5000, 6000, 10000]);
    expect(cashSuggestions(0)).toEqual([]);
  });
});
