import { describe, expect, it } from "vitest";
import { hourSP, pastTodayLimit, sanitizeNewReserve, sameReserveRequest } from "../newReserve";

const valid = {
  code: "abc234xy",
  name: "  Ana Souza ",
  email: " Ana@Email.com ",
  phone: "(61) 99999-0000",
  bookingDate: { day: "5", month: "1", year: "2027" },
  time: "19:00",
  adults: 4,
  childs: 3,
  observation: " aniversário ",
  status: "canceled",
  table: "12",
  isArrived: true,
};

describe("sanitizeNewReserve", () => {
  it("monta a reserva nova só com os campos do formulário, confirmada e sem mesa", () => {
    const r = sanitizeNewReserve(valid);
    expect(r).toEqual({
      ok: true,
      reserve: {
        code: "abc234xy",
        name: "Ana Souza",
        email: "Ana@Email.com",
        phone: "(61) 99999-0000",
        bookingDate: { day: "05", month: "01", year: "2027" },
        time: "19:00",
        adults: 4,
        childs: 0,
        observation: "aniversário",
        status: "confirmed",
        table: "",
      },
    });
  });

  it("recusa nome vazio, e-mail ou telefone inválidos", () => {
    expect(sanitizeNewReserve({ ...valid, name: "  " })).toEqual({ ok: false, message: "Por favor, preencha o nome." });
    expect(sanitizeNewReserve({ ...valid, email: "ana@" })).toEqual({ ok: false, message: "Por favor, insira um e-mail válido." });
    expect(sanitizeNewReserve({ ...valid, phone: "1234" })).toEqual({ ok: false, message: "Por favor, insira um telefone válido." });
  });

  it("recusa data que não existe, horário vazio e número de pessoas inválido", () => {
    expect(sanitizeNewReserve({ ...valid, bookingDate: { day: "31", month: "2", year: "2027" } }).ok).toBe(false);
    expect(sanitizeNewReserve({ ...valid, time: "" }).ok).toBe(false);
    expect(sanitizeNewReserve({ ...valid, adults: 0 }).ok).toBe(false);
    expect(sanitizeNewReserve({ ...valid, adults: 2.5 }).ok).toBe(false);
    expect(sanitizeNewReserve(null).ok).toBe(false);
  });

  it("código: normaliza; sem código válido fica vazio (o servidor gera um)", () => {
    expect(sanitizeNewReserve({ ...valid, code: "#ABC234XY" }).ok && (sanitizeNewReserve({ ...valid, code: "#ABC234XY" }) as { reserve: { code: string } }).reserve.code).toBe("abc234xy");
    const r = sanitizeNewReserve({ ...valid, code: 5 });
    expect(r.ok && r.reserve.code).toBe("");
  });

  it("corta textos longos demais", () => {
    const r = sanitizeNewReserve({ ...valid, observation: "x".repeat(5000), name: "n".repeat(500) });
    expect(r.ok && r.reserve.observation.length).toBe(1000);
    expect(r.ok && r.reserve.name.length).toBe(120);
  });
});

describe("horário limite de hoje (Brasília)", () => {
  // 2026-12-21 22:30 UTC = 19:30 em Brasília
  const now = new Date("2026-12-21T22:30:00Z");

  it("hora de Brasília, não a do servidor", () => {
    expect(hourSP(now)).toBe(19);
  });

  it("reserva para hoje depois do limite é recusada; para amanhã, não", () => {
    expect(pastTodayLimit({ day: "21", month: "12", year: "2026" }, 19, now)).toBe(true);
    expect(pastTodayLimit({ day: "21", month: "12", year: "2026" }, 20, now)).toBe(false);
    expect(pastTodayLimit({ day: "22", month: "12", year: "2026" }, 19, now)).toBe(false);
  });

  it("sem limite configurado (0 ou ausente), não bloqueia", () => {
    expect(pastTodayLimit({ day: "21", month: "12", year: "2026" }, 0, now)).toBe(false);
    expect(pastTodayLimit({ day: "21", month: "12", year: "2026" }, undefined, now)).toBe(false);
  });
});

describe("sameReserveRequest", () => {
  it("mesmo pedido mandado de novo (mesmo e-mail, dia e horário)", () => {
    const r = sanitizeNewReserve(valid);
    if (!r.ok) throw new Error("inválida");
    expect(sameReserveRequest({ ...r.reserve, email: "ana@email.com" }, r.reserve)).toBe(true);
    expect(sameReserveRequest({ ...r.reserve, time: "20:00" }, r.reserve)).toBe(false);
    expect(sameReserveRequest({ ...r.reserve, email: "outra@x.com" }, r.reserve)).toBe(false);
  });
});
