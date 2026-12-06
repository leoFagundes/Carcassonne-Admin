import { describe, expect, it } from "vitest";
import { DEFAULT_CASH_SETTINGS } from "../defaults";
import type { CashDay, CashSettings } from "../types";
import {
  DAYS_SHEET,
  cellCents,
  cellDate,
  mainMonth,
  monthFromFileName,
  parseCashWorkbook,
  plainCell,
  sameAsSaved,
  templateSheets,
  type InSheet,
} from "../sheets";

const settings: CashSettings = {
  ...DEFAULT_CASH_SETTINGS,
  staff: [
    { id: "ana", name: "Ana", active: true, weekdays: [3, 4, 5, 6, 0], shares: 1 },
    { id: "davi", name: "Davi", active: true, weekdays: [5, 6, 0], shares: 1 },
  ],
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

describe("células", () => {
  it("valores: número, texto com vírgula, soma, vazio e inválido", () => {
    expect(cellCents(1012.51)).toBe(101251);
    expect(cellCents("1.012,51")).toBe(101251);
    expect(cellCents("100+52,30")).toBe(15230);
    expect(cellCents("")).toBe(0);
    expect(cellCents(null)).toBe(0);
    expect(cellCents("abc")).toBeNull();
    expect(cellCents(-5)).toBeNull();
    expect(cellCents({ formula: "SUM(A1)", result: 22 })).toBe(2200);
  });

  it("datas em vários formatos", () => {
    expect(cellDate("05/11/2026")).toBe("2026-11-05");
    expect(cellDate("2026-11-05")).toBe("2026-11-05");
    expect(cellDate(new Date(Date.UTC(2026, 10, 5)))).toBe("2026-11-05");
    expect(cellDate(46331)).toBe("2026-11-05");
    expect(cellDate("31/02/2026")).toBeNull();
    expect(cellDate("ontem")).toBeNull();
  });

  it("texto rico e fórmula com erro", () => {
    expect(plainCell({ richText: [{ text: "Cré" }, { text: "dito" }] })).toBe("Crédito");
    expect(plainCell({ formula: "1/0", result: { error: "#DIV/0!" }, error: "#DIV/0!" })).toBeNull();
  });
});

describe("modelo do Caixa", () => {
  it("em branco: uma linha por dia, colunas das formas ativas com código", () => {
    const [sheet, about] = templateSheets("2026-11", settings);
    expect(sheet.name).toBe(DAYS_SHEET);
    expect(sheet.rows).toHaveLength(31);
    expect(sheet.rows[0]).toContain("Crédito Visa (3)");
    expect(sheet.rows[0]).not.toContain("Débito Amex (9)"); // desligada
    expect(sheet.rows[1][0]).toBe("01/11/2026");
    expect(about.rows.flat()).toContain("caixa-v1");
  });

  it("exportar e importar de volta dá os mesmos dias", () => {
    const days = [
      day("2026-11-06", { dinheiro: 21266, "credito-visa": 187785, "debito-amex": 500 }, { repique: 46665, customers: 77, staff: [{ id: "ana", name: "Ana", shares: 1 }] }),
      day("2026-11-07", { pix: 9040 }, { repique: 0, customers: 3, staff: [{ id: "davi", name: "Davi", shares: 1 }] }),
    ];
    const out = templateSheets("2026-11", settings, days);
    expect(out[0].rows[0]).toContain("Débito Amex (9)"); // usada no mês, mesmo desligada
    const back = parseCashWorkbook(out, settings);
    expect(back.format).toBe("caixa");
    expect(back.warnings).toEqual([]);
    expect(back.days.map((d) => d.date)).toEqual(["2026-11-06", "2026-11-07"]);
    expect(back.days[0].amounts).toEqual(days[0].amounts);
    expect(back.days[0].staff).toEqual([{ id: "ana", name: "Ana", shares: 1 }]);
    expect(back.days[1].staff[0].name).toBe("Davi");
    expect(back.days.every((d, i) => sameAsSaved(d, days[i]))).toBe(true);
  });

  it("nome fora da equipe do repique (ex.: freelancer) fica de fora, com aviso", () => {
    const sheet: InSheet = {
      name: DAYS_SHEET,
      rows: [
        ["Data", "Pix", "Repique", "Equipe"],
        ["06/11/2026", 100, 10, "Ana, Zé Freela"],
      ],
    };
    const r = parseCashWorkbook([sheet], settings);
    expect(r.days[0].staff.map((p) => p.id)).toEqual(["ana"]);
    expect(r.warnings.join(" ")).toContain("Zé Freela");
  });

  it("colunas fora de ordem, forma pelo nome, coluna desconhecida vira aviso", () => {
    const sheet: InSheet = {
      name: "qualquer",
      rows: [
        ["Clientes", "Pix", "Data", "Vale-refeição", "Repique"],
        [10, "50,00", "06/11/2026", 30, 5],
        [null, null, "07/11/2026", null, null], // vazio: fica de fora
        [1, "abc", "08/11/2026", null, null], // valor inválido
      ],
    };
    const r = parseCashWorkbook([sheet], settings);
    expect(r.days).toHaveLength(1);
    expect(r.days[0]).toMatchObject({ date: "2026-11-06", amounts: { pix: 5000 }, repique: 500, customers: 10, staffGuessed: true });
    // sexta: Ana e Davi trabalham
    expect(r.days[0].staff.map((p) => p.id)).toEqual(["ana", "davi"]);
    expect(r.warnings.join(" ")).toContain("Vale-refeição");
    expect(r.warnings.join(" ")).toContain("abc");
  });
});

describe("planilha antiga", () => {
  const oldDay = (name: string, lines: [unknown, unknown][], repique?: number, clientes?: number): InSheet => {
    const rows: unknown[][] = [[]];
    rows[0][9] = "Forma";
    rows[0][10] = "Valor";
    lines.forEach(([code, value], i) => {
      rows[i + 1] = rows[i + 1] ?? [];
      rows[i + 1][9] = code;
      rows[i + 1][10] = value;
    });
    while (rows.length < 9) rows.push([]);
    rows[6][5] = repique;
    rows[8][5] = clientes;
    return { name, rows };
  };

  it("lê J/K, F7 e F9; soma código repetido; ignora retiradas e dias vazios", () => {
    const sheets = [
      { name: "Mes", rows: [["Data", "Repique"]] },
      oldDay("1", [[1, 100], [1, { formula: "x", result: 50.5 }], [3, 1877.85], ["X", 20]], 466.65, 77),
      oldDay("2", []),
      oldDay("3", [[42, 10]], 0, 0),
      oldDay("31", [[100, 10]]), // novembro não tem dia 31
    ];
    const r = parseCashWorkbook(sheets, settings, "2026-11");
    expect(r.format).toBe("antiga");
    expect(r.days.map((d) => d.date)).toEqual(["2026-11-01"]);
    expect(r.days[0]).toMatchObject({ amounts: { dinheiro: 15050, "credito-visa": 187785 }, repique: 46665, customers: 77, staffGuessed: true });
    expect(r.warnings.join(" ")).toContain("42");
  });

  it("sem o mês escolhido não lê os dias", () => {
    const r = parseCashWorkbook([oldDay("1", [[1, 10]])], settings);
    expect(r).toEqual({ format: "antiga", days: [], warnings: [] });
  });

  it("planilha qualquer não é reconhecida", () => {
    expect(parseCashWorkbook([{ name: "x", rows: [["a", "b"]] }], settings).format).toBeNull();
  });
});

describe("apoio", () => {
  it("mês pelo nome do arquivo", () => {
    expect(monthFromFileName("Fechamento Novembro 2026.xlsx", 2025)).toBe("2026-11");
    expect(monthFromFileName("Fechamento caixa setembro.xlsx", 2026)).toBe("2026-09");
    expect(monthFromFileName("Março.xlsx", 2027)).toBe("2027-03");
    expect(monthFromFileName("caixa.xlsx", 2026)).toBeNull();
  });

  it("mês principal da importação", () => {
    expect(mainMonth([{ date: "2026-10-31" }, { date: "2026-11-01" }, { date: "2026-11-02" }])).toBe("2026-11");
    expect(mainMonth([])).toBeNull();
  });
});
