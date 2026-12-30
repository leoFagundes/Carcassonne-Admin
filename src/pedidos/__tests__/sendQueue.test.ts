import { describe, expect, it } from "vitest";
import { closedWhileQueuedMessage, dequeue, enqueue, isNetworkError, markFailed, MAX_QUEUE, parseQueue, readyToSend, retryQueued, sendErrorMessage, withTimeout, type QueuedOrder } from "../sendQueue";

const line = { key: "a", kind: "item", refId: "x1", optionId: null, code: 101, name: "Chope", qty: 2, unitCents: 1500, addons: [], side: null, notes: "", sector: "Bar", parts: [] };

const q = (over: Partial<QueuedOrder> = {}): QueuedOrder => ({
  id: "ord1",
  uid: "u1",
  number: 1001,
  table: 5,
  lines: [line as QueuedOrder["lines"][number]],
  waiterName: "Ana",
  sectorOrder: ["Bar"],
  totalCents: 3000,
  queuedAt: 1000,
  error: null,
  ...over,
});

describe("isNetworkError", () => {
  it("sem internet no aparelho é sempre falta de conexão", () => {
    expect(isNetworkError(new Error("qualquer"), false)).toBe(true);
  });
  it("códigos de conexão do Firestore contam", () => {
    expect(isNetworkError({ code: "unavailable" }, true)).toBe(true);
    expect(isNetworkError({ code: "deadline-exceeded" }, true)).toBe(true);
    expect(isNetworkError(new Error("Failed to get document because the client is offline."), true)).toBe(true);
  });
  it("demora demais conta como conexão", () => {
    const e = new Error("tempo");
    e.name = "SendTimeout";
    expect(isNetworkError(e, true)).toBe(true);
  });
  it("regra do pub ou permissão não é conexão (não adianta tentar de novo)", () => {
    expect(isNetworkError(new Error("A comanda 1001 é de ontem"), true)).toBe(false);
    expect(isNetworkError({ code: "permission-denied" }, true)).toBe(false);
  });
});

describe("fila", () => {
  it("enqueue não repete o mesmo envio", () => {
    const one = enqueue([], q());
    expect(enqueue(one, q({ table: 9 }))).toEqual([q({ table: 9 })]);
  });
  it("enqueue recusa passar do limite", () => {
    const full = Array.from({ length: MAX_QUEUE }, (_, i) => q({ id: `o${i}` }));
    expect(() => enqueue(full, q({ id: "novo" }))).toThrow(/fila/i);
  });
  it("dequeue tira só o enviado", () => {
    expect(dequeue([q(), q({ id: "ord2" })], "ord1").map((x) => x.id)).toEqual(["ord2"]);
  });
  it("markFailed guarda o motivo e retryQueued limpa", () => {
    const failed = markFailed([q()], "ord1", "A comanda é de ontem");
    expect(failed[0].error).toBe("A comanda é de ontem");
    expect(retryQueued(failed, "ord1")[0].error).toBeNull();
  });
  it("readyToSend: só da mesma conta, sem erro, mais antigo primeiro", () => {
    const list = [q({ id: "b", queuedAt: 3 }), q({ id: "a", queuedAt: 2 }), q({ id: "c", uid: "outro" }), q({ id: "d", error: "x" })];
    expect(readyToSend(list, "u1").map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("parseQueue", () => {
  it("lê o que foi guardado e confere cada peça", () => {
    expect(parseQueue(JSON.parse(JSON.stringify([q()])))).toEqual([q()]);
  });
  it("descarta lixo e envio sem itens", () => {
    expect(parseQueue("x")).toEqual([]);
    expect(parseQueue([{ id: "a" }, q({ lines: [] }), null])).toEqual([]);
  });
  it("guarda o papel da mesa (ids, papéis do último e os pedidos da mesa)", () => {
    const round = {
      printJobIds: ["j1", "j2"],
      orderIds: ["ord0", "ord1"],
      jobs: [{ id: "j1", sector: "Bar", comanda: "1000, 1001", items: [{ qty: 3, name: "Chopp" }] }],
    };
    expect(parseQueue(JSON.parse(JSON.stringify([q({ round })])))[0].round).toEqual(round);
    // Peça estranha no papel: descarta o papel estranho, mantém o pedido
    const bad = parseQueue([q({ round: { printJobIds: ["j1", 3], orderIds: "x", jobs: [{ id: "", sector: "Bar", comanda: "", items: [] }, "lixo"] } as never })])[0];
    expect(bad.round).toEqual({ printJobIds: ["j1"], orderIds: [], jobs: [] });
    expect(parseQueue([q()])[0].round).toBeUndefined();
  });
  it("guarda a comanda que estava aberta (o banco recusa se ela fechar antes de o pedido chegar)", () => {
    expect(parseQueue(JSON.parse(JSON.stringify([q({ expectComandaId: "c42" })])))[0].expectComandaId).toBe("c42");
    expect(parseQueue([q()])[0].expectComandaId).toBeUndefined();
    expect(parseQueue([q({ expectComandaId: 7 as never })])[0].expectComandaId).toBeUndefined();
    // A recusa aparece como está para o garçom
    expect(sendErrorMessage(new Error(closedWhileQueuedMessage(1001)))).toBe(closedWhileQueuedMessage(1001));
  });
  it("mesa vazia continua vazia (comanda já aberta)", () => {
    expect(parseQueue([q({ table: null })])[0].table).toBeNull();
  });
});

describe("withTimeout", () => {
  it("passa o resultado quando chega a tempo", async () => {
    await expect(withTimeout(Promise.resolve(7), 50)).resolves.toBe(7);
  });
  it("demorou: falha como SendTimeout (conta como sem conexão)", async () => {
    const e = (await withTimeout(new Promise(() => {}), 10).catch((x) => x)) as Error;
    expect(e.name).toBe("SendTimeout");
    expect(isNetworkError(e, true)).toBe(true);
  });
  it("o erro do envio passa igual", async () => {
    await expect(withTimeout(Promise.reject(new Error("A comanda é de ontem")), 50)).rejects.toThrow("ontem");
  });
});

describe("sendErrorMessage", () => {
  it("mensagens do pub passam como estão; permissão explica o perfil", () => {
    expect(sendErrorMessage(new Error("A comanda 1001 é de ontem"))).toBe("A comanda 1001 é de ontem");
    expect(sendErrorMessage({ code: "permission-denied" })).toMatch(/permissão/i);
    expect(sendErrorMessage(new Error("x"))).toMatch(/não enviado/i);
  });
});

describe("parseQueue: nome do cliente", () => {
  it("guarda o nome que vai junto no envio (comanda nova)", () => {
    expect(parseQueue(JSON.parse(JSON.stringify([q({ customerName: "  João " })])))[0].customerName).toBe("João");
  });
  it("sem nome, não cria o campo", () => {
    expect(parseQueue([q()])[0]).not.toHaveProperty("customerName");
    expect(parseQueue([q({ customerName: "   " })])[0]).not.toHaveProperty("customerName");
  });
});
