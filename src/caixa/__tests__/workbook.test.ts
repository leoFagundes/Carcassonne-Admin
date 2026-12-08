import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CASH_SETTINGS } from "../defaults";
import { parseCashWorkbook, sameAsSaved, DAYS_SHEET } from "../sheets";
import type { CashDay, CashSettings } from "../types";
import { buildCashWorkbook, workbookToSheets } from "../workbook";

const settings: CashSettings = {
  ...DEFAULT_CASH_SETTINGS,
  staff: [{ id: "ana", name: "Ana", active: true, weekdays: [3, 4, 5, 6, 0], shares: 1 }],
};
const day = (date: string, amounts: Record<string, number>, extra: Partial<CashDay> = {}): CashDay => ({
  date,
  amounts,
  methods: [],
  repique: 0,
  customers: 0,
  staff: [],
  ...extra,
});

/** Grava em .xlsx e lê de volta, como no navegador. */
async function roundTrip(wb: ExcelJS.Workbook) {
  const again = new ExcelJS.Workbook();
  await again.xlsx.load(await wb.xlsx.writeBuffer());
  return again;
}

describe("planilha do Caixa formatada", () => {
  it("exportação volta pela importação sem avisos (título, total do dia e linha de total ignorados)", async () => {
    const days = [
      day("2026-11-06", { dinheiro: 21266, "credito-visa": 187785 }, { repique: 46665, customers: 77, staff: [{ id: "ana", name: "Ana", shares: 1 }] }),
      day("2026-11-07", { pix: 9040 }, { customers: 3, staff: [{ id: "ana", name: "Ana", shares: 1 }] }),
    ];
    const wb = await roundTrip(buildCashWorkbook(ExcelJS, { ym: "2026-11", settings, days }));
    const back = parseCashWorkbook(workbookToSheets(wb), settings);
    expect(back.format).toBe("caixa");
    expect(back.warnings).toEqual([]);
    expect(back.days.map((d) => d.date)).toEqual(["2026-11-06", "2026-11-07"]);
    expect(back.days.every((d, i) => sameAsSaved(d, days[i]))).toBe(true);
  });

  it("modelo em branco: título no topo, cabeçalho fixo, moeda nas formas e totais por fórmula", async () => {
    const wb = await roundTrip(buildCashWorkbook(ExcelJS, { ym: "2026-11", settings, days: [] }));
    const ws = wb.getWorksheet(DAYS_SHEET)!;
    expect(String(ws.getCell("A1").value)).toContain("novembro de 2026");
    const headerRow = ws.getRow(4);
    const header = (headerRow.values as unknown[]).slice(1).map(String);
    expect(header[0]).toBe("Data");
    expect(header).toContain("Total do dia");
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    const visa = header.indexOf("Crédito Visa (3)") + 1;
    expect(ws.getRow(5).getCell(visa).numFmt).toContain("R$");
    const totals = ws.getRow(4 + 30 + 1);
    expect(String(totals.getCell(1).value)).toBe("Total");
    expect((totals.getCell(visa).value as { formula: string }).formula).toMatch(/^SUM\(/);
  });

  it("abas extras (resumos) entram com cabeçalho e moeda nas colunas pedidas", async () => {
    const wb = await roundTrip(
      buildCashWorkbook(ExcelJS, { ym: "2026-11", settings, days: [], extra: [{ name: "Resumo", rows: [["Item", "Valor (R$)"], ["Arrecadação", 10]], money: [1] }] }),
    );
    const ws = wb.getWorksheet("Resumo")!;
    expect(ws.getCell("A1").value).toBe("Item");
    expect(ws.getCell("B2").numFmt).toContain("R$");
  });
});
