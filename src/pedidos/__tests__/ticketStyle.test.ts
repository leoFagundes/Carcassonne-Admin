import { describe, expect, it } from "vitest";
import { DEFAULT_TICKET_STYLE, MAX_MARGIN, noteParts, paperArea, sanitizeTicketStyle, ticketLayout, ticketText, type PrintJob, type TicketStyle } from "../printJobs";

const NOW = Date.UTC(2026, 11, 9, 1, 31);
const job = (over: Partial<PrintJob> = {}): PrintJob => ({
  id: "abc123xyz",
  kind: "comanda",
  sector: "Cozinha",
  comanda: "1001",
  table: "5",
  waiter: "Ana",
  items: [
    { qty: 1, name: "Hamburguer artesanal", notes: "Batata frita · Bacon extra · sem cebola" },
    { qty: 1, name: "Suco de Laranja", notes: "Combo Carcapromo" },
  ],
  status: "pendente",
  createdAt: NOW,
  createdBy: "u1",
  attempts: 0,
  ...over,
});
const text = (style: Partial<TicketStyle> = {}, over: Partial<PrintJob> = {}, cols = 32) =>
  ticketText(ticketLayout(job(over), cols, NOW, { ...DEFAULT_TICKET_STYLE, ...style }), cols);

describe("ajustes do papel: leitura", () => {
  it("valores estranhos viram o padrão", () => {
    expect(sanitizeTicketStyle(undefined)).toEqual(DEFAULT_TICKET_STYLE);
    expect(sanitizeTicketStyle({ itemGap: 9, feed: -1, bigItems: "sim", showCode: false })).toEqual({ ...DEFAULT_TICKET_STYLE, itemGap: 2, feed: 0, showCode: false });
    expect(sanitizeTicketStyle({ itemGap: 1.6, feed: 4 })).toMatchObject({ itemGap: 2, feed: 4 });
  });
  it("o padrão é o papel de hoje", () => {
    expect(ticketLayout(job(), 32, NOW)).toEqual(ticketLayout(job(), 32, NOW, DEFAULT_TICKET_STYLE));
    expect(DEFAULT_TICKET_STYLE).toEqual({ bigItems: false, itemGap: 0, feed: 3, bigSector: true, showTable: true, showWaiter: true, showTime: true, showCode: true, marginLeft: 3, marginRight: 3 });
  });
});

describe("observações do item", () => {
  it("separa as partes juntas por ·", () => {
    expect(noteParts("Batata frita · Bacon extra ·  · sem cebola")).toEqual(["Batata frita", "Bacon extra", "sem cebola"]);
    expect(noteParts("")).toEqual([]);
  });
  it("cada observação numa linha começando com >", () => {
    const t = text();
    expect(t).toContain("1x Hamburguer artesanal\n  > Batata frita\n  > Bacon extra\n  > sem cebola\n");
    expect(t).toContain("1x Suco de Laranja\n  > Combo Carcapromo\n");
  });
  it("observação comprida continua alinhada depois do >", () => {
    const t = text({}, { items: [{ qty: 1, name: "X", notes: "ponto da carne mal passado sem sal nenhum" }] });
    expect(t).toContain("  > ponto da carne mal passado\n    sem sal nenhum\n");
  });
});

describe("ajustes do papel", () => {
  it("letra grande nos itens (as observações ficam normais)", () => {
    const lines = ticketLayout(job(), 32, NOW, { ...DEFAULT_TICKET_STYLE, bigItems: true });
    const item = lines.find((l) => l.kind === "text" && l.text.startsWith("1x Hamburguer"));
    expect(item).toMatchObject({ big: true, bold: true });
    expect(lines.find((l) => l.kind === "text" && l.text.includes("> Batata"))).not.toHaveProperty("big", true);
    for (const l of lines) if (l.kind === "text") expect(l.text.length, l.text).toBeLessThanOrEqual(l.big ? 16 : 32);
  });
  it("letra grande também na OBS", () => {
    const lines = ticketLayout(job({ items: [{ qty: 1, name: "OBS: mesa com criança", obs: true }] }), 32, NOW, { ...DEFAULT_TICKET_STYLE, bigItems: true });
    expect(lines.find((l) => l.kind === "text" && l.text.startsWith("OBS"))).toMatchObject({ big: true });
  });
  it("espaço entre os itens (não depois do último)", () => {
    const lines = ticketLayout(job(), 32, NOW, { ...DEFAULT_TICKET_STYLE, itemGap: 2 });
    const feeds = lines.filter((l) => l.kind === "feed");
    expect(feeds).toEqual([{ kind: "feed", lines: 2 }, { kind: "feed", lines: 3 }]);
    expect(text({ itemGap: 1 })).toContain("  > sem cebola\n\n1x Suco");
  });
  it("linhas em branco antes do corte", () => {
    expect(ticketLayout(job(), 32, NOW, { ...DEFAULT_TICKET_STYLE, feed: 5 }).at(-1)).toEqual({ kind: "feed", lines: 5 });
    expect(ticketLayout(job(), 32, NOW, { ...DEFAULT_TICKET_STYLE, feed: 0 }).at(-1)?.kind).not.toBe("feed");
  });
  it("setor em letra normal", () => {
    const lines = ticketLayout(job(), 32, NOW, { ...DEFAULT_TICKET_STYLE, bigSector: false });
    expect(lines[0]).toMatchObject({ text: "COZINHA", align: "center", bold: true, big: false });
  });
  it("esconde mesa, garçom, horário e código", () => {
    const t = text({ showTable: false, showWaiter: false, showTime: false, showCode: false });
    expect(t).not.toContain("Mesa 5");
    expect(t).not.toContain("Garcom");
    expect(t).not.toContain("08/12");
    expect(t).not.toContain("#abc123");
    expect(t).toContain("C O M A N D A   1 0 0 1");
    expect(text({ showTable: false })).toContain("Garcom: Ana");
    expect(text({ showWaiter: false })).toContain("Mesa 5");
  });
  it("sem o código, a nova tentativa continua avisada", () => {
    expect(text({ showCode: false }, { attempts: 2 })).toContain("(tentativa 2)");
  });
  it("na conta valem só o fim do papel e o código", () => {
    const bill = job({ bill: [{ left: "1x Chopp", right: "18,00" }, { left: "1x Agua", right: "6,00" }] });
    const lines = ticketLayout(bill, 32, NOW, { ...DEFAULT_TICKET_STYLE, itemGap: 2, bigItems: true, feed: 6, showCode: false });
    expect(lines.filter((l) => l.kind === "feed")).toEqual([{ kind: "feed", lines: 6 }]);
    expect(lines.some((l) => l.kind === "text" && l.big && l.text !== "CONTA")).toBe(false);
    expect(ticketText(lines, 32)).not.toContain("#abc123");
  });
});

