/**
 * Nome de cada administrador (Usuários): é o que aparece na lista e o que sai
 * na comanda impressa como garçom. A própria pessoa troca o dela (menu
 * lateral); um master troca o de qualquer um. As regras do banco conferem o
 * mesmo limite (1 a 30 letras).
 */

export const MAX_ADMIN_NAME = 30;

/** Tira espaços sobrando e corta no limite. Vazio = sem nome. */
export const cleanAdminName = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, MAX_ADMIN_NAME);

/** O nome, ou a parte do e-mail antes do @ enquanto não tiver nome. */
export function adminDisplayName(admin: { name?: string | null; email?: string | null; id?: string }): string {
  const name = cleanAdminName(admin.name ?? "");
  if (name) return name;
  return (admin.email ?? "").split("@")[0] || admin.id || "Sem nome";
}

/** Até duas iniciais: "Ana Paula" → "AP"; sem nome usa o e-mail ("joao.silva@" → "JS"). */
export function adminInitials(admin: { name?: string | null; email?: string | null }): string {
  const base = cleanAdminName(admin.name ?? "") || (admin.email ?? "").split("@")[0].replace(/[._-]+/g, " ");
  return (
    base
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "?"
  );
}
