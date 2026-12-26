import { describe, expect, it } from "vitest";
import {
  RESERVE_WHATSAPP_DEFAULT,
  fillReserveWhatsapp,
  firstName,
  greetingSP,
  reserveWhatsappUrl,
  whatsappNumber,
  whenLabel,
} from "./reserveWhatsapp";

// 26/12/2026 é um sábado. Brasília = UTC-3.
const at = (hhmm: string, day = "2026-12-26") => new Date(`${day}T${hhmm}:00-03:00`);

const reserve = {
  name: "leonardo fagundes",
  code: "ab12cd",
  bookingDate: { day: "26", month: "12", year: "2026" },
  time: "19:00",
  adults: 3,
  childs: 1,
};

describe("greetingSP", () => {
  it("usa a hora de Brasília", () => {
    expect(greetingSP(at("04:59"))).toBe("boa noite");
    expect(greetingSP(at("05:00"))).toBe("bom dia");
    expect(greetingSP(at("11:59"))).toBe("bom dia");
    expect(greetingSP(at("12:00"))).toBe("boa tarde");
    expect(greetingSP(at("17:59"))).toBe("boa tarde");
    expect(greetingSP(at("18:00"))).toBe("boa noite");
  });
});

describe("whenLabel", () => {
  it("hoje, amanhã ou dia da semana com a data", () => {
    expect(whenLabel("2026-12-26", "2026-12-26")).toBe("hoje");
    expect(whenLabel("2026-12-27", "2026-12-26")).toBe("amanhã");
    expect(whenLabel("2027-01-02", "2026-12-26")).toBe("sábado, 02/01");
    expect(whenLabel("2026-12-20", "2026-12-26")).toBe("domingo, 20/12");
  });
});

describe("firstName", () => {
  it("primeiro nome com inicial maiúscula quando veio tudo igual", () => {
    expect(firstName("leonardo fagundes")).toBe("Leonardo");
    expect(firstName("  ANA  maria")).toBe("Ana");
    expect(firstName("McDonald Silva")).toBe("McDonald");
    expect(firstName("")).toBe("");
  });
});

describe("fillReserveWhatsapp", () => {
  it("o texto padrão sai como a mensagem que a gerência mandava", () => {
    expect(fillReserveWhatsapp(RESERVE_WHATSAPP_DEFAULT, reserve, at("09:47"))).toBe(
      [
        "Olá, bom dia, Leonardo!",
        "Posso confirmar a reserva de hoje no *Carcassonne Pub*?",
        "",
        "*Dia:* sábado, 26/12",
        "*Horário:* 19:00",
        "*Pessoas:* 4 pessoas",
        "",
        "Se a quantidade de pessoas mudou, é só avisar.",
      ].join("\n"),
    );
  });

  it("preenche todas as variáveis", () => {
    const text =
      "x {saudacao}|{nome}|{primeiro_nome}|{quando}|{data}|{data_curta}|{dia_semana}|{horario}|{pessoas}|{adultos}|{criancas}|{codigo}";
    expect(fillReserveWhatsapp(text, reserve, at("20:00", "2026-12-25"))).toBe(
      "x boa noite|leonardo fagundes|Leonardo|amanhã|26/12/2026|26/12|sábado|19:00|4 pessoas|3 adultos|1 criança|ab12cd",
    );
  });

  it("maiúscula quando a variável abre uma frase", () => {
    expect(
      fillReserveWhatsapp("{saudacao}, {primeiro_nome}! {quando} às {horario}.\n{dia_semana} é dia de jogo", reserve, at("09:00")),
    ).toBe("Bom dia, Leonardo! Hoje às 19:00.\nSábado é dia de jogo");
  });

  it("singular e nenhuma criança", () => {
    const one = { ...reserve, adults: 1, childs: 0 };
    expect(fillReserveWhatsapp("{pessoas}, {adultos}, {criancas}", one, at("10:00"))).toBe(
      "1 pessoa, 1 adulto, nenhuma criança",
    );
  });

  it("variável desconhecida fica como está", () => {
    expect(fillReserveWhatsapp("Oi {xyz} {nome}", reserve, at("10:00"))).toBe("Oi {xyz} leonardo fagundes");
  });

  it("texto vazio usa o padrão", () => {
    expect(fillReserveWhatsapp("   ", reserve, at("10:00"))).toBe(
      fillReserveWhatsapp(RESERVE_WHATSAPP_DEFAULT, reserve, at("10:00")),
    );
  });
});

describe("whatsappNumber", () => {
  it("põe o 55 em número brasileiro sem DDI", () => {
    expect(whatsappNumber("(61) 99968-4186")).toBe("5561999684186");
    expect(whatsappNumber("6133334444")).toBe("556133334444");
    expect(whatsappNumber("+55 61 99968-4186")).toBe("5561999684186");
    expect(whatsappNumber("5561999684186")).toBe("5561999684186");
  });

  it("número estrangeiro com DDI fica como está", () => {
    expect(whatsappNumber("+1 415 555 2671")).toBe("14155552671");
    expect(whatsappNumber("+351 912 345 678")).toBe("351912345678");
  });
});

describe("reserveWhatsappUrl", () => {
  it("sem texto, só o número", () => {
    expect(reserveWhatsappUrl("(61) 99968-4186")).toBe("https://wa.me/5561999684186");
  });

  it("com texto, codificado", () => {
    expect(reserveWhatsappUrl("61999684186", "Olá, tudo bem? 4 pessoas & 1 criança")).toBe(
      "https://wa.me/5561999684186?text=Ol%C3%A1%2C%20tudo%20bem%3F%204%20pessoas%20%26%201%20crian%C3%A7a",
    );
  });
});
