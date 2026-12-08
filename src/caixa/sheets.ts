import { parseAmountExpr } from "./amounts";
import { staffForDate } from "./calc";
import { monthDates, monthOf, WEEKDAY_LONG } from "./dates";
import type { CashDay, CashMethod, CashMethodSnap, CashSettings, CashStaffSnap } from "./types";

/**
 * Planilhas do Caixa: o modelo (em branco ou preenchido, que também é a
 * exportação) e a leitura para importar — o modelo do Caixa e a planilha
 * antiga de fechamento (uma aba por dia, "Forma / Valor" em J/K).
 *
 * O modelo tem versão (aba "Sobre") e as colunas são lidas pelo nome do
 * cabeçalho, não pela posição: se o modelo mudar, planilhas antigas continuam
 * entrando (o que faltar vira aviso na prévia).
 */

export const SHEET_FORMAT = "caixa-v1";
export const DAYS_SHEET = "Lançamentos";
export const ABOUT_SHEET = "Sobre";

type Row = (string | number)[];
export type OutSheet = { name: string; rows: Row[] };

const COL_DATE = "Data";
const COL_WEEKDAY = "Dia da semana";
const COL_REPIQUE = "Repique";
const COL_CUSTOMERS = "Clientes";
const COL_STAFF = "Equipe";
/** Só apresentação na planilha formatada (fórmulas): não são importados. */
export const COL_DAY_TOTAL = "Total do dia";
export const ROW_TOTAL = "Total";

const reais = (cents: number) => Math.round(cents) / 100;
const brDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
const methodHeader = (m: Pick<CashMethod, "name" | "code">) => (m.code !== undefined ? `${m.name} (${m.code})` : m.name);

/** Formas que viram coluna: as ativas, na ordem, mais as que aparecem nos dias (mesmo desligadas depois). */
function sheetMethods(settings: CashSettings, days: CashDay[]): CashMethodSnap[] {
  const list: CashMethodSnap[] = settings.methods.filter((m) => m.active);
  for (const day of days) {
    for (const id of Object.keys(day.amounts)) {
      if (list.some((m) => m.id === id)) continue;
      const known = settings.methods.find((m) => m.id === id) ?? day.methods.find((m) => m.id === id);
      if (known) list.push(known);
    }
  }
  return list;
}

/**
 * Modelo do mês: uma linha por dia. Sem `days` = em branco (para preencher);
 * com `days` = exportação, que pode ser importada de volta.
 */
export function templateSheets(ym: string, settings: CashSettings, days: CashDay[] = []): OutSheet[] {
  const methods = sheetMethods(settings, days);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const header: Row = [COL_DATE, COL_WEEKDAY, ...methods.map(methodHeader), COL_REPIQUE, COL_CUSTOMERS, COL_STAFF];
  const rows: Row[] = monthDates(ym).map((date) => {
    const day = byDate.get(date);
    const weekday = WEEKDAY_LONG[new Date(`${date}T12:00:00Z`).getUTCDay()];
    if (!day) return [brDate(date), weekday, ...methods.map(() => ""), "", "", ""];
    return [
      brDate(date),
      weekday,
      ...methods.map((m) => (day.amounts[m.id] ? reais(day.amounts[m.id]) : "")),
      day.repique ? reais(day.repique) : "",
      day.customers || "",
      day.staff.map((p) => p.name).join(", "),
    ];
  });
  return [
    { name: DAYS_SHEET, rows: [header, ...rows] },
    {
      name: ABOUT_SHEET,
      rows: [
        ["Modelo do Caixa", ""],
        ["Formato", SHEET_FORMAT],
        ["Mês", ym],
        ["", ""],
        ["Como preencher", ""],
        ["Valores", "Em reais, com vírgula ou ponto (1012,51). Duas vendas na mesma forma: =100+52,30 (também vale 100+52,30 como texto, mas aí os totais da planilha não somam). Vazio = nada."],
        ["Formas", "Cada coluna é uma forma de pagamento; o número entre parênteses é o código da forma."],
        ["Equipe", "Nomes separados por vírgula. Vazio = a equipe do dia da semana (Caixa → Configurações)."],
        ["Dias", "Linha sem valor, sem repique e sem clientes não é importada."],
        ["Totais", "A coluna Total do dia e a linha Total são calculadas pela planilha e não entram na importação."],
        ["Importar", "Caixa → Mês → Planilhas → Importar planilha. Nada é gravado antes da prévia."],
      ],
    },
  ];
}

