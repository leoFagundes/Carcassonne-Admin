import type ExcelJSType from "exceljs";
import { monthLabel } from "./dates";
import { ABOUT_SHEET, COL_DAY_TOTAL, DAYS_SHEET, ROW_TOTAL, templateSheets, type InSheet } from "./sheets";
import type { CashDay, CashSettings } from "./types";

/**
 * Planilha do Caixa formatada (modelo em branco e exportação): título,
 * cabeçalho fixo, moeda, fins de semana destacados, total do dia e linha de
 * total por fórmula. O conteúdo vem de `templateSheets`; a importação ignora
 * o que é só apresentação (título, "Total do dia" e a linha "Total").
 */

type Workbook = ExcelJSType.Workbook;
type Worksheet = ExcelJSType.Worksheet;
type Cell = ExcelJSType.Cell;

/** Aba extra (resumos da exportação): primeira linha é o cabeçalho. */
export interface ExtraSheet {
  name: string;
  rows: (string | number)[][];
  /** Colunas (a partir de 0) em reais. */
  money?: number[];
  /** Linhas (a partir de 0, contando o cabeçalho) que não são dinheiro mesmo numa coluna de reais. */
  plain?: number[];
}

const MONEY = '"R$" #,##0.00;-"R$" #,##0.00;"–"';
const INT = '#,##0;-#,##0;"–"';
const INK = "FF1F1B16";
const MUTED = "FF7A7062";
const HEAD_FILL = "FF2A241C";
const HEAD_INK = "FFF3E3B5";
const GOLD = "FFC9A44C";
const WEEKEND_FILL = "FFF8F3E6";
const TOTAL_FILL = "FFF1E6C8";
const LINE = "FFE3DCCD";

const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const thin = { style: "thin" as const, color: { argb: LINE } };
const grid = { top: thin, left: thin, bottom: thin, right: thin };

function styleHeader(row: ExcelJSType.Row, count: number) {
  row.height = 30;
  for (let c = 1; c <= count; c++) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: HEAD_INK }, size: 10 };
    cell.fill = fill(HEAD_FILL);
    cell.alignment = { vertical: "middle", horizontal: c === 1 ? "left" : "center", wrapText: true };
    cell.border = { ...grid, bottom: { style: "medium", color: { argb: GOLD } } };
  }
}

const colLetter = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

const brToday = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

function daysSheet(wb: Workbook, rows: (string | number)[][], ym: string, dates: string[], exported: boolean, filled: number) {
  const ws = wb.addWorksheet(DAYS_SHEET, { properties: { tabColor: { argb: GOLD } } });
  const [baseHeader, ...body] = rows;
  // Colunas: Data, Dia, formas…, Total do dia, Repique, Clientes, Equipe
  const methodCount = baseHeader.length - 5;
  const firstMethod = 3;
  const lastMethod = firstMethod + methodCount - 1;
  const totalCol = lastMethod + 1;
  const header = [...baseHeader.slice(0, 2 + methodCount), COL_DAY_TOTAL, ...baseHeader.slice(2 + methodCount)];
  const width = header.length;
  const [repCol, custCol, staffCol] = [totalCol + 1, totalCol + 2, totalCol + 3];

  ws.mergeCells(1, 1, 1, width);
  const title = ws.getCell(1, 1);
  title.value = `Caixa · ${monthLabel(ym)}`;
  title.font = { bold: true, size: 16, color: { argb: INK } };
  title.alignment = { vertical: "middle" };
  ws.getRow(1).height = 28;
  ws.mergeCells(2, 1, 2, width);
  const sub = ws.getCell(2, 1);
  sub.value = exported
    ? `Exportado em ${brToday()} · ${filled} ${filled === 1 ? "dia com lançamento" : "dias com lançamento"} · valores em reais`
    : "Modelo para preencher · valores em reais · instruções na aba Sobre";
  sub.font = { italic: true, size: 10, color: { argb: MUTED } };
  ws.getRow(3).height = 6;

  const headRow = 4;
  ws.getRow(headRow).values = header;
  styleHeader(ws.getRow(headRow), width);

  body.forEach((raw, i) => {
    const r = headRow + 1 + i;
    const values = [...raw.slice(0, 2 + methodCount), null, ...raw.slice(2 + methodCount)];
    const row = ws.getRow(r);
    row.values = values.map((v) => (v === "" ? null : v));
    row.getCell(totalCol).value = { formula: `SUM(${colLetter(firstMethod)}${r}:${colLetter(lastMethod)}${r})` };
    const weekday = new Date(`${dates[i]}T12:00:00Z`).getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      cell.border = grid;
      cell.font = { size: 10, color: { argb: INK }, bold: c === totalCol };
      if (weekend) cell.fill = fill(WEEKEND_FILL);
      if ((c >= firstMethod && c <= totalCol) || c === repCol) cell.numFmt = MONEY;
      if (c === custCol) {
        cell.numFmt = INT;
        cell.dataValidation = { type: "whole", operator: "greaterThanOrEqual", formulae: [0], allowBlank: true, showErrorMessage: true, error: "Número de clientes (inteiro)." };
      }
      cell.alignment = { vertical: "middle", horizontal: c <= 2 || c === staffCol ? "left" : "right" };
    }
    row.getCell(2).font = { size: 10, color: { argb: MUTED } };
  });

  const first = headRow + 1;
  const last = headRow + body.length;
  const totals = ws.getRow(last + 1);
  totals.getCell(1).value = ROW_TOTAL;
  for (let c = firstMethod; c <= custCol; c++) totals.getCell(c).value = { formula: `SUM(${colLetter(c)}${first}:${colLetter(c)}${last})` };
  totals.height = 22;
  for (let c = 1; c <= width; c++) {
    const cell = totals.getCell(c);
    cell.font = { bold: true, size: 11, color: { argb: INK } };
    cell.fill = fill(TOTAL_FILL);
    cell.border = { ...grid, top: { style: "double", color: { argb: GOLD } } };
    cell.alignment = { vertical: "middle", horizontal: c <= 2 ? "left" : "right" };
    if (c >= firstMethod && c <= repCol) cell.numFmt = MONEY;
    if (c === custCol) cell.numFmt = INT;
  }

  ws.columns.forEach((col, i) => {
    const c = i + 1;
    const label = String(header[i] ?? "");
    col.width = c === 1 ? 12 : c === 2 ? 13 : c === staffCol ? 34 : c === custCol ? 10 : Math.max(13, Math.min(label.length + 3, 22));
  });
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: headRow, showGridLines: false }];
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, printTitlesRow: `${headRow}:${headRow}` };
  ws.headerFooter = { oddFooter: `&L${DAYS_SHEET} · ${monthLabel(ym)}&RPágina &P de &N` };
}

