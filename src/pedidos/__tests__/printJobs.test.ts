import { describe, expect, it } from "vitest";
import { canCancelJob, JOB_MAX_AGE_MS, plainText, jobsToPrint, retryDelayMs, sanitizePrintJob, shouldPrintNow, STALE_CLAIM_MS, ticketLayout, ticketText, wrap, type PrintJob } from "../printJobs";

const job = (over: Partial<PrintJob> = {}): PrintJob => ({
  id: "abc123xyz",
  kind: "comanda",
  sector: "Bar",
  items: [{ qty: 2, name: "Chopp Pilsen 500ml" }],
  status: "pendente",
  createdAt: Date.UTC(2026, 11, 6, 0, 30),
  createdBy: "u1",
  attempts: 0,
  ...over,
});

describe("pedido de impressão lido do banco", () => {
  it("campos estranhos viram padrão seguro", () => {
    const j = sanitizePrintJob("x", { status: "hackeado", items: [{ qty: -3, name: "" }, "lixo"], sector: "", attempts: "2", createdAt: { toMillis: () => 5 } });
    expect(j.status).toBe("pendente");
    expect(j.items).toEqual([{ qty: 1, name: "Item" }, { qty: 1, name: "Item" }]);
    expect(j.sector).toBe("Sem setor");
    expect(j.attempts).toBe(0);
    expect(j.createdAt).toBe(5);
    expect(j.kind).toBe("teste");
  });
  it("guarda só o que veio preenchido", () => {
    const j = sanitizePrintJob("x", { kind: "comanda", sector: "Cozinha", comanda: " 42 ", items: [{ qty: 1, name: "Batata", notes: " sem sal " }] });
    expect(j.comanda).toBe("42");
    expect(j.items[0]).toEqual({ qty: 1, name: "Batata", notes: "sem sal" });
    expect("table" in j).toBe(false);
  });
});

describe("quando imprimir", () => {
  const now = 1_000_000;
  it("pendente imprime na hora; impresso nunca", () => {
    expect(shouldPrintNow(job(), now)).toBe(true);
    expect(shouldPrintNow(job({ status: "impresso" }), now)).toBe(false);
  });
  it("imprimindo só volta depois de preso por muito tempo", () => {
    expect(shouldPrintNow(job({ status: "imprimindo", claimedAt: now - 1000 }), now)).toBe(false);
    expect(shouldPrintNow(job({ status: "imprimindo", claimedAt: now - STALE_CLAIM_MS - 1 }), now)).toBe(true);
  });
  it("erro espera cada vez mais entre as tentativas (até 5 min)", () => {
    expect(retryDelayMs(1)).toBe(15_000);
    expect(retryDelayMs(2)).toBe(30_000);
    expect(retryDelayMs(10)).toBe(300_000);
    const failed = job({ status: "erro", attempts: 2 });
    expect(shouldPrintNow(failed, now)).toBe(true); // este programa ainda não tentou
    expect(shouldPrintNow(failed, now, now - 10_000)).toBe(false);
    expect(shouldPrintNow(failed, now, now - 30_000)).toBe(true);
  });
});

describe("fila do programa", () => {
  const t0 = Date.UTC(2026, 11, 6, 22, 0);
  it("pedido antigo não sai sozinho (computador ficou desligado)", () => {
    expect(shouldPrintNow(job({ createdAt: t0 }), t0 + JOB_MAX_AGE_MS - 1)).toBe(true);
    expect(shouldPrintNow(job({ createdAt: t0 }), t0 + JOB_MAX_AGE_MS + 1)).toBe(false);
    expect(shouldPrintNow(job({ createdAt: t0, status: "erro", attempts: 1 }), t0 + JOB_MAX_AGE_MS + 1)).toBe(false);
  });
  it("imprime do mais antigo para o mais novo e pula o que não é a hora", () => {
    const list = [
      job({ id: "c", createdAt: t0 + 3000 }),
      job({ id: "a", createdAt: t0 + 1000 }),
      job({ id: "x", createdAt: t0 + 500, status: "impresso" }),
      job({ id: "e", createdAt: t0 + 200, status: "erro", attempts: 1 }),
      job({ id: "b", createdAt: t0 + 2000 }),
    ];
    expect(jobsToPrint(list, t0 + 5000).map((j) => j.id)).toEqual(["e", "a", "b", "c"]);
    expect(jobsToPrint(list, t0 + 5000, { e: t0 + 4000 }).map((j) => j.id)).toEqual(["a", "b", "c"]);
  });
});

