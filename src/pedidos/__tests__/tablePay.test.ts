import { describe, expect, it } from "vitest";
import { maxContribution, redivide, sharesWithContributions, tableParts, type Contribution, type TablePayment } from "../tablePay";

const sum = (l: { cents: number }[]) => l.reduce((t, s) => t + s.cents, 0);
const fixed = (label: string, cents: number, from: string | null = null): Contribution => ({ id: label, label, cents, from });
const pay = (person: string, amountCents: number, kind: TablePayment["kind"] = "credito", receivedCents: number | null = null): TablePayment => ({
  id: `${person}-${amountCents}`,
  kind,
  amountCents,
  receivedCents,
  person,
});

describe("sharesWithContributions", () => {
  const equal4 = [
    { label: "Pessoa 1", cents: 2500 },
    { label: "Pessoa 2", cents: 2500 },
    { label: "Pessoa 3", cents: 2500 },
    { label: "Pessoa 4", cents: 2500 },
  ];

  it("sem valor fixo: as partes ficam como estão", () => {
    expect(sharesWithContributions(equal4, [])).toEqual(equal4);
  });

  it("fulano paga R$ 40 da conta toda: o resto divide igual e a soma continua o total", () => {
    const out = sharesWithContributions(equal4, [fixed("Fulano", 4000)]);
    expect(out[0]).toEqual({ label: "Fulano", cents: 4000 });
    expect(out.slice(1).map((s) => s.cents)).toEqual([1500, 1500, 1500, 1500]);
    expect(sum(out)).toBe(10000);
  });

  it("da conta toda com partes diferentes (por comanda): diminui na proporção", () => {
    const base = [
      { label: "Comanda 1001", cents: 6000 },
      { label: "Comanda 1002", cents: 3000 },
    ];
    const out = sharesWithContributions(base, [fixed("Fulano", 3000)]);
    expect(out).toEqual([
      { label: "Fulano", cents: 3000 },
      { label: "Comanda 1001", cents: 4000 },
      { label: "Comanda 1002", cents: 2000 },
    ]);
  });

  it("fulano paga R$ 30 da comanda 1002: só ela diminui", () => {
    const base = [
      { label: "Comanda 1001", cents: 6000 },
      { label: "Comanda 1002", cents: 5000 },
    ];
    const out = sharesWithContributions(base, [fixed("Fulano", 3000, "Comanda 1002")]);
    expect(out).toEqual([
      { label: "Fulano", cents: 3000 },
      { label: "Comanda 1001", cents: 6000 },
      { label: "Comanda 1002", cents: 2000 },
    ]);
  });

  it("parte que zerou some; centavos da proporção não se perdem", () => {
    const out = sharesWithContributions(
      [
        { label: "Pessoa 1", cents: 3334 },
        { label: "Pessoa 2", cents: 3333 },
        { label: "Pessoa 3", cents: 3333 },
      ],
      [fixed("A", 1000), fixed("B", 3333, "Pessoa 3")],
    );
    expect(out.find((s) => s.label === "Pessoa 3")).toBeUndefined();
    expect(sum(out)).toBe(10000);
  });

  it("nome repetido com uma parte: a parte ganha outro número, em ordem", () => {
    const out = sharesWithContributions(
      [
        { label: "Pessoa 1", cents: 5000 },
        { label: "Pessoa 2", cents: 5000 },
      ],
      [fixed("Pessoa 1", 2000)],
    );
    expect(out.map((s) => s.label)).toEqual(["Pessoa 1", "Pessoa 2", "Pessoa 3"]);
    expect(sum(out)).toBe(10000);
  });
});

describe("maxContribution", () => {
  const base = [
    { label: "Comanda 1001", cents: 6000 },
    { label: "Comanda 1002", cents: 5000 },
  ];
  it("da parte de alguém: até o que sobra dela; da conta: até o que sobra de tudo", () => {
    expect(maxContribution(base, [fixed("X", 1000, "Comanda 1002")], "Comanda 1002")).toBe(4000);
    expect(maxContribution(base, [fixed("X", 1000, "Comanda 1002")], null)).toBe(10000);
  });
});

describe("tableParts", () => {
  it("pago, falta e troco de cada parte; pagamento sem parte fica à parte", () => {
    const shares = [
      { label: "Pessoa 1", cents: 8000 },
      { label: "Pessoa 2", cents: 2000 },
    ];
    const r = tableParts(shares, [pay("Pessoa 1", 5000, "dinheiro", 10000), pay("Pessoa 1", 3000), pay("Sumiu", 500)]);
    expect(r.parts[0]).toMatchObject({ label: "Pessoa 1", paidCents: 8000, leftCents: 0, changeCents: 5000 });
    expect(r.parts[1]).toMatchObject({ label: "Pessoa 2", paidCents: 0, leftCents: 2000 });
    expect(r.loose.map((p) => p.person)).toEqual(["Sumiu"]);
    expect(r.paidCents).toBe(8500);
  });
});

describe("redivide (alguém foi embora: o que falta divide de novo)", () => {
  it("o que cada um já pagou vira valor fixo dele; o resto divide igual entre N", () => {
    const shares = [
      { label: "Pessoa 1", cents: 2500 },
      { label: "Pessoa 2", cents: 2500 },
      { label: "Pessoa 3", cents: 2500 },
      { label: "Pessoa 4", cents: 2500 },
    ];
    const payments = [pay("Pessoa 1", 2500), pay("Pessoa 2", 1000)];
    const r = redivide(shares, payments, 2, (i) => `r${i}`);
    expect(r.contributions).toEqual([
      { id: "r0", label: "Pessoa 1", cents: 2500, from: null },
      { id: "r1", label: "Pessoa 2", cents: 1000, from: null },
    ]);
    expect(r.people).toBe(2);
    // Com o igual de 2 sobre o total, o resto (6500) fica 3250 + 3250, com outros nomes
    const base = [
      { label: "Pessoa 1", cents: 5000 },
      { label: "Pessoa 2", cents: 5000 },
    ];
    const out = sharesWithContributions(base, r.contributions);
    expect(out).toEqual([
      { label: "Pessoa 1", cents: 2500 },
      { label: "Pessoa 2", cents: 1000 },
      { label: "Pessoa 3", cents: 3250 },
      { label: "Pessoa 4", cents: 3250 },
    ]);
    // Os pagamentos continuam nas mesmas partes: Pessoa 1 e 2 já estão pagas
    const parts = tableParts(out, payments).parts;
    expect(parts.map((p) => p.leftCents)).toEqual([0, 0, 3250, 3250]);
  });
});