// ───────────── leitura ─────────────

/** Uma aba lida do arquivo: linhas e colunas a partir de 0, valores como vieram. */
export type InSheet = { name: string; rows: unknown[][] };

export interface ImportedDay {
  date: string;
  amounts: Record<string, number>;
  methods: CashMethodSnap[];
  repique: number;
  customers: number;
  staff: CashStaffSnap[];
  /** Equipe veio da configuração (a planilha não dizia). */
  staffGuessed: boolean;
}

export interface ParsedImport {
  format: "caixa" | "antiga" | null;
  days: ImportedDay[];
  warnings: string[];
}

/** Valor de célula do exceljs (fórmula, texto rico, data...) → valor simples. */
export function plainCell(value: unknown): string | number | Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string" || value instanceof Date) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "object") {
    const v = value as { result?: unknown; richText?: { text: string }[]; text?: unknown; error?: unknown };
    if ("result" in v) return v.error ? null : plainCell(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if (typeof v.text === "string") return v.text;
  }
  return null;
}

const text = (v: unknown) => {
  const c = plainCell(v);
  return c === null ? "" : c instanceof Date ? c.toISOString() : String(c).trim();
};

export const normalizeName = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Célula de dinheiro → centavos (null = inválido). */
export function cellCents(value: unknown): number | null {
  const c = plainCell(value);
  if (c === null || c === "") return 0;
  if (typeof c === "number") return Number.isFinite(c) && c >= 0 ? Math.round(c * 100) : null;
  if (c instanceof Date) return null;
  return parseAmountExpr(c);
}

