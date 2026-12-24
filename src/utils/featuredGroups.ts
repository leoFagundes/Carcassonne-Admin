/**
 * Vitrine de jogos sem busca nem filtro: os destaques da casa num grupo com
 * título e o resto embaixo. Buscando, filtrando, sem destaques ou só com
 * destaques: lista única (null).
 */
export function featuredGroups<T extends { featured?: boolean }>(
  games: T[],
  searching: boolean,
): { featured: T[]; rest: T[] } | null {
  if (searching) return null;
  const featured = games.filter((g) => g.featured);
  const rest = games.filter((g) => !g.featured);
  return featured.length && rest.length ? { featured, rest } : null;
}