describe("margens do papel (v0.6.2)", () => {
  it("padrão: 3 letras de cada lado (80 mm fica com 42 por linha)", () => {
    expect(paperArea(48, DEFAULT_TICKET_STYLE)).toEqual({ left: 3, width: 42 });
    expect(paperArea(48)).toEqual({ left: 3, width: 42 });
  });

  it("ajuste salvo antes da margem existir ganha a margem padrão; valores fora do limite são cortados", () => {
    expect(sanitizeTicketStyle({ feed: 2 })).toMatchObject({ marginLeft: 3, marginRight: 3 });
    expect(sanitizeTicketStyle({ marginLeft: 99, marginRight: -4 })).toMatchObject({ marginLeft: MAX_MARGIN, marginRight: 0 });
    expect(sanitizeTicketStyle({ marginLeft: 0, marginRight: 1 })).toMatchObject({ marginLeft: 0, marginRight: 1 });
  });

  it("margem esquerda e direita diferentes", () => {
    expect(paperArea(48, { ...DEFAULT_TICKET_STYLE, marginLeft: 5, marginRight: 1 })).toEqual({ left: 5, width: 42 });
    expect(paperArea(48, { ...DEFAULT_TICKET_STYLE, marginLeft: 0, marginRight: 0 })).toEqual({ left: 0, width: 48 });
  });

  it("papel estreito nunca fica com menos de 24 letras por linha", () => {
    expect(paperArea(32, { ...DEFAULT_TICKET_STYLE, marginLeft: 8, marginRight: 8 })).toEqual({ left: 8, width: 24 });
    expect(paperArea(32, { ...DEFAULT_TICKET_STYLE, marginLeft: 3, marginRight: 3 })).toEqual({ left: 3, width: 26 });
  });

  it("a prévia em texto mostra a margem esquerda em todas as linhas", () => {
    const text = ticketText(ticketLayout(job(), 42, NOW), 42, 3);
    const lines = text.split("\n").filter((l) => l.trim());
    expect(lines.every((l) => l.startsWith("   ") && l.length <= 45)).toBe(true);
    expect(text).toContain("   " + "-".repeat(42));
  });
});

describe("nenhuma linha passa da área de texto (a impressora quebraria sem a margem)", () => {
  const long: Partial<PrintJob> = {
    sector: "Cozinha e Churrasqueira",
    comanda: "1001,1002,1003,1004,1005",
    table: "12",
    round: true,
    waiter: "Maria Aparecida dos Santos",
    attempts: 3,
    notes: "Cliente pediu para caprichar e trazer tudo junto, por favor",
    items: [
      { qty: 1, name: "OBS: mesa com criança e cadeirinha de bebê", obs: true },
      { qty: 12, name: "Pizza 1/2 Calabresa + 1/2 Frango Cremoso com Catupiry (Grande)", notes: "Borda de catupiry · sem cebola · bem passada e cortada em 16 pedaços" },
      { qty: 1, name: "Supercalifragilisticexpialidociousdemaisdaconta" },
    ],
  };
  const bill: Partial<PrintJob> = {
    bill: [
      { left: "2x Pizza 1/2 Calabresa + 1/2 Frango Cremoso (Grande)", right: "R$ 1.254,90" },
      { left: "> Borda de catupiry recheada com cheddar", right: "R$ 12,00", sub: true },
      { rule: true },
      { left: "TOTAL", right: "R$ 1.266,90", bold: true },
    ],
  };
  for (const width of [42, 26, 24]) {
    for (const [name, over] of [["comanda", long], ["comanda com letra grande", long], ["conta", bill]] as const) {
      it(`${name} em ${width} letras`, () => {
        const style = { ...DEFAULT_TICKET_STYLE, bigItems: name === "comanda com letra grande" };
        for (const l of ticketLayout(job(over), width, NOW, style)) {
          if (l.kind !== "text") continue;
          expect(l.text.length, l.text).toBeLessThanOrEqual(l.big ? Math.floor(width / 2) : width);
        }
      });
    }
  }
});
