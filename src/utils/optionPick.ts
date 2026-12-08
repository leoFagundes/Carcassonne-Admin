/** Campos de "escolher da lista" (sem digitar livre): busca e grafia da lista. */

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** A opção igual ao texto (maiúsculas e espaços não importam), com a grafia da lista. */
export function matchOption(options: string[], text: string): string | null {
  const k = norm(text);
  if (!k) return null;
  return options.find((o) => norm(o) === k) ?? null;
}

/** Opções que contêm o texto, sem as já escolhidas (a igual primeiro, depois as que começam com ele). */
export function filterOptions(options: string[], text: string, taken: string[]): string[] {
  const k = norm(text);
  const used = new Set(taken.map(norm));
  const rank = (o: string) => (norm(o) === k ? 0 : norm(o).startsWith(k) ? 1 : 2);
  return options.filter((o) => !used.has(norm(o)) && norm(o).includes(k)).sort((a, b) => rank(a) - rank(b));
}
