import { describe, expect, it } from "vitest";
import type { PrintJob } from "../../../src/pedidos/printJobs";
import { isNewerVersion, nextNetHealth, parseSpoolerSnapshot, printersDownWithJobs, windowsHealth } from "./status";

// Saída real do PowerShell num computador com uma POS-58 travada (fila parada) e outra normal
const REAL =
  '{"j":[{"Printer":"POS-58","Age":159326,"JobStatus":"Erro | Imprimindo"}],"p":[{"Name":"POS-58","WorkOffline":false,"PrinterStatus":1,"ExtendedPrinterStatus":9,"DetectedErrorState":1,"PrinterState":2},{"Name":"Microsoft Print to PDF","WorkOffline":false,"PrinterStatus":3,"ExtendedPrinterStatus":2,"DetectedErrorState":0,"PrinterState":0},{"Name":"Impressora Termica","WorkOffline":false,"PrinterStatus":3,"ExtendedPrinterStatus":2,"DetectedErrorState":0,"PrinterState":0}]}';

const idle = { Name: "Bar", WorkOffline: false, PrinterStatus: 3, ExtendedPrinterStatus: 2, DetectedErrorState: 0, PrinterState: 0 };
const snap = (p: Record<string, unknown>, jobs: { Printer: string; Age: number }[] = []) => parseSpoolerSnapshot(JSON.stringify({ p: [{ ...idle, ...p }], j: jobs }))!;

describe("status das impressoras do Windows", () => {
  it("lê a saída do PowerShell (e recusa lixo)", () => {
    const s = parseSpoolerSnapshot(REAL)!;
    expect(s.printers.map((p) => p.name)).toEqual(["POS-58", "Microsoft Print to PDF", "Impressora Termica"]);
    expect(s.jobs).toEqual([{ printer: "POS-58", ageSec: 159326 }]);
    expect(parseSpoolerSnapshot("lixo")).toBeNull();
    expect(parseSpoolerSnapshot("")).toBeNull();
  });

  it("aceita um objeto solto no lugar da lista (uma impressora só)", () => {
    const s = parseSpoolerSnapshot(JSON.stringify({ p: idle, j: null }))!;
    expect(s.printers).toHaveLength(1);
    expect(s.jobs).toEqual([]);
  });

  it("impressora normal está ok; a travada com papel parado na fila não", () => {
    const s = parseSpoolerSnapshot(REAL)!;
    expect(windowsHealth("Impressora Termica", s)).toEqual({ ok: true });
    expect(windowsHealth("pos-58", s)).toEqual({ ok: false, error: "Travada: 1 impressão parada na fila do Windows." });
  });

  it("não encontrada no Windows", () => {
    expect(windowsHealth("Cozinha", parseSpoolerSnapshot(REAL)!)).toEqual({ ok: false, error: "Não encontrada no Windows." });
  });

  it("desligada ou desconectada, por qualquer um dos sinais", () => {
    const off = { ok: false, error: "Desligada ou desconectada." };
    expect(windowsHealth("Bar", snap({ WorkOffline: true }))).toEqual(off);
    expect(windowsHealth("Bar", snap({ PrinterStatus: 7 }))).toEqual(off);
    expect(windowsHealth("Bar", snap({ ExtendedPrinterStatus: 7 }))).toEqual(off);
    expect(windowsHealth("Bar", snap({ DetectedErrorState: 9 }))).toEqual(off);
    expect(windowsHealth("Bar", snap({ PrinterState: 0x80 }))).toEqual(off);
  });

  it("sem papel, tampa aberta, papel enroscado e pausada", () => {
    expect(windowsHealth("Bar", snap({ DetectedErrorState: 4 })).error).toBe("Sem papel.");
    expect(windowsHealth("Bar", snap({ PrinterState: 0x10 })).error).toBe("Sem papel.");
    expect(windowsHealth("Bar", snap({ DetectedErrorState: 7 })).error).toBe("Tampa aberta.");
    expect(windowsHealth("Bar", snap({ PrinterState: 0x400000 })).error).toBe("Tampa aberta.");
    expect(windowsHealth("Bar", snap({ DetectedErrorState: 8 })).error).toBe("Papel enroscado.");
    expect(windowsHealth("Bar", snap({ ExtendedPrinterStatus: 8 })).error).toBe("Pausada no Windows.");
  });

  it("papel recém-enviado na fila do Windows ainda não é problema", () => {
    expect(windowsHealth("Bar", snap({}, [{ Printer: "Bar", Age: 10 }]))).toEqual({ ok: true });
    expect(windowsHealth("Bar", snap({}, [{ Printer: "Bar", Age: 40 }, { Printer: "Bar", Age: 90 }])).error).toBe("Travada: 2 impressões paradas na fila do Windows.");
  });

  it("erro genérico do Windows", () => {
    expect(windowsHealth("Bar", snap({ ExtendedPrinterStatus: 9 })).error).toBe("Com erro no Windows.");
  });
});

