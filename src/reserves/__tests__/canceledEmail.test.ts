import { describe, expect, it } from "vitest";
import { canceledEmailSkip, type CanceledEmailInput } from "../canceledEmail";
import { mergeTemplate } from "@/utils/emailTemplates";
import { canceledReservationValues } from "@/components/react-email/clientResponseTemplate";

const base: CanceledEmailInput = {
  email: "maria@exemplo.com",
  bookingDate: { day: "20", month: "12", year: "2026" },
  canceledBy: "user",
  copy: mergeTemplate("reserve-canceled", null),
  paused: false,
  today: "2026-12-17",
};

describe("e-mail de reserva cancelada", () => {
  it("sai por padrão, para cliente e para equipe", () => {
    expect(canceledEmailSkip(base)).toBeNull();
    expect(canceledEmailSkip({ ...base, canceledBy: "admin" })).toBeNull();
  });

  it("reserva de hoje ainda avisa; de dia que passou, não", () => {
    expect(canceledEmailSkip({ ...base, bookingDate: { day: "17", month: "12", year: "2026" } })).toBeNull();
    expect(canceledEmailSkip({ ...base, bookingDate: { day: "16", month: "12", year: "2026" } })).toBe("past");
    expect(canceledEmailSkip({ ...base, bookingDate: null })).toBe("past");
  });

  it("pausado, desligado para quem cancelou ou sem e-mail: não sai", () => {
    expect(canceledEmailSkip({ ...base, paused: true })).toBe("paused");
    const noStaff = mergeTemplate("reserve-canceled", { sendOnAdmin: "nao" });
    expect(canceledEmailSkip({ ...base, copy: noStaff, canceledBy: "admin" })).toBe("off");
    expect(canceledEmailSkip({ ...base, copy: noStaff, canceledBy: "user" })).toBeNull();
    const noUser = mergeTemplate("reserve-canceled", { sendOnUser: "nao" });
    expect(canceledEmailSkip({ ...base, copy: noUser })).toBe("off");
    expect(canceledEmailSkip({ ...base, email: "" })).toBe("no_email");
    expect(canceledEmailSkip({ ...base, email: "sem-arroba" })).toBe("no_email");
    expect(canceledEmailSkip({ ...base, email: undefined })).toBe("no_email");
  });

  it("opção liga/desliga só aceita sim ou nao; o resto vira o padrão (ligado)", () => {
    expect(mergeTemplate("reserve-canceled", { sendOnUser: "talvez", sendOnAdmin: "" })).toMatchObject({
      sendOnUser: "sim",
      sendOnAdmin: "sim",
      askOnAdmin: "sim",
    });
    expect(mergeTemplate("reserve-canceled", { askOnAdmin: "nao" }).askOnAdmin).toBe("nao");
  });

  it("perguntar antes de enviar não impede o envio (só muda a tela do admin)", () => {
    const noAsk = mergeTemplate("reserve-canceled", { askOnAdmin: "nao" });
    expect(canceledEmailSkip({ ...base, copy: noAsk, canceledBy: "admin" })).toBeNull();
  });

  it("variáveis: data por extenso, pessoas e motivo vazio quando não informado", () => {
    const props = {
      name: "Maria Souza",
      code: "r4x9",
      bookingDate: { day: "19", month: "12", year: "2026" },
      time: "19:00",
      adults: 3,
      childs: 1,
    };
    expect(canceledReservationValues(props)).toEqual({
      nome: "Maria Souza",
      codigo: "r4x9",
      data: "sábado, 19/12/2026",
      horario: "19:00h",
      pessoas: "4 pessoas",
      motivo: "",
    });
    expect(canceledReservationValues({ ...props, reason: "  Evento fechado " }).motivo).toBe("Evento fechado");
  });
});
