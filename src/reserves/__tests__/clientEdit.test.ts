import { describe, expect, it } from "vitest";
import { DAY_FULL, applyClientEdit, clientEditBlock, clientEditFields, clientEditView } from "../clientEdit";

// Brasília = UTC-3. 26/12/2026.
const at = (hhmm: string) => new Date(`2026-12-26T${hhmm}:00-03:00`);
const today = "2026-12-26";

const configs = {
  clientEditEnabled: true,
  enabledTimes: ["20:00", "18:00", "19:00"],
  maxCapacityInDay: 20,
  maxCapacityInReserve: 8,
};

const raw = (over: Record<string, unknown> = {}) => ({
  name: "Maria Souza",
  observation: "Aniversário",
  time: "19:00",
  status: "confirmed",
  adults: 4,
  childs: 0,
  bookingDate: { day: "27", month: "12", year: "2026" },
  ...over,
});

describe("clientEditFields", () => {
  it("desligado por padrão", () => {
    expect(clientEditFields(null)).toEqual([]);
    expect(clientEditFields({})).toEqual([]);
  });
  it("ligado sem lista = tudo; com lista, só o marcado", () => {
    expect(clientEditFields({ clientEditEnabled: true })).toEqual(["people", "time", "name", "observation"]);
    expect(clientEditFields({ clientEditEnabled: true, clientEditFields: ["observation", "people"] })).toEqual(["people", "observation"]);
  });
});

describe("clientEditBlock", () => {
  it("cancelada, já chegou ou já passou", () => {
    expect(clientEditBlock(raw({ status: "canceled" }), today, at("10:00"))).toBe("canceled");
    expect(clientEditBlock(raw({ isArrived: true }), today, at("10:00"))).toBe("arrived");
    expect(clientEditBlock(raw({ bookingDate: { day: "25", month: "12", year: "2026" } }), today, at("10:00"))).toBe("past");
  });
  it("hoje: até o horário da reserva", () => {
    const hoje = raw({ bookingDate: { day: "26", month: "12", year: "2026" } });
    expect(clientEditBlock(hoje, today, at("18:59"))).toBeNull();
    expect(clientEditBlock(hoje, today, at("19:00"))).toBe("past");
  });
});

describe("clientEditView", () => {
  it("horários em ordem; hoje, só os que ainda não passaram (e o atual)", () => {
    expect(clientEditView(raw(), configs, today, at("10:00"))?.times).toEqual(["18:00", "19:00", "20:00"]);
    const hoje = raw({ bookingDate: { day: "26", month: "12", year: "2026" } });
    expect(clientEditView(hoje, configs, today, at("18:30"))?.times).toEqual(["19:00", "20:00"]);
  });
  it("horário atual fora da lista continua na lista", () => {
    expect(clientEditView(raw({ time: "21:30" }), configs, today, at("10:00"))?.times).toEqual(["18:00", "19:00", "20:00", "21:30"]);
  });
  it("traz nome e observação para o formulário", () => {
    const v = clientEditView(raw(), configs, today, at("10:00"));
    expect(v?.name).toBe("Maria Souza");
    expect(v?.observation).toBe("Aniversário");
    expect(v?.maxPeople).toBe(8);
  });
  it("limites: lugares livres no dia, máximo e até quando", () => {
    const v = clientEditView(raw(), configs, today, at("10:00"), 14);
    expect(v).toMatchObject({ dayFree: 2, maxPeople: 6, perReserve: 8, increaseBlock: null, until: "19:00 de 27/12" });
    expect(clientEditView(raw(), configs, today, at("10:00"), 16)).toMatchObject({ dayFree: 0, maxPeople: 4, increaseBlock: "day_full" });
    expect(clientEditView(raw({ adults: 8 }), configs, today, at("10:00"), 0)).toMatchObject({ maxPeople: 8, increaseBlock: "per_reserve" });
    expect(clientEditView(raw(), { ...configs, maxCapacityInDay: 0 }, today, at("10:00"), 99)).toMatchObject({ dayFree: null, maxPeople: 8 });
  });

  it("desligada ou bloqueada: null", () => {
    expect(clientEditView(raw(), { ...configs, clientEditEnabled: false }, today, at("10:00"))).toBeNull();
    expect(clientEditView(raw({ status: "canceled" }), configs, today, at("10:00"))).toBeNull();
  });
});