describe("status da impressora de rede", () => {
  it("só cai depois de 2 falhas seguidas e volta na primeira resposta", () => {
    let s = nextNetHealth(0, false);
    expect(s).toEqual({ fails: 1, down: false });
    s = nextNetHealth(s.fails, false);
    expect(s).toEqual({ fails: 2, down: true });
    expect(nextNetHealth(s.fails, true)).toEqual({ fails: 0, down: false });
  });
});

const job = (over: Partial<PrintJob>): PrintJob => ({
  id: "j",
  kind: "comanda",
  sector: "Cozinha",
  comanda: "1001",
  table: "4",
  waiter: "Ana",
  items: [],
  notes: "",
  status: "pendente",
  createdAt: 1_000_000,
  createdBy: "",
  attempts: 0,
  ...over,
});

describe("impressora fora com pedido esperando", () => {
  const printers = [
    { id: "a", name: "Bar", sectors: ["Bar"] },
    { id: "b", name: "Cozinha", sectors: ["Cozinha"] },
  ];
  const now = 1_000_000 + 60_000;
  const health = { a: { ok: true }, b: { ok: false, error: "Desligada ou desconectada." } };

  it("conta os pedidos que esperam cada impressora fora", () => {
    const jobs = [job({ id: "1" }), job({ id: "2", status: "erro" }), job({ id: "3", status: "impresso" }), job({ id: "4", sector: "Bar" })];
    expect(printersDownWithJobs(printers, health, jobs, now)).toEqual([{ id: "b", name: "Cozinha", count: 2, error: "Desligada ou desconectada." }]);
  });

  it("pedido antigo (já vencido) ou cancelado não conta", () => {
    const jobs = [job({ id: "1", status: "cancelado" }), job({ id: "2", createdAt: now - 7 * 3_600_000 })];
    expect(printersDownWithJobs(printers, health, jobs, now)).toEqual([]);
  });

  it("segue a regra da fila do site: sem limite conta o antigo; 1 h já não conta", () => {
    const old = [job({ id: "2", createdAt: now - 7 * 3_600_000 })];
    expect(printersDownWithJobs(printers, health, old, now, null)).toHaveLength(1);
    expect(printersDownWithJobs(printers, health, [job({ id: "3", createdAt: now - 2 * 3_600_000 })], now, 3_600_000)).toEqual([]);
  });

  it("impressora ok não entra mesmo com fila", () => {
    expect(printersDownWithJobs(printers, { a: { ok: true }, b: { ok: true } }, [job({})], now)).toEqual([]);
  });
});

describe("versão nova", () => {
  it("compara número a número", () => {
    expect(isNewerVersion("0.4.0", "0.3.0")).toBe(true);
    expect(isNewerVersion("0.10.0", "0.9.5")).toBe(true);
    expect(isNewerVersion("1.0.0", "0.99.99")).toBe(true);
    expect(isNewerVersion("0.4.0", "0.4.0")).toBe(false);
    expect(isNewerVersion("0.3.9", "0.4.0")).toBe(false);
    expect(isNewerVersion("", "0.4.0")).toBe(false);
    expect(isNewerVersion("lixo", "0.4.0")).toBe(false);
  });
});
