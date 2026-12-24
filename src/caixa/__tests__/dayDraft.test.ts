import { describe, expect, it } from "vitest";
import { clearDayDraft, DAY_DRAFT_MAX_AGE_MS, dayDraftKey, draftDates, parseDayDraft, readDayDraft, writeDayDraft, type CashDayDraft } from "../dayDraft";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
  };
};

const NOW = 1_800_000_000_000;
const draft: CashDayDraft = {
  date: "2026-12-20",
  basedOn: null,
  savedAt: NOW - 1000,
  amounts: { cred: "100+50", pix: "30" },
  repique: "12,50",
  customers: "40",
  staff: [{ id: "a", name: "Ana", shares: 1 }],
  staffCharges: [{ id: "c1", staffId: "a", name: "Ana", cents: 2500 }],
};

describe("rascunho do fechamento do dia", () => {
  it("grava e lê de volta o que foi digitado, mesmo pela metade", () => {
    const store = memory();
    writeDayDraft(store, { ...draft, amounts: { cred: "100+" } });
    expect(readDayDraft(store, "2026-12-20", NOW)?.amounts).toEqual({ cred: "100+" });
    expect(readDayDraft(store, "2026-12-20", NOW)).toMatchObject({ repique: "12,50", customers: "40", basedOn: null });
  });

  it("um rascunho por dia; limpar apaga só aquele dia", () => {
    const store = memory();
    writeDayDraft(store, draft);
    writeDayDraft(store, { ...draft, date: "2026-12-21" });
    clearDayDraft(store, "2026-12-20");
    expect(readDayDraft(store, "2026-12-20", NOW)).toBeNull();
    expect(readDayDraft(store, "2026-12-21", NOW)).not.toBeNull();
  });

  it("descarta rascunho velho, de outra data ou estragado", () => {
    expect(parseDayDraft({ ...draft, savedAt: NOW - DAY_DRAFT_MAX_AGE_MS - 1 }, "2026-12-20", NOW)).toBeNull();
    expect(parseDayDraft(draft, "2026-12-21", NOW)).toBeNull();
    expect(parseDayDraft({ ...draft, amounts: "x" }, "2026-12-20", NOW)).toBeNull();
    const store = memory();
    store.setItem(dayDraftKey("2026-12-20"), "{quebrado");
    expect(readDayDraft(store, "2026-12-20", NOW)).toBeNull();
  });

  it("limpa equipe e consumo inválidos e guarda a versão do fechamento", () => {
    const parsed = parseDayDraft(
      {
        ...draft,
        basedOn: 123,
        staff: [{ id: "a", name: "Ana", shares: 1 }, { id: "", name: "x", shares: 1 }, "lixo"],
        staffCharges: [{ id: "c1", staffId: "a", name: "Ana", cents: 2500 }, { id: "c2", staffId: "b", name: "Bia", cents: -1 }],
      },
      "2026-12-20",
      NOW,
    );
    expect(parsed?.basedOn).toBe(123);
    expect(parsed?.staff).toEqual([{ id: "a", name: "Ana", shares: 1 }]);
    expect(parsed?.staffCharges).toEqual([{ id: "c1", staffId: "a", name: "Ana", cents: 2500 }]);
  });

  it("lista os dias com rascunho (para marcar no calendário)", () => {
    const store = memory();
    writeDayDraft(store, { ...draft, date: "2026-12-21" });
    writeDayDraft(store, draft);
    store.setItem("outra.coisa", "1");
    store.setItem(dayDraftKey("2026-11-01"), JSON.stringify({ ...draft, date: "2026-11-01", savedAt: 1 }));
    expect(draftDates(store, NOW)).toEqual(["2026-12-20", "2026-12-21"]);
  });
});