const pad = (n: number) => String(n).padStart(2, "0");
const validDate = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** Célula de data → "AAAA-MM-DD" (aceita 05/11/2026, 2026-11-05, data do Excel e número de série). */
export function cellDate(value: unknown): string | null {
  const c = plainCell(value);
  if (c === null) return null;
  if (c instanceof Date) return validDate(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate());
  if (typeof c === "number") {
    if (c < 20000 || c > 80000) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(c) * 86_400_000);
    return validDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(c.trim());
  if (m) return validDate(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(c.trim());
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

const snapOf = (m: CashMethodSnap): CashMethodSnap => ({ id: m.id, name: m.name, ...(m.code !== undefined ? { code: m.code } : {}), kind: m.kind, feeBps: m.feeBps });

/**
 * Equipe escrita na planilha → pessoas da equipe do repique, pelo nome. Quem não
 * está cadastrado fica de fora (freelancers não entram no repique) e vira aviso.
 */
function staffFromText(raw: string, settings: CashSettings, onUnknown: (name: string) => void): CashStaffSnap[] {
  const names = raw.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean);
  const seen = new Set<string>();
  const result: CashStaffSnap[] = [];
  for (const name of names) {
    const key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const known = settings.staff.find((p) => normalizeName(p.name) === key);
    if (known) result.push({ id: known.id, name: known.name, shares: known.shares });
    else onUnknown(name.slice(0, 40));
  }
  return result;
}

const hasData = (d: Pick<ImportedDay, "amounts" | "repique" | "customers">) =>
  Object.values(d.amounts).some((v) => v > 0) || d.repique > 0 || d.customers > 0;

function findHeaderRow(sheet: InSheet): number {
  for (let r = 0; r < Math.min(sheet.rows.length, 10); r++) {
    const cells = (sheet.rows[r] ?? []).map((c) => normalizeName(text(c)));
    if (cells.includes("data") && cells.includes("repique")) return r;
  }
  return -1;
}

/** Modelo do Caixa: aba com cabeçalho Data … Repique. */
function parseTemplate(sheet: InSheet, headerRow: number, settings: CashSettings): ParsedImport {
  const warnings: string[] = [];
  const header = (sheet.rows[headerRow] ?? []).map((c) => text(c));
  const col = (name: string) => header.findIndex((h) => normalizeName(h) === normalizeName(name));
  const dateCol = col(COL_DATE);
  const repCol = col(COL_REPIQUE);
  const custCol = col(COL_CUSTOMERS);
  const staffCol = col(COL_STAFF);
  const fixed = new Set([COL_DATE, COL_WEEKDAY, COL_REPIQUE, COL_CUSTOMERS, COL_STAFF, COL_DAY_TOTAL].map(normalizeName));

  // Colunas de forma: pelo código entre parênteses; sem código, pelo nome
  const methodCols: { col: number; method: CashMethod }[] = [];
  header.forEach((h, index) => {
    if (!h || fixed.has(normalizeName(h))) return;
    const code = /\((\d+)\)\s*$/.exec(h)?.[1];
    const name = normalizeName(h.replace(/\(\d+\)\s*$/, ""));
    const method =
      (code ? settings.methods.find((m) => m.code === Number(code)) : undefined) ?? settings.methods.find((m) => normalizeName(m.name) === name);
    if (method) methodCols.push({ col: index, method });
    else warnings.push(`Coluna "${h}" não corresponde a nenhuma forma de pagamento; ficou de fora.`);
  });

  const days = new Map<string, ImportedDay>();
  for (let r = headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    const rawDate = row[dateCol];
    if (plainCell(rawDate) === null || text(rawDate) === "" || normalizeName(text(rawDate)) === normalizeName(ROW_TOTAL)) continue;
    const date = cellDate(rawDate);
    if (!date) {
      warnings.push(`Linha ${r + 1}: data "${text(rawDate)}" não reconhecida.`);
      continue;
    }
    const amounts: Record<string, number> = {};
    let bad = false;
    for (const { col: c, method } of methodCols) {
      const cents = cellCents(row[c]);
      if (cents === null) {
        warnings.push(`${brDate(date)}: valor "${text(row[c])}" em ${method.name} não é um número.`);
        bad = true;
      } else if (cents > 0) amounts[method.id] = (amounts[method.id] ?? 0) + cents;
    }
    const repique = repCol >= 0 ? cellCents(row[repCol]) : 0;
    const customersRaw = custCol >= 0 ? plainCell(row[custCol]) : null;
    const customers = typeof customersRaw === "number" ? Math.max(0, Math.round(customersRaw)) : Number(String(customersRaw ?? "").replace(/\D/g, "")) || 0;
    if (repique === null) {
      warnings.push(`${brDate(date)}: repique "${text(row[repCol])}" não é um número.`);
      bad = true;
    }
    if (bad) continue;
    const staffText = staffCol >= 0 ? text(row[staffCol]) : "";
    const day: ImportedDay = {
      date,
      amounts,
      methods: settings.methods.filter((m) => amounts[m.id]).map(snapOf),
      repique: repique ?? 0,
      customers,
      staff: staffText
        ? staffFromText(staffText, settings, (name) =>
            warnings.push(`${brDate(date)}: "${name}" não está na equipe do repique (Caixa → Configurações); ficou de fora da divisão.`),
          )
        : staffForDate(settings.staff, date),
      staffGuessed: !staffText,
    };
    if (!hasData(day)) continue;
    if (days.has(date)) warnings.push(`${brDate(date)} aparece mais de uma vez; ficou a última linha.`);
    days.set(date, day);
  }
  return { format: "caixa", days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), warnings };
}

