import { describe, expect, it } from "vitest";
import { filterRecent, logFileName, logsToDelete, pushRecent, recentCode, sanitizeRecent, type RecentPrint } from "./history";

const item = (id: string, at = 1): RecentPrint => ({ id, at, docName: `Comanda ${id}`, printerId: "p1", printerName: "Bar", lines: [{ kind: "text", text: id, align: "left", bold: false, big: false }] });

describe("últimas impressões", () => {
  it("guarda a mais nova primeiro e no máximo 20", () => {
    let list: RecentPrint[] = [];
    for (let i = 1; i <= 25; i++) list = pushRecent(list, item(String(i), i));
    expect(list).toHaveLength(20);
    expect(list[0].id).toBe("25");
    expect(list[19].id).toBe("6");
  });

  it("arquivo estragado vira lista vazia; itens ruins são descartados", () => {
    expect(sanitizeRecent("lixo")).toEqual([]);
    expect(sanitizeRecent([item("a"), { id: 3 }, null])).toEqual([item("a")]);
  });
});

describe("registro em arquivo", () => {
  it("um arquivo por dia, na data de Brasília", () => {
    // 08/12/2026 02:00 em Brasília = 05:00Z (ainda dia 8 no Brasil)
    expect(logFileName(Date.parse("2026-12-08T05:00:00Z"))).toBe("2026-12-08.log");
    // 08/12/2026 22:30 em Brasília = 09/12 01:30Z
    expect(logFileName(Date.parse("2026-12-09T01:30:00Z"))).toBe("2026-12-08.log");
  });

  it("guarda 14 dias de registro e ignora outros arquivos", () => {
    const now = Date.parse("2026-12-20T15:00:00Z");
    const names = ["2026-12-20.log", "2026-12-07.log", "2026-12-06.log", "2026-11-01.log", "config.json", "nota.txt"];
    // Fica: hoje e os 13 dias antes (07/12 a 20/12)
    expect(logsToDelete(names, now).sort()).toEqual(["2026-11-01.log", "2026-12-06.log"]);
  });
});

describe("busca nas últimas impressões", () => {
  const a = { ...item("rfKCtD9x8a"), docName: "Comanda 1001 Bar" };
  const b = { ...item("Zq81pp00aa"), docName: "Comanda 1015 Cozinha" };

  it("o código é o mesmo que sai no fim do papel", () => {
    expect(recentCode(a)).toBe("rfKCtD");
  });

  it("acha pelo código (com ou sem #, sem diferenciar maiúsculas) e pelo número da comanda", () => {
    expect(filterRecent([a, b], "#rfkctd")).toEqual([a]);
    expect(filterRecent([a, b], "zq81")).toEqual([b]);
    expect(filterRecent([a, b], "1015")).toEqual([b]);
    expect(filterRecent([a, b], "cozinha")).toEqual([b]);
    expect(filterRecent([a, b], "  ")).toEqual([a, b]);
    expect(filterRecent([a, b], "9999")).toEqual([]);
  });
});
