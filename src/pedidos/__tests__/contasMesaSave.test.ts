import { describe, expect, it } from "vitest";
import { saveGroups, type ContasSaveServices } from "../../app/(admin)/pedidos/contasMesaSave";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import type { Comanda } from "../orders";
import type { PendingConta } from "../pendingConta";
import { planGroups } from "../tableContas";

const comanda = (id: string, number: number) => ({ id, number, table: 42, treino: false, openedAt: 1, orderCount: 0 }) as unknown as Comanda;
const BY_ID = new Map(["a", "b", "c", "d", "e"].map((id, i) => [id, comanda(id, 1001 + i)]));

const pend = (id: string, comandaIds: string[], extra: Partial<PendingConta> = {}): PendingConta => ({
  id,
  treino: false,
  comandaIds,
  numbers: [],
  tables: [42],
  options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
  adjustments: [],
  split: { mode: "livre", people: 2, owners: {}, moves: {} },
  payments: [],
  printed: { totalCents: 0, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "", orderCounts: {} },
  printedAt: null,
  ...extra,
});

function fake() {
  const calls: string[] = [];
  const services: ContasSaveServices = {
    savePrintedConta: (async (id: string | null, d: { comandaIds: string[] }) => (calls.push(`impressa ${id ?? "nova"} ${d.comandaIds.join("+")}`), id ?? "n")) as never,
    saveDraftConta: (async (d: { comandaIds: string[] }) => (calls.push(`montagem nova ${d.comandaIds.join("+")}`), "n")) as never,
    saveDraftContaAt: (async (id: string, d: { comandaIds: string[] }) => void calls.push(`montagem ${id} ${d.comandaIds.join("+")}`)) as never,
    deletePendingConta: (async (id: string) => void calls.push(`apaga ${id}`)) as never,
    printConta: (async (x: { numbers: number[] }) => (calls.push(`papel ${x.numbers.join("+")}`), "j")) as never,
  };
  return { calls, services };
}

const run = (groups: string[][], pendings: PendingConta[], print: boolean, services: ContasSaveServices) =>
  saveGroups({ ...planGroups(groups, pendings), byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "Ana", sector: "Bar", print, services });

describe("gravar as contas da mesa", () => {
  it("imprimir: cada conta sai; a impressa que não mudou não sai de novo", async () => {
    const { calls, services } = fake();
    const r = await run([["a", "b", "c"], ["d"], ["e"]], [pend("p1", ["a", "b", "c"], { printedAt: 5 })], true, services);
    expect(calls).toEqual(["impressa nova d", "papel 1004", "impressa nova e", "papel 1005"]);
    expect(r).toEqual({ printed: 2, failed: [] });
  });
  it("imprimir: conta que mudou sai de novo no mesmo registro", async () => {
    const { calls, services } = fake();
    await run([["a", "b", "c"]], [pend("p1", ["a", "b"], { printedAt: 5 })], true, services);
    expect(calls).toEqual(["impressa p1 a+b+c", "papel 1001+1002+1003"]);
  });
  it("só separar: juntas ficam em montagem, sozinha não precisa de conta, impressa que mudou volta para montagem", async () => {
    const { calls, services } = fake();
    await run([["a", "b"], ["c"], ["d", "e"]], [pend("p1", ["a", "b", "c"], { printedAt: 5 })], false, services);
    expect(calls).toEqual(["montagem p1 a+b", "montagem nova d+e"]);
    const two = fake();
    await run([["a"], ["b"]], [pend("p1", ["a", "b"])], false, two.services);
    expect(two.calls).toEqual(["apaga p1"]);
  });
  it("conta antiga espalhada é apagada antes; com pagamento nunca", async () => {
    const { calls, services } = fake();
    await run([["a", "b", "c", "d"]], [pend("p1", ["a", "b"]), pend("old", ["c", "d"])], false, services);
    expect(calls).toEqual(["apaga old", "montagem p1 a+b+c+d"]);
    const paid = fake();
    const pay = [{ id: "x" }] as unknown as PendingConta["payments"];
    await saveGroups({ plans: [], drop: [pend("old", ["c", "d"], { payments: pay })], byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "", sector: "Bar", print: false, services: paid.services });
    expect(paid.calls).toEqual([]);
  });
  it("uma falha não para as outras", async () => {
    const { calls, services } = fake();
    services.printConta = (async (x: { numbers: number[] }) => {
      if (x.numbers[0] === 1004) throw new Error("offline");
      calls.push(`papel ${x.numbers.join("+")}`);
      return "j";
    }) as never;
    const r = await run([["d"], ["e"]], [], true, services);
    expect(r.failed).toEqual([{ numbers: [1004], message: "não foi possível gravar (confira a internet)" }]);
    expect(calls).toContain("papel 1005");
  });
});
