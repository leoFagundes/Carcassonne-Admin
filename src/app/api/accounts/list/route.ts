import type { UserRecord } from "firebase-admin/auth";
import { requirePermission, withApi } from "@/services/server/apiHelpers";
import { getAdminAuth, getAdminDb } from "@/services/server/firebaseAdmin";

export const dynamic = "force-dynamic";

/** Uma conta de login que não é administradora (só o necessário para reconhecer a pessoa). */
export interface AccountRow {
  uid: string;
  email: string;
  /** Nome do cadastro de cliente do aluguel, se tiver. */
  customerName: string | null;
  verified: boolean;
  disabled: boolean;
  /** ms */
  createdAt: number | null;
  lastSignInAt: number | null;
  /** Já pediu acesso ao admin (aparece em Pedidos de acesso). */
  requested: boolean;
}

const MAX_ACCOUNTS = 5000;
const ms = (iso?: string) => (iso ? Date.parse(iso) || null : null);

/**
 * Usuários → Todas as contas: todo login do site que não é admin. Só o
 * servidor consegue listar os logins (Firebase Auth). Nunca devolve CPF,
 * telefone nem nada do cadastro além do nome.
 */
export const GET = withApi(async (req) => {
  await requirePermission(req, "usuarios.ver");
  const auth = getAdminAuth();
  const db = getAdminDb();

  const users: UserRecord[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    users.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken && users.length < MAX_ACCOUNTS);

  const [admins, requests, customers] = await Promise.all([
    db.collection("admins").select().get(),
    db.collection("adminRequests").select().get(),
    db.collection("rentalCustomers").select("name").get(),
  ]);
  const adminIds = new Set(admins.docs.map((d) => d.id));
  const requestIds = new Set(requests.docs.map((d) => d.id));
  const names = new Map(customers.docs.map((d) => [d.id, typeof d.get("name") === "string" ? (d.get("name") as string) : null]));

  const accounts: AccountRow[] = users
    .filter((u) => !adminIds.has(u.uid) && !!u.email)
    .map((u) => ({
      uid: u.uid,
      email: u.email!,
      customerName: names.get(u.uid) ?? null,
      verified: u.emailVerified,
      disabled: u.disabled,
      createdAt: ms(u.metadata.creationTime),
      lastSignInAt: ms(u.metadata.lastSignInTime),
      requested: requestIds.has(u.uid),
    }))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  return { accounts, truncated: users.length >= MAX_ACCOUNTS };
});
