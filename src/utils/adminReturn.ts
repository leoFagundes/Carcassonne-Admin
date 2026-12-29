/**
 * Volta do site para o admin: a última página do admin aberta neste aparelho
 * fica guardada, e o botão "Voltar ao admin" das páginas do cliente leva até ela.
 */

const LAST_ADMIN_PATH_KEY = "carcassonne-last-admin-path";
/** Sem página guardada: para onde o login também leva. */
export const ADMIN_HOME = "/myreserves";

/** Só caminhos internos ("/caixa"), nunca um endereço de fora. */
export function safeAdminPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return ADMIN_HOME;
  return value;
}

export function rememberAdminPath(path: string): void {
  try {
    localStorage.setItem(LAST_ADMIN_PATH_KEY, path);
  } catch {
    // sem armazenamento: o botão leva para a página inicial do admin
  }
}

export function lastAdminPath(): string {
  try {
    return safeAdminPath(localStorage.getItem(LAST_ADMIN_PATH_KEY));
  } catch {
    return ADMIN_HOME;
  }
}

/** A sessão do admin neste aparelho já passou do prazo sem uso? */
export function adminSessionExpired(expiresAt: string | null, now = Date.now()): boolean {
  const ms = Number(expiresAt);
  return Number.isFinite(ms) && ms > 0 && now > ms;
}
