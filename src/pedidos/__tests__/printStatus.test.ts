import { describe, expect, it } from "vitest";
import type { PrintAgentInfo } from "../printJobs";
import { printStatus, sectorWarning } from "../printStatus";

const NOW = 1_000_000_000;
const agent = (over: Partial<PrintAgentInfo> = {}): PrintAgentInfo => ({
  id: "a1",
  computer: "PC-BAR",
  version: "0.4.0",
  lastSeen: NOW - 30_000,
  offline: false,
  paused: false,
  printers: [
    { name: "Bar", sectors: ["Bar"], ok: true },
    { name: "Cozinha", sectors: ["Cozinha"], ok: true },
  ],
  ...over,
});
const SECTORS = ["Bar", "Cozinha"];

describe("selo da impressão", () => {
  it("tudo certo: verde", () => {
    const s = printStatus([agent()], SECTORS, NOW);
    expect(s.tone).toBe("ok");
    expect(s.label).toBe("Impressão ok");
    expect(s.sectors.map((x) => x.state)).toEqual(["ok", "ok"]);
    expect(s.sectors[1]).toMatchObject({ sector: "Cozinha", printer: "Cozinha", computer: "PC-BAR" });
  });

  it("nenhum computador ligado: vermelho", () => {
    const s = printStatus([agent({ lastSeen: NOW - 10 * 60_000 })], SECTORS, NOW);
    expect(s.tone).toBe("bad");
    expect(s.label).toBe("Programa de impressão desligado");
    expect(s.sectors.every((x) => x.state === "sem")).toBe(true);
    expect(printStatus([], SECTORS, NOW).tone).toBe("bad");
  });

  it("setor sem impressora: laranja com o nome do setor", () => {
    const s = printStatus([agent({ printers: [{ name: "Bar", sectors: ["Bar"], ok: true }] })], SECTORS, NOW);
    expect(s.tone).toBe("warn");
    expect(s.label).toBe("Cozinha sem impressora");
    expect(s.sectors[1].state).toBe("sem");
  });

  it("impressora com problema: laranja, com o motivo no detalhe", () => {
    const s = printStatus([agent({ printers: [{ name: "Bar", sectors: ["Bar"], ok: true }, { name: "Cozinha", sectors: ["Cozinha"], ok: false, error: "Sem papel." }] })], SECTORS, NOW);
    expect(s.tone).toBe("warn");
    expect(s.label).toBe("Cozinha: impressora com problema");
    expect(s.sectors[1]).toMatchObject({ state: "problema", error: "Sem papel." });
  });

  it("rótulo curto para o celular: só nos textos compridos", () => {
    expect(printStatus([], SECTORS, NOW).short).toBe("Impressão desligada");
    const prob = printStatus([agent({ printers: [{ name: "Bar", sectors: ["Bar"], ok: true }, { name: "Cozinha", sectors: ["Cozinha"], ok: false }] })], SECTORS, NOW);
    expect(prob.short).toBe("Cozinha com problema");
    expect(printStatus([agent()], SECTORS, NOW).short).toBeUndefined();
  });

  it("dois setores com problema", () => {
    expect(printStatus([agent({ printers: [] })], SECTORS, NOW).label).toBe("2 setores sem imprimir");
  });

  it("computador pausado: laranja", () => {
    const s = printStatus([agent({ paused: true })], SECTORS, NOW);
    expect(s.tone).toBe("warn");
    expect(s.label).toBe("Impressão pausada");
    expect(s.sectors[0].state).toBe("pausado");
  });

  it("qualquer outro setor (*) atende; outro computador ok cobre o que caiu", () => {
    const geral = agent({ printers: [{ name: "Geral", sectors: ["*"], ok: true }] });
    expect(printStatus([geral], SECTORS, NOW).tone).toBe("ok");
    const caiu = agent({ printers: [{ name: "Cozinha", sectors: ["Cozinha"], ok: false }, { name: "Bar", sectors: ["Bar"], ok: true }] });
    const outro = agent({ id: "a2", computer: "PC-COZINHA", printers: [{ name: "Cozinha 2", sectors: ["Cozinha"], ok: true }] });
    const s = printStatus([caiu, outro], SECTORS, NOW);
    expect(s.tone).toBe("ok");
    expect(s.sectors[1]).toMatchObject({ printer: "Cozinha 2", computer: "PC-COZINHA" });
  });
});

describe("aviso ao lançar", () => {
  it("só fala dos setores do pedido que estão sem imprimir", () => {
    const s = printStatus([agent({ printers: [{ name: "Bar", sectors: ["Bar"], ok: true }] })], SECTORS, NOW);
    expect(sectorWarning(s, ["Bar"])).toBeNull();
    expect(sectorWarning(s, ["Bar", "Cozinha"])).toBe("O setor Cozinha está sem impressora agora: o pedido fica na fila e sai quando ela voltar.");
  });

  it("programa desligado e setor com problema", () => {
    expect(sectorWarning(printStatus([], SECTORS, NOW), ["Bar"])).toBe("O programa de impressão está desligado: o pedido fica na fila e sai quando ele abrir.");
    const p = printStatus([agent({ printers: [{ name: "Bar", sectors: ["Bar"], ok: false, error: "Sem papel." }, { name: "Cozinha", sectors: ["Cozinha"], ok: true }] })], SECTORS, NOW);
    expect(sectorWarning(p, ["Bar"])).toBe("A impressora do setor Bar está com problema (sem papel): o pedido fica na fila e sai quando ela voltar.");
  });

  it("antes de carregar (null), não avisa", () => {
    expect(sectorWarning(null, ["Bar"])).toBeNull();
  });
});
