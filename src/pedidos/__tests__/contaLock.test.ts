import { describe, expect, it } from "vitest";
import { contaLock } from "../contaLock";
import type { PendingConta } from "../pendingConta";
import type { SharedLine } from "../sharedLines";

const conta = (id: string, shared: SharedLine[] = [], payments: unknown[] = []) => ({ id, comandaIds: ["c1", "c1002", "x"].filter((c) => shared.some((s) => s.comandaId === c) || !shared.length), numbers: [1002], options: { shared }, payments }) as unknown as PendingConta;
const out = (id: string, number: number, to: { number: number; fixed?: boolean }[]): SharedLine => ({
  id, dir: "out", key: id, lineId: null, comandaId: `c${number}`, number, ownW: 1, to: to.map((t) => ({ comandaId: `c${t.number}`, w: 1, cents: 100, serviceBaseCents: 0, ...t })),
});
const part = (id: string, label: string, fromNumber: number): SharedLine => ({ id, dir: "in", comandaId: "x", label, of: "item", qty: 1, cents: 100, serviceBaseCents: 0, fromId: "y", fromNumber, wholeCents: 200 });

describe("contaLock", () => {
  it("livre", () => {
    expect(contaLock(null, [])).toBeNull();
    expect(contaLock(conta("a"), [])).toBeNull();
  });
  it("item dividido: o mesmo texto dos dois lados", () => {
    const a = conta("a", [out("s1", 1002, [{ number: 1004 }, { number: 1001 }])]);
    const b = conta("b", [part("s1", "Chopp Pilsen", 1002)]);
    for (const p of [a, b]) {
      const l = contaLock(p, [a, b])!;
      expect(l.why).toBe("Tem item dividido com outra conta: Chopp Pilsen da 1002 com a 1004 e 1001.");
      expect(l.short).toBe("Item dividido");
      expect(l.how).toBe("Outras podem entrar. Para mover, desfazer a divisão no fechamento.");
    }
  });
  it("só quem participa da divisão fica preso", () => {
    const p = { ...conta("a", [out("s1", 1002, [{ number: 1003 }])]), comandaIds: ["c1001", "c1002"], numbers: [1001, 1002] };
    expect(contaLock(p, [p])).toMatchObject({ short: "Item dividido: 1002", how: "Só a 1002 fica presa. Para mover, desfazer a divisão no fechamento." });
  });
  it("vários itens: mostra dois", () => {
    const a = conta("a", ["s1", "s2", "s3"].map((id) => out(id, 1002, [{ number: 1004 }])));
    expect(contaLock(a, [a])!.why).toMatch(/; e mais 1\.$/);
  });
  it("uma das contas já fechou: não dá para desfazer", () => {
    const b = conta("b", [part("s1", "Fritas", 1002)]);
    expect(contaLock(b, [b])).toMatchObject({ why: "Tem item dividido com outra conta: Fritas da 1002.", how: expect.stringContaining("já fechou") });
    const a = conta("a", [out("s1", 1002, [{ number: 1004, fixed: true }])]);
    expect(contaLock(a, [a])!.how).toContain("já fechou");
  });
  it("pagamento vem antes", () => {
    const l = contaLock(conta("a", [out("s1", 1, [{ number: 2 }])], [{}]), [])!;
    expect([l.kind, l.why]).toEqual(["pago", "A conta já tem um pagamento lançado."]);
  });
});
