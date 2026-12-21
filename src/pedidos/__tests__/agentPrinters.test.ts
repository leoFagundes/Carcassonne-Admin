import { describe, expect, it } from "vitest";
import {
  applyPrinterCommand,
  configKey,
  olderVersion,
  printerProblem,
  sanitizeAgentManage,
  sanitizePrinterCommand,
  sanitizeRemotePrinter,
  type RemotePrinter,
} from "../agentPrinters";

const bar: RemotePrinter = { id: "p1", name: "Bar", kind: "windows", windowsName: "EPSON TM-T20", ip: "", port: 9100, width: 80, sectors: ["Bar"], cut: true };
const coz: RemotePrinter = { id: "p2", name: "Cozinha", kind: "rede", windowsName: "", ip: "192.168.0.50", port: 9100, width: 58, sectors: ["Cozinha"], cut: false };
// No programa, a impressora tem também "Como sai o papel" (fica só lá)
type Local = RemotePrinter & { style: string };
const local = (p: RemotePrinter, style = "padrão"): Local => ({ ...p, style });
const build = (r: RemotePrinter, old: Local | undefined): Local => ({ ...r, style: old?.style ?? "novo" });

describe("chave da configuração", () => {
  it("muda quando muda impressora ou pausa; não liga para o estilo do papel", () => {
    const k = configKey([bar, coz], false);
    expect(configKey([bar, coz], false)).toBe(k);
    expect(configKey([local(bar, "x"), local(coz, "y")], false)).toBe(k);
    expect(configKey([bar, coz], true)).not.toBe(k);
    expect(configKey([{ ...bar, name: "Bar 2" }, coz], false)).not.toBe(k);
    expect(configKey([coz, bar], false)).not.toBe(k);
  });
});

describe("impressora vinda do site", () => {
  it("limpa os campos e confere o que falta", () => {
    expect(sanitizeRemotePrinter({ ...bar, extra: 1, width: 90, sectors: ["Bar", "Bar", " "] })).toEqual({ ...bar, width: 58 });
    expect(sanitizeRemotePrinter({ name: "x" })).toBeNull();
    expect(printerProblem({ ...bar, name: " " })).toBe("Dê um nome para a impressora.");
    expect(printerProblem({ ...bar, windowsName: "" })).toBe("Escolha a impressora do Windows.");
    expect(printerProblem({ ...coz, ip: "300.1.1.1" })).toBe("IP inválido. Exemplo: 192.168.0.50");
    expect(printerProblem({ ...bar, sectors: [] })).toBe("Marque pelo menos um setor.");
    expect(printerProblem(bar)).toBeNull();
  });
});

describe("aplicar a mudança do site no programa", () => {
  const current = { printers: [local(bar, "do bar"), local(coz, "da cozinha")], paused: false };
  const cmd = (over: Partial<ReturnType<typeof sanitizePrinterCommand> & object> = {}) => ({
    baseKey: configKey(current.printers, current.paused),
    printers: [{ ...bar, sectors: ["Bar", "Cozinha"] }],
    paused: true,
    by: "Ana",
    sentAt: 1000,
    ...over,
  });

  it("troca a lista, guarda o estilo das que ficaram e aplica a pausa", () => {
    const r = applyPrinterCommand(current, cmd(), build);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.printers).toEqual([{ ...bar, sectors: ["Bar", "Cozinha"], style: "do bar" }]);
    expect(r.paused).toBe(true);
  });

  it("impressora nova ganha o estilo padrão", () => {
    const novo: RemotePrinter = { ...coz, id: "p9", name: "Caixa" };
    const r = applyPrinterCommand(current, cmd({ printers: [bar, coz, novo] }), build);
    expect(r.ok && r.printers.map((p) => p.style)).toEqual(["do bar", "da cozinha", "novo"]);
  });

  it("recusa se o programa mudou depois que o site viu", () => {
    const r = applyPrinterCommand(current, cmd({ baseKey: "outra" }), build);
    expect(r).toEqual({ ok: false, message: "A configuração mudou no computador enquanto isso. Confira e mande de novo." });
  });

  it("pedido que já está aplicado (programa reabriu antes de apagar) vale sem mexer", () => {
    const applied = { printers: [local({ ...bar, sectors: ["Bar", "Cozinha"] }, "do bar")], paused: true };
    const r = applyPrinterCommand(applied, cmd(), build);
    expect(r).toEqual({ ok: true, printers: applied.printers, paused: true });
  });

  it("recusa impressora incompleta, ids repetidos e mais de 10", () => {
    expect(applyPrinterCommand(current, cmd({ printers: [{ ...bar, sectors: [] }] }), build)).toEqual({ ok: false, message: "Bar: Marque pelo menos um setor." });
    expect(applyPrinterCommand(current, cmd({ printers: [bar, { ...coz, id: "p1" }] }), build).ok).toBe(false);
    const many = Array.from({ length: 11 }, (_, i) => ({ ...bar, id: `x${i}` }));
    expect(applyPrinterCommand(current, cmd({ printers: many }), build)).toEqual({ ok: false, message: "No máximo 10 impressoras por computador." });
  });

  it("lista vazia vale (tirou todas)", () => {
    const r = applyPrinterCommand(current, cmd({ printers: [], paused: false }), build);
    expect(r.ok && r.printers).toEqual([]);
  });
});

describe("pedido de mudança e dados do computador (vindos do banco)", () => {
  it("pedido: sem chave ou sem lista não vale", () => {
    expect(sanitizePrinterCommand({ printers: [] })).toBeNull();
    expect(sanitizePrinterCommand({ baseKey: "k", printers: "x" })).toBeNull();
    expect(sanitizePrinterCommand({ baseKey: "k", printers: [bar, { lixo: 1 }], paused: 1, by: "Ana", sentAt: { toMillis: () => 5 } })).toEqual({
      baseKey: "k",
      printers: [bar],
      paused: false,
      by: "Ana",
      sentAt: 5,
    });
  });

  it("computador sem 'manage' (programa antigo) não dá para gerenciar", () => {
    expect(sanitizeAgentManage({})).toBeNull();
    expect(
      sanitizeAgentManage({ manage: { key: "abc", printers: [bar], windowsPrinters: ["EPSON TM-T20", 5, "Microsoft Print to PDF"], lastCommand: { sentAt: 9, ok: false, message: "x" } } }),
    ).toEqual({ key: "abc", printers: [bar], windowsPrinters: ["EPSON TM-T20", "Microsoft Print to PDF"], lastCommand: { sentAt: 9, ok: false, message: "x" } });
  });
});

describe("versão do programa", () => {
  it("compara número a número (0.10 é mais nova que 0.9)", () => {
    expect(olderVersion("0.5.3", "0.6.0")).toBe(true);
    expect(olderVersion("0.6.0", "0.6.0")).toBe(false);
    expect(olderVersion("0.10.0", "0.9.9")).toBe(false);
    expect(olderVersion("1", "0.6.0")).toBe(false);
  });
});
