/**
 * O mapa visto pelos clientes (página /salao do site): só a planta, sem nada
 * do dia (reservas, estados das mesas, clientes sentados) e sem o que o
 * gerente escondeu. Os jogos nos armários só aparecem quando o gerente libera
 * (Mapa → Jogos → "Para os clientes").
 */
import { planSummary } from "./editing";
import { gameShelves, labelInfo, locateGames, type GameLocation, type ShelfCategory, type ShelfContent } from "./shelves";
import type { FloorPlan, PlanLevel } from "./types";

/** Endereço da página do mapa no site. */
export const CLIENT_MAP_PATH = "/salao";

/** Link que abre o mapa já mostrando onde está o jogo. */
export function mapLinkFor(gameId: string): string {
  return `${CLIENT_MAP_PATH}?jogo=${encodeURIComponent(gameId)}`;
}

/** O jogo pedido no endereço (?jogo=ID), ou null se não veio ou é inválido. */
export function gameIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get("jogo")?.trim() ?? "";
  return id && id.length <= 80 && !id.includes("/") ? id : null;
}

/** A planta para os clientes: sem os elementos escondidos e sem as imagens de fundo dos andares. */
export function publicPlan(plan: FloorPlan): FloorPlan {
  return {
    levelHeight: plan.levelHeight,
    levels: [...plan.levels].sort((a, b) => a.order - b.order).map(({ id, name, order }): PlanLevel => ({ id, name, order })),
    elements: plan.elements.filter((e) => !e.hidden),
  };
}

/** Andar que abre primeiro: o que tem mais mesas (o salão principal). */
export function startLevel(plan: FloorPlan): string {
  const counts = planSummary(plan);
  return [...counts].sort((a, b) => b.tables - a.tables)[0]?.level ?? plan.levels[0]?.id ?? "";
}

/**
 * O que está nos armários, para os clientes: sem os jogos que estão
 * escondidos na Coleção e sem as fotos de referência (são do gerente).
 * Jogos guardados só pelo nome (sem cadastro) continuam.
 */
export function publicShelves(contents: ReadonlyMap<string, ShelfContent>, hiddenGameIds: ReadonlySet<string>): Map<string, ShelfContent> {
  const out = new Map<string, ShelfContent>();
  for (const [id, content] of contents) {
    const slots: ShelfContent["slots"] = {};
    for (const [slotId, slot] of Object.entries(content.slots)) {
      slots[slotId] = {
        ...(slot.label ? { label: slot.label } : {}),
        games: slot.games.filter((g) => !g.gameId || !hiddenGameIds.has(g.gameId)),
      };
    }
    out.set(id, { id, slots });
  }
  return out;
}

/**
 * Onde fica cada jogo, só nos armários que aparecem no mapa. Os nomes dos
 * armários ("Armário 2") são contados na planta inteira, iguais aos do admin.
 */
export function clientLocations(plan: FloorPlan, contents: ReadonlyMap<string, ShelfContent>): Map<string, GameLocation[]> {
  const hiddenShelves = new Set(plan.elements.filter((e) => e.hidden && e.kind === "gameshelf").map((e) => e.id));
  const out = new Map<string, GameLocation[]>();
  for (const [key, list] of locateGames(plan, new Map(contents))) {
    const seen = new Set<string>();
    const shown = list.filter((l) => {
      const k = `${l.shelfId}/${l.slotId}`;
      if (hiddenShelves.has(l.shelfId) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (shown.length) out.set(key, shown);
  }
  return out;
}

/** Os armários de jogos que aparecem no mapa, com o nome e o ambiente. */
export function visibleShelves(plan: FloorPlan): ReturnType<typeof gameShelves> {
  return gameShelves(plan).filter((s) => !s.el.hidden);
}

/** As dicas para achar o jogo no salão, do maior para o menor. */
export interface FindHint {
  shelfName: string;
  /** Ambiente (e o andar, quando tem mais de um e o ambiente não diz). */
  where: string;
  slotName: string;
  /** O texto da plaquinha do espaço (ex.: "Jogos para 2"), quando diz algo além do nome do espaço. */
  sign: string | null;
  /** Posição na fileira, da esquerda para a direita (só com mais de um jogo no espaço). */
  position: { n: number; total: number } | null;
}

export function findHint(
  loc: GameLocation,
  plan: Pick<FloorPlan, "levels">,
  content: ShelfContent | undefined,
  customs: ShelfCategory[],
  gameId: string,
): FindHint {
  const level = plan.levels.find((l) => l.id === loc.level)?.name ?? "";
  const where = plan.levels.length > 1 && level && level !== loc.roomName ? `${loc.roomName} (${level})` : loc.roomName;
  const slot = content?.slots[loc.slotId];
  const sign = labelInfo(slot?.label, customs)?.text ?? null;
  const games = slot?.games ?? [];
  const idx = games.findIndex((g) => g.gameId === gameId);
  return {
    shelfName: loc.shelfName,
    where,
    slotName: loc.slotName,
    sign: sign && sign.toLowerCase() !== loc.slotName.toLowerCase() ? sign : null,
    position: idx >= 0 && games.length > 1 ? { n: idx + 1, total: games.length } : null,
  };
}

/**
 * O lugar em palavras, do maior para o menor: "Salão · Armário 2 · Prateleira de cima".
 * Com mais de um andar, o andar vem na frente quando o ambiente não diz qual é.
 */
export function placeParts(loc: GameLocation, plan: Pick<FloorPlan, "levels">): string[] {
  const level = plan.levels.find((l) => l.id === loc.level)?.name ?? "";
  const parts = [loc.roomName, loc.shelfName, loc.slotName];
  if (plan.levels.length > 1 && level && level !== loc.roomName) parts.unshift(level);
  return parts.filter(Boolean);
}
