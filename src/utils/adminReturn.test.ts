import { describe, expect, it } from "vitest";
import { ADMIN_HOME, adminSessionExpired, safeAdminPath } from "./adminReturn";

describe("safeAdminPath", () => {
  it("mantém caminho interno", () => {
    expect(safeAdminPath("/caixa")).toBe("/caixa");
    expect(safeAdminPath("/carcassonne?aba=reservas")).toBe("/carcassonne?aba=reservas");
  });

  it("sem caminho ou com endereço de fora, vai para a página inicial do admin", () => {
    expect(safeAdminPath(null)).toBe(ADMIN_HOME);
    expect(safeAdminPath("")).toBe(ADMIN_HOME);
    expect(safeAdminPath("https://exemplo.com")).toBe(ADMIN_HOME);
    expect(safeAdminPath("//exemplo.com")).toBe(ADMIN_HOME);
  });
});

describe("adminSessionExpired", () => {
  it("passou do prazo", () => {
    expect(adminSessionExpired("1000", 2000)).toBe(true);
  });

  it("dentro do prazo ou sem prazo guardado", () => {
    expect(adminSessionExpired("3000", 2000)).toBe(false);
    expect(adminSessionExpired(null, 2000)).toBe(false);
    expect(adminSessionExpired("lixo", 2000)).toBe(false);
  });
});