function aboutSheet(wb: Workbook, rows: (string | number)[][]) {
  const ws = wb.addWorksheet(ABOUT_SHEET, { properties: { tabColor: { argb: "FF8C8273" } } });
  ws.columns = [{ width: 18 }, { width: 92 }];
  rows.forEach((values, i) => {
    const row = ws.addRow(values);
    const [a, b] = [row.getCell(1), row.getCell(2)];
    a.alignment = b.alignment = { vertical: "top", wrapText: true };
    if (i === 0) {
      a.font = { bold: true, size: 16, color: { argb: INK } };
      row.height = 26;
    } else if (values[1] === "" && values[0] !== "") {
      // título de seção
      a.font = { bold: true, size: 11, color: { argb: GOLD } };
      row.height = 22;
      a.border = { bottom: { style: "thin", color: { argb: GOLD } } };
      b.border = { bottom: { style: "thin", color: { argb: GOLD } } };
    } else {
      a.font = { bold: true, size: 10, color: { argb: INK } };
      b.font = { size: 10, color: { argb: INK } };
    }
  });
  ws.views = [{ showGridLines: false }];
}

function extraSheet(wb: Workbook, sheet: ExtraSheet, name: string) {
  const ws: Worksheet = wb.addWorksheet(name);
  const width = Math.max(...sheet.rows.map((r) => r.length), 1);
  const money = new Set(sheet.money ?? []);
  const plain = new Set(sheet.plain ?? []);
  sheet.rows.forEach((values, i) => {
    const row = ws.addRow(values.map((v) => (v === "" ? null : v)));
    if (i === 0) return;
    for (let c = 1; c <= width; c++) {
      const cell: Cell = row.getCell(c);
      cell.border = grid;
      cell.font = { size: 10, color: { argb: INK } };
      if (i % 2 === 0) cell.fill = fill("FFFBF8F1");
      if (money.has(c - 1) && !plain.has(i) && typeof cell.value === "number") cell.numFmt = MONEY;
    }
  });
  styleHeader(ws.getRow(1), width);
  ws.columns.forEach((col) => {
    let w = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      w = Math.max(w, String(cell.value ?? "").length + 3);
    });
    col.width = Math.min(w, 48);
  });
  ws.views = [{ state: "frozen", ySplit: 1, showGridLines: false }];
}

/** Nome de aba válido e único (até 31 caracteres, sem : \ / ? * [ ]). */
function sheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Aba";
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 28)} ${n}`;
  used.add(name.toLowerCase());
  return name;
}

/** Modelo (sem `days`) ou exportação (com `days` e as abas de resumo em `extra`). */
export function buildCashWorkbook(
  XL: typeof ExcelJSType,
  { ym, settings, days, extra = [] }: { ym: string; settings: CashSettings; days: CashDay[]; extra?: ExtraSheet[] },
): Workbook {
  const wb = new XL.Workbook();
  wb.creator = "Carcassonne Admin";
  wb.created = new Date();
  const [main, about] = templateSheets(ym, settings, days);
  const dates = main.rows.slice(1).map((r) => {
    const [d, m, y] = String(r[0]).split("/");
    return `${y}-${m}-${d}`;
  });
  const filled = new Set(days.map((d) => d.date)).size;
  daysSheet(wb, main.rows, ym, dates, days.length > 0, filled);
  aboutSheet(wb, about.rows);
  const used = new Set([DAYS_SHEET.toLowerCase(), ABOUT_SHEET.toLowerCase()]);
  for (const sheet of extra) extraSheet(wb, sheet, sheetName(sheet.name, used));
  return wb;
}

/** Arquivo aberto pelo exceljs → abas com os valores das células (linhas e colunas a partir de 0). */
export function workbookToSheets(wb: Workbook): InSheet[] {
  return wb.worksheets.map((ws) => {
    const rows: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const values: unknown[] = [];
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        values[c - 1] = cell.value;
      });
      rows[r - 1] = values;
    });
    return { name: ws.name, rows: Array.from(rows, (r) => r ?? []) };
  });
}
