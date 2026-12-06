import { describe, expect, it } from "vitest";
import { EMAIL_CATEGORIES, isEmailPaused } from "./emailCatalog";
import { EMAIL_TEMPLATE_IDS } from "./emailTemplates";
import { rentalStaffValues } from "@/components/react-email/rentalStaffEmail";

describe("e-mails por categoria e pausa", () => {
  it("todo e-mail automático aparece uma vez, com o de reserva do cliente", () => {
    const kinds = EMAIL_CATEGORIES.flatMap((c) => c.entries.map((e) => e.kind));
    expect(new Set(kinds).size).toBe(kinds.length);
    expect([...kinds].sort()).toEqual(["reserve-client", ...EMAIL_TEMPLATE_IDS].sort());
  });

  it("só está pausado o que foi marcado; sem configuração, nada", () => {
    expect(isEmailPaused(null, "rental-order")).toBe(false);
    expect(isEmailPaused({}, "rental-order")).toBe(false);
    expect(isEmailPaused({ off: { "rental-order": false } }, "rental-order")).toBe(false);
    expect(isEmailPaused({ off: { "rental-order": true } }, "rental-order")).toBe(true);
    expect(isEmailPaused({ off: { "rental-order": true } }, "rental-refund")).toBe(false);
  });

  it("variáveis do aviso da equipe: pago mostra o total; reembolso, o devolvido", () => {
    const base = {
      code: "AB12",
      customer: { name: "Ana" },
      items: [{ gameName: "Catan", startDate: "01/12/2026", dueDate: "08/12/2026", price: 4500 }],
      total: 4500,
      payment: { method: "Pix" },
    };
    expect(rentalStaffValues({ ...base, kind: "paid" })).toMatchObject({ nome: "Ana", codigo: "AB12", jogos: "o jogo", pagamento: "Pix" });
    expect(rentalStaffValues({ ...base, kind: "paid" }).valor).toContain("45,00");
    const refund = rentalStaffValues({ ...base, kind: "refund", refund: { amount: 2000, reason: "Cancelou", refundedTotal: 2000, remaining: 2500 } });
    expect(refund.valor).toContain("20,00");
    expect(refund.motivo).toBe("Cancelou");
  });
});
