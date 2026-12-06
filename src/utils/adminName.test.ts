import { describe, expect, it } from "vitest";
import { adminDisplayName, adminInitials, cleanAdminName, MAX_ADMIN_NAME } from "./adminName";

describe("nome do administrador", () => {
  it("limpa espaços e corta no limite", () => {
    expect(cleanAdminName("  Ana   Paula ")).toBe("Ana Paula");
    expect(cleanAdminName("x".repeat(50))).toHaveLength(MAX_ADMIN_NAME);
    expect(cleanAdminName("   ")).toBe("");
  });

  it("sem nome, mostra o começo do e-mail", () => {
    expect(adminDisplayName({ name: "Taisy", email: "taisysousa2000@gmail.com" })).toBe("Taisy");
    expect(adminDisplayName({ name: " ", email: "taisysousa2000@gmail.com" })).toBe("taisysousa2000");
    expect(adminDisplayName({ id: "abc" })).toBe("abc");
  });

  it("iniciais pelo nome ou pelo e-mail", () => {
    expect(adminInitials({ name: "Ana Paula Souza" })).toBe("AP");
    expect(adminInitials({ email: "joao.silva@gmail.com" })).toBe("JS");
    expect(adminInitials({})).toBe("?");
  });
});
