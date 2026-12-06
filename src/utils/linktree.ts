/**
 * Ordem do /linktree: só os visíveis; os destacados primeiro (entre eles, a
 * ordem normal) e depois os outros na ordem normal.
 */
export function linktreeOrder<T extends { order?: number; isFeatured?: boolean; isVisible?: boolean }>(links: T[]): T[] {
  return links
    .filter((l) => l.isVisible !== false)
    .sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured) || (a.order ?? 9999) - (b.order ?? 9999));
}