describe("cancelar e reenviar", () => {
  const t0 = Date.UTC(2026, 11, 6, 22, 0);
  it("cancelado nunca sai sozinho", () => {
    expect(shouldPrintNow(job({ createdAt: t0, status: "cancelado" }), t0 + 1000)).toBe(false);
    expect(jobsToPrint([job({ id: "c", createdAt: t0, status: "cancelado" })], t0 + 1000)).toEqual([]);
  });
  it("só cancela o que ainda não saiu nem está saindo", () => {
    expect(canCancelJob(job({ status: "pendente" }))).toBe(true);
    expect(canCancelJob(job({ status: "erro" }))).toBe(true);
    expect(canCancelJob(job({ status: "imprimindo" }))).toBe(false);
    expect(canCancelJob(job({ status: "impresso" }))).toBe(false);
  });
  it("reenvio sai marcado e o status cancelado é lido do banco", () => {
    expect(ticketText(ticketLayout(job({ resentFrom: "orig1" }), 32), 32)).toContain("*** REENVIO ***");
    expect(sanitizePrintJob("x", { status: "cancelado", canceledByName: "Leo" })).toMatchObject({ status: "cancelado", canceledByName: "Leo" });
  });
});

describe("sem acentos", () => {
  it("troca as letras acentuadas pelas simples", () => {
    expect(plainText("Garçom João: pão, ação, café ª º")).toBe("Garcom Joao: pao, acao, cafe o o");
    expect(plainText("Chopp 🍺")).toBe("Chopp ??");
  });
  it("a comanda sai inteira sem acento", () => {
    const text = ticketText(ticketLayout(job({ waiter: "João", items: [{ qty: 1, name: "Pão de queijo", notes: "não esquentar" }] }), 32), 32);
    expect(text).toContain("Garcom: Joao");
    expect(text).toContain("Pao de queijo");
    expect(/[^\x20-\x7e\n]/.test(text)).toBe(false);
  });
});

describe("desenho da comanda", () => {
  it("quebra palavras sem passar da largura", () => {
    expect(wrap("Batata frita com cheddar e bacon crocante", 16)).toEqual(["Batata frita com", "cheddar e bacon", "crocante"]);
    expect(wrap("Supercalifragilistico", 8)).toEqual(["Supercal", "ifragili", "stico"]);
  });
  it("nenhuma linha passa da largura do papel", () => {
    const j = job({
      comanda: "42",
      table: "7",
      waiter: "Ana Paula",
      items: [{ qty: 12, name: "Porção de batata frita com cheddar e bacon e mais um monte de coisa", notes: "sem bacon, cheddar à parte, bem passada" }],
      notes: "Cliente alérgico a amendoim, avisar a cozinha antes de preparar",
    });
    for (const cols of [32, 48]) {
      for (const line of ticketLayout(j, cols)) {
        if (line.kind !== "text") continue;
        expect(line.text.length, line.text).toBeLessThanOrEqual(line.big ? cols / 2 : cols);
      }
    }
  });
  it("traz setor, comanda, mesa, itens, observações e o código do pedido", () => {
    const text = ticketText(ticketLayout(job({ comanda: "42", table: "7", items: [{ qty: 2, name: "Chopp", notes: "sem gelo" }] }), 32), 32);
    expect(text).toContain("B A R");
    expect(text).toContain("C O M A N D A   4 2");
    expect(text).toContain("Mesa 7");
    expect(text).toContain("2x Chopp");
    expect(text).toContain("> sem gelo");
    expect(text).toContain("#abc123");
  });
  it("comanda de teste vem marcada", () => {
    expect(ticketText(ticketLayout(job({ kind: "teste" }), 32), 32)).toContain("*** TESTE ***");
  });
});

