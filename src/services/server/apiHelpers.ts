import "server-only";
import type { DecodedIdToken } from "firebase-admin/auth";
import { getAdminAuth, getAdminDb } from "./firebaseAdmin";
import { accessCan, permissionDef, resolveAccess, sanitizeProfile, NO_ACCESS, type Permission } from "@/permissions/catalog";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RouteContext = { params: Promise<Record<string, string>> };

export function withApi(
  handler: (req: Request, ctx: RouteContext) => Promise<unknown>,
) {
  return async (req: Request, ctx: RouteContext): Promise<Response> => {
    try {
      const data = await handler(req, ctx);
      return Response.json({ ok: true, data: data ?? null });
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json(
          {
            ok: false,
            code: error.code,
            message: error.message,
            ...error.extra,
          },
          { status: error.status },
        );
      }
      console.error("Erro inesperado na API:", error);
      return Response.json(
        { ok: false, code: "internal", message: "Erro interno do servidor." },
        { status: 500 },
      );
    }
  };
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
}

export async function requireUser(req: Request): Promise<DecodedIdToken> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    throw new ApiError(401, "unauthenticated", "Faça login para continuar.");
  }
  const auth = getAdminAuth();
  try {
    return await auth.verifyIdToken(match[1]);
  } catch {
    throw new ApiError(401, "unauthenticated", "Sessão inválida ou expirada.");
  }
}

/** Usuário do pedido, se vier logado (rotas que também funcionam sem login). */
export async function optionalUser(req: Request): Promise<DecodedIdToken | null> {
  if (!/^Bearer\s+/i.test(req.headers.get("authorization") ?? "")) return null;
  try {
    return await requireUser(req);
  } catch {
    return null;
  }
}

export async function isAdminUid(uid: string): Promise<boolean> {
  const snap = await getAdminDb().collection("admins").doc(uid).get();
  return snap.exists;
}

// Id de documento do Firestore: sem "/" (senão vira caminho de outra coleção),
// sem "." / ".." e sem o padrão reservado __x__.
/**
 * Períodos por jogo do corpo da requisição: { [gameId]: 1..4 }. Ausente →
 * undefined; formato inválido → null (o chamador responde 400). Se o jogo
 * aceita esse tanto, quem decide é o planejamento do pedido.
 */
export function parsePeriods(raw: unknown, gameIds: string[]): Record<string, number> | undefined | null {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!gameIds.includes(id)) return null;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 4) return null;
    out[id] = value;
  }
  return out;
}

/** Jogos com o pacote de vídeos marcado: lista de ids do pedido (ausente → undefined; inválido → null). */
export function parseVideoChoice(raw: unknown, gameIds: string[]): string[] | undefined | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length > gameIds.length) return null;
  if (!raw.every((id) => typeof id === "string" && gameIds.includes(id))) return null;
  return [...new Set(raw as string[])];
}

export function isDocId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    !value.includes("/") &&
    value !== "." &&
    value !== ".." &&
    !/^__.*__$/.test(value)
  );
}

/**
 * Admin com a permissão (Usuários → Perfis de permissão). Master e admin sem
 * perfil podem tudo; perfil apagado não pode nada. Mesma regra do firestore.rules.
 */
export async function requirePermission(req: Request, permission: Permission): Promise<DecodedIdToken> {
  const user = await requireUser(req);
  const db = getAdminDb();
  const adminSnap = await db.collection("admins").doc(user.uid).get();
  if (!adminSnap.exists) {
    throw new ApiError(403, "forbidden", "Acesso restrito a administradores.");
  }
  const admin = adminSnap.data() as { role?: string; profileId?: string | null };
  let profile: { id: string; name: string; permissions: Permission[] } | null = null;
  if (admin.role !== "master" && admin.profileId && admin.profileId !== NO_ACCESS) {
    const snap = await db.collection("permissionProfiles").doc(admin.profileId).get();
    const p = snap.exists ? sanitizeProfile(snap.id, snap.data()) : null;
    profile = p && { id: p.id, name: p.name, permissions: p.permissions };
  }
  if (!accessCan(resolveAccess(admin, profile), permission)) {
    throw new ApiError(403, "forbidden", `Seu perfil não permite: ${permissionDef(permission).label.toLowerCase()}.`);
  }
  return user;
}

/**
 * Só master ou "Acesso total" (admin sem perfil). Usado no que não cabe num
 * perfil de permissão, como o assistente da Ajuda.
 */
export async function requireFullAccess(req: Request): Promise<DecodedIdToken> {
  const user = await requireUser(req);
  const snap = await getAdminDb().collection("admins").doc(user.uid).get();
  const kind = snap.exists ? resolveAccess(snap.data() as { role?: string; profileId?: string | null }, null).kind : null;
  if (kind !== "master" && kind !== "total") {
    throw new ApiError(403, "forbidden", "Disponível só para master e acesso total.");
  }
  return user;
}

export async function requireAdmin(req: Request): Promise<DecodedIdToken> {
  const user = await requireUser(req);
  if (!(await isAdminUid(user.uid))) {
    throw new ApiError(403, "forbidden", "Acesso restrito a administradores.");
  }
  return user;
}
