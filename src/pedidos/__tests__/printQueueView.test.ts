import { describe, expect, it } from "vitest";
import type { PrintJob } from "../printJobs";
import { countByState, filterJobs, jobState, jobType, needsAttention, periodRange, staleOpenJobs } from "../printQueueView";

const H = 3_600_000;
// Quinta 2026-12-10 22:00 em Brasília (01:00Z do dia 11)
const NOW = Date.parse("2026-12-11T01:00:00Z");

let seq = 0;
const job = (over: Partial<PrintJob> = {}): PrintJob => ({
  id: `j${++seq}`,
  kind: "teste",
  sector: "Bar",
  items: [{ qty: 1, name: "Chopp" }],
  status: "impresso",
  createdAt: NOW - 10 * 60_000,
  createdBy: "u1",
  attempts: 1,
  ...over,
});

describe("fila de impressão: período", () => {
  it("hoje = desde as 6h do dia de trabalho (Brasília)", () => {
    expect(periodRange("hoje", NOW)).toEqual({ startMs: Date.parse("2026-12-10T09:00:00Z"), endMs: null });
  });
  it("de madrugada, hoje ainda é o dia anterior", () => {
    const madrugada = Date.parse("2026-12-11T05:00:00Z"); // 02:00 em Brasília
    expect(periodRange("hoje", madrugada).startMs).toBe(Date.parse("2026-12-10T09:00:00Z"));
  });
  it("ontem = o dia de trabalho anterior inteiro; 7 dias = desde 6 dias antes de hoje", () => {
    expect(periodRange("ontem", NOW)).toEqual({ startMs: Date.parse("2026-12-09T09:00:00Z"), endMs: Date.parse("2026-12-10T09:00:00Z") });
    expect(periodRange("7dias", NOW)).toEqual({ startMs: Date.parse("2026-12-04T09:00:00Z"), endMs: null });
  });
});

describe("fila de impressão: situação e tipo", () => {
  it("aguardando/erro com mais de 6 h viram antigos (o programa não imprime mais)", () => {
    expect(jobState(job({ status: "pendente" }), NOW)).toBe("aguardando");
    expect(jobState(job({ status: "erro", createdAt: NOW - 7 * H }), NOW)).toBe("antigo");
    expect(jobState(job({ status: "impresso", createdAt: NOW - 7 * H }), NOW)).toBe("impresso");
    expect(jobState(job({ status: "cancelado" }), NOW)).toBe("cancelado");
    // Preso em "imprimindo" há mais de 6 h (computador desligado no meio): também antigo
    expect(jobState(job({ status: "imprimindo", createdAt: NOW - 7 * H }), NOW)).toBe("antigo");
    expect(needsAttention([job({ status: "imprimindo", createdAt: NOW - 7 * H })], NOW)).toEqual([]);
  });
  it("conta, pedido lançado e comanda de teste", () => {
    expect(jobType(job({ bill: [{ left: "TOTAL", right: "R$ 10,00" }] }))).toBe("conta");
    expect(jobType(job({ orderId: "o1" }))).toBe("pedido");
    expect(jobType(job({ kind: "comanda" }))).toBe("pedido");
    expect(jobType(job())).toBe("teste");
  });
});

describe("fila de impressão: atenção, contagem e filtros", () => {
  const jobs = [
    job({ status: "pendente", sector: "Cozinha", orderId: "o1", comanda: "1001" }),
    job({ status: "imprimindo" }),
    job({ status: "erro", bill: [{ left: "x" }], comanda: "1002" }),
    job({ status: "erro", createdAt: NOW - 8 * H }),
    job({ status: "impresso", sector: "Cozinha", orderId: "o2", comanda: "1003" }),
    job({ status: "impresso" }),
    job({ status: "cancelado", comanda: "1001" }),
  ];

  it("precisa de atenção: aguardando, imprimindo e erro recentes (mais velho primeiro)", () => {
    const list = needsAttention([...jobs, job({ status: "pendente", createdAt: NOW - 2 * H })], NOW);
    expect(list.map((j) => j.status)).toEqual(["pendente", "pendente", "imprimindo", "erro"]);
    expect(list[0].createdAt).toBe(NOW - 2 * H);
  });

  it("antigos parados: só os que ainda dá para tirar da fila", () => {
    const stuck = [job({ status: "pendente", createdAt: NOW - 9 * H }), job({ status: "imprimindo", createdAt: NOW - 9 * H }), job({ status: "erro", createdAt: NOW - 7 * H })];
    expect(staleOpenJobs(stuck, NOW).map((j) => j.status)).toEqual(["pendente", "erro"]);
  });

  it("conta cada situação", () => {
    expect(countByState(jobs, NOW)).toEqual({ todos: 7, aguardando: 1, imprimindo: 1, erro: 1, antigo: 1, impresso: 2, cancelado: 1 });
  });

  it("filtra por situação, setor, tipo e número da comanda", () => {
    expect(filterJobs(jobs, { state: "erro", sector: "", type: "", search: "" }, NOW)).toHaveLength(1);
    expect(filterJobs(jobs, { state: "", sector: "Cozinha", type: "", search: "" }, NOW)).toHaveLength(2);
    expect(filterJobs(jobs, { state: "", sector: "", type: "conta", search: "" }, NOW)).toHaveLength(1);
    expect(filterJobs(jobs, { state: "", sector: "", type: "", search: " 1001 " }, NOW)).toHaveLength(2);
    expect(filterJobs(jobs, { state: "impresso", sector: "Cozinha", type: "pedido", search: "" }, NOW)).toHaveLength(1);
  });
});

describe("prazo da fila vindo das Regras", () => {
  const old = () => job({ status: "pendente", createdAt: NOW - 8 * H });
  it("sem limite: pedido de 8 h continua aguardando; com 12 h também; com 1 h é antigo", () => {
    expect(jobState(old(), NOW, null)).toBe("aguardando");
    expect(jobState(old(), NOW, 12 * H)).toBe("aguardando");
    expect(jobState(old(), NOW, 1 * H)).toBe("antigo");
    expect(needsAttention([old()], NOW, null)).toHaveLength(1);
    expect(staleOpenJobs([old()], NOW, null)).toHaveLength(0);
    expect(countByState([old()], NOW, null).aguardando).toBe(1);
    expect(filterJobs([old()], { state: "antigo", sector: "", type: "", search: "" }, NOW, 1 * H)).toHaveLength(1);
  });
});
