import { describe, expect, it } from "vitest";
import { clearDraft, DRAFT_MAX_AGE_MS, draftKey, linesSig, parseDraft, readDraft, resendOrderId, writeDraft, type LaunchDraft } from "../launchDraft";

const line = { key: "a", kind: "item", refId: "x1", optionId: null, code: 101, name: "Chope", qty: 2, unitCents: 1500, addons: [], side: null, notes: "", sector: "Bar", parts: [] } as unknown as LaunchDraft["lines"][number];
const draft: LaunchDraft = { number: 1001, table: 5, lines: [line], savedAt: 1000 };

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe("rascunho da tela de lançar", () => {
  it("guarda e devolve a comanda com os itens", () => {
    const s = memory();
    writeDraft(s, "u1", draft);
    const back = readDraft(s, "u1", 2000);
    expect(back?.number).toBe(1001);
    expect(back?.table).toBe(5);
    expect(back?.lines.map((l) => l.code)).toEqual([101]);
  });

  it("cada usuário tem o seu", () => {
    const s = memory();
    writeDraft(s, "u1", draft);
    expect(readDraft(s, "u2", 2000)).toBeNull();
  });

  it("velho demais não volta e é apagado", () => {
    const s = memory();
    writeDraft(s, "u1", draft);
    expect(readDraft(s, "u1", 1000 + DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(s.m.has(draftKey("u1"))).toBe(false);
  });

  it("sem itens, número ruim ou lixo: nada", () => {
    expect(parseDraft({ ...draft, lines: [] }, 2000)).toBeNull();
    expect(parseDraft({ ...draft, number: 0 }, 2000)).toBeNull();
    expect(parseDraft("x", 2000)).toBeNull();
    const s = memory();
    s.setItem(draftKey("u1"), "{quebrado");
    expect(readDraft(s, "u1", 2000)).toBeNull();
  });

  it("mesa inválida vira sem mesa", () => {
    expect(parseDraft({ ...draft, table: -3 }, 2000)?.table).toBeNull();
  });

  it("limpar apaga", () => {
    const s = memory();
    writeDraft(s, "u1", draft);
    clearDraft(s, "u1");
    expect(readDraft(s, "u1", 2000)).toBeNull();
  });
});

describe("rascunho: nome do cliente", () => {
  it("volta com o nome digitado", () => {
    expect(parseDraft({ ...draft, customerName: " Ana " }, 2000)?.customerName).toBe("Ana");
  });
  it("sem nome, fica sem", () => {
    expect(parseDraft(draft, 2000)?.customerName).toBeUndefined();
  });
});

describe("rascunho: envio em andamento (não duplicar ao voltar para a tela)", () => {
  it("guarda o id do envio que estava saindo; id estranho é descartado", () => {
    const s = memory();
    writeDraft(s, "u1", { ...draft, sendingId: "abc123XYZ" });
    expect(readDraft(s, "u1", 2000)?.sendingId).toBe("abc123XYZ");
    expect(parseDraft({ ...draft, sendingId: "../x" }, 2000)).not.toHaveProperty("sendingId");
    expect(parseDraft(draft, 2000)).not.toHaveProperty("sendingId");
  });

  it("reenviar o rascunho recuperado usa o mesmo id se os itens não mudaram", () => {
    const resend = { id: "abc", sig: linesSig([line]) };
    expect(resendOrderId(resend, [line], () => "novo")).toBe("abc");
    expect(resendOrderId(resend, [line, { ...line, key: "b" }], () => "novo")).toBe("novo");
    expect(resendOrderId(null, [line], () => "novo")).toBe("novo");
  });
});
