/**
 * Índice das páginas de configuração: qual item fica em destaque.
 *
 * Fica em destaque o último item cujo topo já passou da "linha de leitura"
 * (25% do alto da área que rola). Os últimos itens nunca sobem até essa linha,
 * porque a página acaba antes. Então, na última tela de rolagem (ou, numa
 * página que rola menos que isso, ao longo de toda a rolagem), a linha desce aos
 * poucos até 95%; no fim da página, o destaque fica no último item que aparece
 * na tela. No topo, a linha está sempre em 25%.
 */
const LINE = 0.25;
const END_LINE = 0.95;

/**
 * @param items topo de cada item, em px, contado do alto da área visível (na ordem da página)
 * @param viewHeight altura da área visível
 * @param remaining quanto ainda dá para rolar para baixo, em px
 * @param maxScroll quanto a página rola ao todo, em px (0 = não rola)
 */
export function pickActive(items: { id: string; top: number }[], viewHeight: number, remaining: number, maxScroll: number): string | null {
  if (!items.length) return null;
  // No topo (ou página que não rola): o primeiro
  if (remaining >= maxScroll - 1) return items[0].id;
  const zone = Math.min(viewHeight, maxScroll);
  const end = zone > 0 ? Math.min(1, Math.max(0, 1 - remaining / zone)) : 0;
  const line = viewHeight * (LINE + (END_LINE - LINE) * end);
  let active = items[0].id;
  for (const item of items) if (item.top <= line) active = item.id;
  return active;
}