describe("computadores e setores", () => {
  it("escolhe a impressora do setor; sem dono, a que atende todos", async () => {
    const { printerForSector } = await import("../printJobs");
    const printers = [
      { name: "Epson bar", sectors: ["Bar"] },
      { name: "Epson cozinha", sectors: ["cozinha "] },
      { name: "Geral", sectors: ["*"] },
    ];
    expect(printerForSector(printers, "bar")?.name).toBe("Epson bar");
    expect(printerForSector(printers, "Cozinha")?.name).toBe("Epson cozinha");
    expect(printerForSector(printers, "Caixa")?.name).toBe("Geral");
    expect(printerForSector(printers.slice(0, 2), "Caixa")).toBeNull();
  });
  it("ligado = sinal nos últimos 95 segundos (o programa avisa a cada 30 s; o antigo, a cada 60 s)", async () => {
    const { isAgentOnline, sanitizePrintAgent } = await import("../printJobs");
    const agent = sanitizePrintAgent("a", { lastSeen: 1000, printers: [{ name: "X", sectors: ["Bar", 3] }] });
    expect(agent.printers[0].sectors).toEqual(["Bar"]);
    expect(isAgentOnline(agent, 1000 + 90_000)).toBe(true);
    expect(isAgentOnline(agent, 1000 + 100_000)).toBe(false);
  });
  it("programa fechado avisa: desligado na hora", async () => {
    const { isAgentOnline, sanitizePrintAgent } = await import("../printJobs");
    const agent = sanitizePrintAgent("a", { lastSeen: 1000, offline: true });
    expect(agent.offline).toBe(true);
    expect(isAgentOnline(agent, 1000)).toBe(false);
    expect(sanitizePrintAgent("b", { lastSeen: 1000 }).offline).toBe(false);
  });
});

describe("papel da mesa (um por setor para a mesa inteira, v0.5.3)", () => {
  it("MESA em letra grande e as comandas embaixo, sem cortar", () => {
    const text = ticketText(ticketLayout(job({ round: true, table: "42", comanda: "1001, 1002, 1003, 1004", waiter: "Ana" }), 32), 32);
    expect(text).toContain("M E S A   4 2");
    expect(text).toContain("Comandas 1001, 1002, 1003, 1004");
    expect(text).not.toContain("C O M A N D A");
    expect(text).not.toContain("Mesa 42");
  });
  it("mesas juntas: MESA 1+2", () => {
    const text = ticketText(ticketLayout(job({ round: true, table: "1+2", comanda: "1001, 1002" }), 32), 32);
    expect(text).toContain("M E S A   1 + 2");
  });
  it("lê o campo do banco", () => {
    expect(sanitizePrintJob("j", { round: true }).round).toBe(true);
    expect(sanitizePrintJob("j", { round: "x" }).round).toBeUndefined();
  });
});

describe("quanto tempo o pedido espera na fila (Regras)", () => {
  const t0 = Date.UTC(2026, 11, 6, 22, 0);
  const H = 3_600_000;

  it("lê a regra: opções da lista, sem limite (null) e padrão 6 h", async () => {
    const { printQueueHoursOf, PRINT_QUEUE_HOURS } = await import("../printJobs");
    expect(PRINT_QUEUE_HOURS).toEqual([1, 3, 6, 12, 24, null]);
    expect(printQueueHoursOf({ printQueueHours: 12 })).toBe(12);
    expect(printQueueHoursOf({ printQueueHours: null })).toBeNull();
    expect(printQueueHoursOf({ printQueueHours: 5 })).toBe(6);
    expect(printQueueHoursOf({})).toBe(6);
    expect(printQueueHoursOf(undefined)).toBe(6);
  });

  it("prazo em ms (null = sem limite)", async () => {
    const { queueMaxAgeMs } = await import("../printJobs");
    expect(queueMaxAgeMs(1)).toBe(H);
    expect(queueMaxAgeMs(null)).toBeNull();
  });

  it("o prazo da regra decide se o pedido ainda sai", async () => {
    const { isJobExpired } = await import("../printJobs");
    expect(isJobExpired(job({ createdAt: t0 }), t0 + 2 * H, H)).toBe(true);
    expect(isJobExpired(job({ createdAt: t0 }), t0 + 2 * H, 3 * H)).toBe(false);
    expect(isJobExpired(job({ createdAt: t0 }), t0 + 500 * H, null)).toBe(false);
    expect(shouldPrintNow(job({ createdAt: t0 }), t0 + 500 * H, undefined, null)).toBe(true);
    expect(jobsToPrint([job({ id: "x", createdAt: t0 })], t0 + 2 * H, {}, H)).toEqual([]);
    expect(jobsToPrint([job({ id: "x", createdAt: t0 })], t0 + 2 * H, {}, null).map((j) => j.id)).toEqual(["x"]);
  });
});