describe("applyClientEdit", () => {
  const run = (input: Record<string, unknown>, over: Record<string, unknown> = {}, others = 0, cfg: Record<string, unknown> = configs) =>
    applyClientEdit(raw(over), input, cfg, others, today, at("10:00"));

  it("diminuir pessoas", () => {
    expect(run({ people: 3 })).toEqual({ ok: true, patch: { adults: 3, childs: 0 }, changes: ["Pessoas: 4 → 3"] });
  });

  it("aumentar respeita o máximo por reserva e a lotação do dia", () => {
    expect(run({ people: 9 })).toMatchObject({ ok: false, code: "per_reserve" });
    expect(run({ people: 6 }, {}, 14)).toMatchObject({ ok: true });
    expect(run({ people: 7 }, {}, 14)).toMatchObject({ ok: false, code: "day_full", message: "O dia só tem lugar para até 6 pessoas nesta reserva." });
    expect(run({ people: 5 }, {}, 16)).toMatchObject({ ok: false, code: "day_full", message: DAY_FULL });
    // Diminuir nunca esbarra na lotação
    expect(run({ people: 2 }, {}, 30)).toMatchObject({ ok: true });
  });

  it("reserva da equipe acima do máximo: não sobe, e ao descer vai direto para o máximo ou menos", () => {
    const cfg = { ...configs, maxCapacityInReserve: 24, maxCapacityInDay: 100 };
    const go = (people: number, others = 0) => run({ people }, { adults: 30 }, others, cfg);
    expect(clientEditView(raw({ adults: 30 }), cfg, today, at("10:00"))).toMatchObject({ lowerTo: 24, maxPeople: 30, increaseBlock: "per_reserve" });
    expect(clientEditView(raw({ adults: 24 }), cfg, today, at("10:00"))?.lowerTo).toBeNull();
    for (const n of [31, 29, 25]) expect(go(n)).toMatchObject({ ok: false, code: "per_reserve" });
    expect(go(24)).toEqual({ ok: true, patch: { adults: 24, childs: 0 }, changes: ["Pessoas: 30 → 24"] });
    expect(go(10)).toMatchObject({ ok: true });
    // Dia lotado não impede de diminuir
    expect(go(24, 200)).toMatchObject({ ok: true });
    // Mudar só outra coisa não mexe nas pessoas
    expect(run({ people: 30, observation: "x" }, { adults: 30 }, 0, cfg)).toMatchObject({ ok: true, patch: { observation: "x" } });
    // Sem máximo por reserva: qualquer número menor vale
    expect(run({ people: 29 }, { adults: 30 }, 0, { ...cfg, maxCapacityInReserve: 0 })).toMatchObject({ ok: true });
  });

  it("horário só da lista", () => {
    expect(run({ time: "20:00" })).toEqual({ ok: true, patch: { time: "20:00" }, changes: ["Horário: 19:00 → 20:00"] });
    expect(run({ time: "23:00" })).toMatchObject({ ok: false, code: "invalid_time" });
  });

  it("nome e observação", () => {
    expect(run({ name: "  Maria S. ", observation: "" })).toEqual({
      ok: true,
      patch: { name: "Maria S.", observation: "" },
      changes: ["Nome: Maria Souza → Maria S.", "Observação apagada"],
    });
    expect(run({ name: "   " })).toMatchObject({ ok: false, code: "invalid_name" });
  });

  it("campo não liberado é ignorado", () => {
    const cfg = { ...configs, clientEditFields: ["people"] };
    expect(run({ name: "Outra", people: 3 }, {}, 0, cfg)).toEqual({ ok: true, patch: { adults: 3, childs: 0 }, changes: ["Pessoas: 4 → 3"] });
    expect(run({ name: "Outra" }, {}, 0, cfg)).toMatchObject({ ok: false, code: "no_changes" });
  });

  it("nada mudou", () => {
    expect(run({ people: 4, time: "19:00", name: "Maria Souza", observation: "Aniversário" })).toMatchObject({ ok: false, code: "no_changes" });
  });

  it("opção desligada ou reserva bloqueada", () => {
    expect(run({ people: 3 }, {}, 0, { ...configs, clientEditEnabled: false })).toMatchObject({ ok: false, code: "edit_off" });
    expect(run({ people: 3 }, { status: "canceled" })).toMatchObject({ ok: false, code: "canceled" });
  });
});
