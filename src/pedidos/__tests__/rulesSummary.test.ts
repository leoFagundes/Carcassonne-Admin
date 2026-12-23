import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES, type ClosingRules } from "../closingRules";
import { rulesSummary } from "../rulesSummary";

const r = (over: Partial<ClosingRules> = {}): ClosingRules => ({ ...DEFAULT_CLOSING_RULES, ...over });

describe("resumo de cada regra (a linha fechada)", () => {
  it("entrada: o dia diferente e o resto", () => {
    expect(rulesSummary(r()).entrada).toBe("qua R$ 20 · outros dias R$ 25");
    expect(rulesSummary(r({ entrada: { enabled: true, label: "Entrada", byWeekday: Array(7).fill(2500) } })).entrada).toBe("R$ 25 todo dia");
    expect(rulesSummary(r({ entrada: { enabled: true, label: "Entrada", byWeekday: [3000, 2500, 2500, 2000, 2500, 2500, 3000] } })).entrada).toBe("dom R$ 30 · qua R$ 20 · sáb R$ 30 · outros dias R$ 25");
    expect(rulesSummary(r({ entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } })).entrada).toBe("desligada");
    expect(rulesSummary(r({ entrada: { enabled: true, label: "Entrada", byWeekday: [2500, 2500, 2500, 2050, 2500, 2500, 2500] } })).entrada).toBe("qua R$ 20,50 · outros dias R$ 25");
  });
  it("serviço", () => {
    expect(rulesSummary(r()).service).toBe("10% · sem a entrada");
    expect(rulesSummary(r({ service: { bps: 1250, onEntrada: true } })).service).toBe("12,5% · com a entrada");
    expect(rulesSummary(r({ service: { bps: 0, onEntrada: false } })).service).toBe("sem taxa");
  });
  it("desconto por consumo", () => {
    expect(rulesSummary(r()).consumo).toBe("desligado");
    const on = { ...DEFAULT_CLOSING_RULES.consumo, enabled: true };
    expect(rulesSummary(r({ consumo: on })).consumo).toBe("R$ 10 na entrada a cada R$ 100");
    expect(rulesSummary(r({ consumo: { ...on, mode: "percentual", amount: 5000 } })).consumo).toBe("50% na entrada a cada R$ 100");
    expect(rulesSummary(r({ consumo: { ...on, byWeekday: true } })).consumo).toBe("por dia da semana");
  });
  it("listas e chaves", () => {
    const s = rulesSummary(r());
    expect(s.combos).toBe("no cadastro de cada combo");
    expect(s.discounts).toBe("nenhum modelo");
    expect(s.payment).toBe("cada forma do Caixa");
    expect(s.bill).toBe("primeira impressora");
    expect(s.quickNotes).toBe("4 para todos os itens");
    expect(s.vibrate).toBe("ligada");
    expect(s.favorites).toBe("ligados");
    expect(s.tablePaper).toBe("um papel por comanda");
    expect(s.cancelNotice).toBe("desligado");
    expect(s.idleAlert).toBe("desligado");
    expect(s.liveSound).toBe("sem som");
  });
  it("sons pelo nome (não pela chave)", () => {
    expect(rulesSummary(r({ liveSound: "carrilhao" })).liveSound).toBe("Carrilhão");
    const p = { ...DEFAULT_CLOSING_RULES.preparo, enabled: true, sound: "carrilhao" as const };
    expect(rulesSummary(r({ preparo: p })).preparo).toContain("som: Carrilhão");
  });
  it("listas e chaves mudadas", () => {
    const s = rulesSummary(
      r({
        discounts: [{ id: "a", name: "Func", bps: 2000, categories: [], codes: [], active: true }],
        payByKind: true,
        billSector: "Caixa",
        printOnClose: true,
        quickNotes: [
          { text: "a", categories: [] },
          { text: "b", categories: ["Bebidas"] },
          { text: "c", categories: ["Lanches"] },
        ],
        vibrate: false,
        favorites: false,
        tablePaper: "mesa",
        cancelNotice: true,
        idleAlert: { enabled: true, minutes: 90 },
      }),
    );
    expect(s.discounts).toBe("1 modelo");
    expect(s.payment).toBe("só o tipo (Dinheiro, Crédito, Débito, Pix)");
    expect(s.bill).toBe("Caixa · de novo ao fechar");
    expect(s.quickNotes).toBe("3 observações · 2 por categoria");
    expect(s.vibrate).toBe("desligada");
    expect(s.favorites).toBe("desligados");
    expect(s.tablePaper).toBe("um papel por setor para a mesa");
    expect(s.cancelNotice).toBe("ligado");
    expect(s.idleAlert).toBe("depois de 1h30 sem pedido");
    expect(rulesSummary(r({ quickNotes: [] })).quickNotes).toBe("nenhuma");
    expect(rulesSummary(r({ combos: [{ id: "c", name: "X", priceCents: 100, active: true, slots: [] }] })).combos).toBe("1 combo antigo daqui + os do cadastro");
  });
});

describe("resumo: mapa das mesas e nome do cliente", () => {
  it("ligado ou desligado", () => {
    expect(rulesSummary(r()).liveMap).toBe("desligado");
    expect(rulesSummary(r({ liveMap: true })).liveMap).toBe("ligado");
    expect(rulesSummary(r()).customerName).toBe("desligado");
    expect(rulesSummary(r({ customerName: true })).customerName).toBe("ligado");
  });
});