/** Planilha antiga: abas "1" a "31", Forma/Valor em J/K a partir da linha 2, Repique em F7, Clientes em F9. */
function parseOld(sheets: InSheet[], ym: string, settings: CashSettings): ParsedImport {
  const warnings: string[] = [];
  const unknownCodes = new Set<string>();
  const valid = new Set(monthDates(ym));
  const days: ImportedDay[] = [];
  for (const sheet of sheets) {
    const n = Number(sheet.name.trim());
    if (!/^\d{1,2}$/.test(sheet.name.trim())) continue;
    const date = `${ym}-${pad(n)}`;
    if (!valid.has(date)) continue;
    const amounts: Record<string, number> = {};
    for (let r = 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] ?? [];
      const code = text(row[9]);
      if (!code) continue;
      if (normalizeName(code) === "x") continue; // retiradas: fora do fechamento
      const cents = cellCents(row[10]);
      if (!cents) continue;
      const method = /^\d+$/.test(code) ? settings.methods.find((m) => m.code === Number(code)) : undefined;
      if (!method) {
        unknownCodes.add(code);
        continue;
      }
      amounts[method.id] = (amounts[method.id] ?? 0) + cents;
    }
    const repique = cellCents(sheet.rows[6]?.[5]) ?? 0;
    const customersRaw = plainCell(sheet.rows[8]?.[5]);
    const customers = typeof customersRaw === "number" ? Math.max(0, Math.round(customersRaw)) : 0;
    const day: ImportedDay = {
      date,
      amounts,
      methods: settings.methods.filter((m) => amounts[m.id]).map(snapOf),
      repique,
      customers,
      staff: staffForDate(settings.staff, date),
      staffGuessed: true,
    };
    if (hasData(day)) days.push(day);
  }
  if (unknownCodes.size)
    warnings.push(`Códigos sem forma cadastrada (valores de fora): ${[...unknownCodes].join(", ")}. Cadastre o código em Caixa → Configurações e importe de novo.`);
  return { format: "antiga", days: days.sort((a, b) => a.date.localeCompare(b.date)), warnings };
}

/** É a planilha antiga? (abas numeradas com "Forma" em J1) */
export function isOldWorkbook(sheets: InSheet[]): boolean {
  return sheets.some((s) => /^\d{1,2}$/.test(s.name.trim()) && normalizeName(text(s.rows[0]?.[9])) === "forma");
}

/**
 * Lê a planilha. Modelo do Caixa: as datas vêm das linhas. Planilha antiga:
 * precisa do mês (`oldMonth`, "AAAA-MM"), que a planilha não diz.
 */
export function parseCashWorkbook(sheets: InSheet[], settings: CashSettings, oldMonth?: string): ParsedImport {
  // A antiga primeiro: a aba "Mes" dela também tem Data e Repique no cabeçalho
  if (isOldWorkbook(sheets)) {
    if (!oldMonth) return { format: "antiga", days: [], warnings: [] };
    return parseOld(sheets, oldMonth, settings);
  }
  // A aba do modelo primeiro (a exportação também tem um resumo por dia com Data e Repique)
  const ordered = [...sheets].sort((a, b) => Number(b.name === DAYS_SHEET) - Number(a.name === DAYS_SHEET));
  for (const sheet of ordered) {
    const headerRow = findHeaderRow(sheet);
    if (headerRow >= 0) return parseTemplate(sheet, headerRow, settings);
  }
  return {
    format: null,
    days: [],
    warnings: ["Planilha não reconhecida. Use o modelo do Caixa (Baixar modelo) ou a planilha antiga de fechamento."],
  };
}

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Mês pelo nome do arquivo ("Fechamento Novembro 2026.xlsx" → "2026-11"); sem ano, usa `fallbackYear`. */
export function monthFromFileName(fileName: string, fallbackYear: number): string | null {
  const name = normalizeName(fileName);
  const index = MONTHS.findIndex((m) => name.includes(m));
  if (index < 0) return null;
  const year = Number(/\b(20\d{2})\b/.exec(name)?.[1] ?? fallbackYear);
  return `${year}-${pad(index + 1)}`;
}

/** Mês da maioria dos dias importados (a importação é de um mês por vez). */
export function mainMonth(days: { date: string }[]): string | null {
  const count = new Map<string, number>();
  for (const d of days) count.set(monthOf(d.date), (count.get(monthOf(d.date)) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** O dia importado é igual ao já fechado? (valores, repique, clientes e equipe) */
export function sameAsSaved(imported: ImportedDay, saved: CashDay): boolean {
  const keys = new Set([...Object.keys(imported.amounts), ...Object.keys(saved.amounts)]);
  for (const k of keys) if ((imported.amounts[k] ?? 0) !== (saved.amounts[k] ?? 0)) return false;
  const names = (list: CashStaffSnap[]) => list.map((p) => normalizeName(p.name)).sort().join(",");
  return imported.repique === saved.repique && imported.customers === saved.customers && (imported.staffGuessed || names(imported.staff) === names(saved.staff));
}
