import { Timestamp } from "firebase/firestore";
import type { BoardgameType, ComboType, DescriptionTypeProps, InfoType, MenuItemType, PopupType, TypeOrderType } from "@/types";
import { revivePayload } from "@/utils/publicPayload";
import { createChangeNotifier, type PublicArea } from "@/utils/publicChange";
import { adminApi } from "@/services/rentalApi";
import type { PublicLink } from "@/utils/linktree";
import type { GeneralConfigsType } from "@/types";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import { orNullAfter } from "@/utils/orNullAfter";

type WithId<T> = T & { id: string };

export interface PublicMenu {
  typesOrder: WithId<TypeOrderType>[];
  popups: WithId<PopupType>[];
  items: WithId<MenuItemType>[];
  combos: WithId<ComboType>[];
  infos: WithId<InfoType>[];
  descriptions: WithId<DescriptionTypeProps>[];
}

export interface PublicAcervo {
  games: WithId<BoardgameType>[];
}

/** Desiste e volta à leitura direta do banco se o pacote não chegar nesse tempo. */
const TIMEOUT_MS = 8_000;

async function fetchPublic(path: string): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; data?: unknown };
    if (!json?.ok || !json.data || typeof json.data !== "object") return null;
    return revivePayload(json.data, (ms) => Timestamp.fromMillis(ms));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const arrays = (data: unknown, keys: string[]) =>
  !!data && keys.every((k) => Array.isArray((data as Record<string, unknown>)[k]));

/** Cardápio pronto do servidor; null = usar a leitura direta do banco. */
export async function fetchPublicMenu(): Promise<PublicMenu | null> {
  const data = await fetchPublic("/api/public/menu");
  return arrays(data, ["typesOrder", "popups", "items", "combos", "infos", "descriptions"]) ? (data as PublicMenu) : null;
}

/** Acervo pronto do servidor (só jogos visíveis); null = usar a leitura direta do banco. */
export async function fetchPublicAcervo(): Promise<PublicAcervo | null> {
  const data = await fetchPublic("/api/public/acervo");
  return arrays(data, ["games"]) ? (data as PublicAcervo) : null;
}

/** Links do /linktree lidos pelo servidor; null = usar a leitura direta do banco. */
export async function fetchPublicLinks(): Promise<PublicLink[] | null> {
  const data = await fetchPublic("/api/public/linktree");
  return arrays(data, ["links"]) ? (data as { links: PublicLink[] }).links : null;
}

/** Configurações gerais lidas pelo servidor; null se não vierem. */
export async function fetchPublicConfigs(): Promise<GeneralConfigsType | null> {
  const data = (await fetchPublic("/api/public/config")) as { configs?: unknown } | null;
  const configs = data?.configs as GeneralConfigsType | null | undefined;
  return configs && typeof configs === "object" && configs._id ? configs : null;
}

/**
 * Configurações gerais para o site: pelo servidor primeiro; se não vier, direto
 * do banco (com limite de tempo). null = nenhum dos dois respondeu.
 */
export async function loadGeneralConfigs(): Promise<GeneralConfigsType | null> {
  const fromServer = await fetchPublicConfigs();
  if (fromServer) return fromServer;
  const direct = await orNullAfter(GeneralConfigsRepository.get(), TIMEOUT_MS);
  return direct && direct._id ? direct : null;
}

/**
 * O admin salvou algo do cardápio ou do acervo: avisa o servidor para refazer
 * o pacote. Se o aviso falhar, o pacote se refaz sozinho em até 10 min.
 */
export const notifyPublicChange = createChangeNotifier((areas: PublicArea[]) => {
  adminApi.revalidatePublic(areas).catch(() => {});
});
