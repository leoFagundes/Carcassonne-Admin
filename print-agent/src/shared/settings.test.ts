import { describe, expect, it } from "vitest";
import { DEFAULT_TICKET_STYLE } from "../../../src/pedidos/printJobs";
import { areaFor, isIp, printerProblem, sanitizePrinter, sanitizeSettings, type PrinterConfig } from "./settings";

const printer = (over: Partial<PrinterConfig> = {}): PrinterConfig => ({
  id: "p1",
  name: "Bar",
  kind: "windows",
  windowsName: "EPSON TM-T20",
  ip: "",
  port: 9100,
  width: 80,
  sectors: ["Bar"],
  cut: true,
  style: DEFAULT_TICKET_STYLE,
  ...over,
});

describe("configuração do programa", () => {
  it("arquivo vazio ou estragado vira configuração nova", () => {
    const s = sanitizeSettings("lixo", () => "novo-id-123");
    expect(s).toEqual({ agentId: "novo-id-123", paused: false, printers: [], autoStartSet: false });
  });

  it("mantém a identidade do computador e descarta impressora sem id ou repetida", () => {
    const s = sanitizeSettings({ agentId: "abcdefgh-1234", printers: [printer(), printer({ name: "Cópia" }), { name: "sem id" }] }, () => "x");
    expect(s.agentId).toBe("abcdefgh-1234");
    expect(s.printers.map((p) => p.name)).toEqual(["Bar"]);
  });

  it("valores estranhos viram padrão seguro", () => {
    const p = sanitizePrinter({ id: "p", width: 99, port: 70000, sectors: ["Bar", "bar", " ", 3, "Cozinha"], cut: "sim" });
    expect(p).toMatchObject({ width: 58, port: 9100, sectors: ["Bar", "Cozinha"], cut: true, kind: "windows", name: "Impressora" });
  });

  it("diz o que falta antes de salvar", () => {
    expect(printerProblem(printer())).toBeNull();
    expect(printerProblem(printer({ name: " " }))).toMatch(/nome/);
    expect(printerProblem(printer({ windowsName: "" }))).toMatch(/Windows/);
    expect(printerProblem(printer({ kind: "rede", ip: "192.168.0.300" }))).toMatch(/IP/);
    expect(printerProblem(printer({ kind: "rede", ip: "192.168.0.50" }))).toBeNull();
    expect(printerProblem(printer({ sectors: [] }))).toMatch(/setor/);
  });

  it("impressora de antes (sem ajustes do papel) sai como sempre saiu", () => {
    expect(sanitizePrinter({ id: "p", name: "Bar" })?.style).toEqual(DEFAULT_TICKET_STYLE);
    expect(sanitizePrinter({ id: "p", style: { bigItems: true, itemGap: 1, feed: 9 } })?.style).toEqual({ ...DEFAULT_TICKET_STYLE, itemSize: "grande", itemGap: 1, feed: 9 });
  });

  it("IP", () => {
    expect(isIp("10.0.0.1")).toBe(true);
    expect(isIp("256.0.0.1")).toBe(false);
    expect(isIp("10.0.0")).toBe(false);
  });
});

describe("área de impressão da impressora", () => {
  it("80 mm com a margem padrão: 3 letras de cada lado", () => {
    expect(areaFor(printer())).toEqual({ left: 3, width: 42 });
  });
  it("usa a margem escolhida para a impressora", () => {
    expect(areaFor(printer({ width: 58, style: { ...DEFAULT_TICKET_STYLE, marginLeft: 1, marginRight: 1 } }))).toEqual({ left: 1, width: 30 });
  });
});
