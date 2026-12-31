import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyIdToken = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/services/server/firebaseAdmin", () => ({ getAdminAuth: () => ({ verifyIdToken }), getAdminDb: () => ({}) }));

import { optionalUser } from "@/services/server/apiHelpers";

const req = (authorization?: string) => new Request("https://exemplo.test/", { headers: authorization ? { authorization } : {} });

describe("optionalUser (rotas que funcionam com ou sem login)", () => {
  beforeEach(() => {
    verifyIdToken.mockReset();
  });

  it("reconhece quem está logado", async () => {
    verifyIdToken.mockResolvedValue({ uid: "u1" });
    expect(await optionalUser(req("Bearer abc.def"))).toEqual({ uid: "u1" });
    expect(verifyIdToken).toHaveBeenCalledWith("abc.def");
  });
  it("sem login: visitante, sem conferir nada", async () => {
    expect(await optionalUser(req())).toBeNull();
    expect(await optionalUser(req("Basic abc"))).toBeNull();
    expect(verifyIdToken).not.toHaveBeenCalled();
  });
  it("login vencido: visitante, sem erro", async () => {
    verifyIdToken.mockRejectedValue(new Error("expired"));
    expect(await optionalUser(req("Bearer velho"))).toBeNull();
  });
});
