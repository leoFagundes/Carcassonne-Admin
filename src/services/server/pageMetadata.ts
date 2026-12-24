import "server-only";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { loadGeneralConfigs } from "@/services/generalConfigsServer";
import { getAdminDb } from "./firebaseAdmin";
import { mergeShareMeta, shareImagePath } from "@/utils/generalSettings";
import type { ShareMeta } from "@/types";
import { BRAND_NAME, PAGE_META, eventMeta, pageShareTitle, type PageKey, type PageMeta } from "@/utils/pageMeta";

// Prévia ao compartilhar o link (Configurações → Geral). Relida a cada 5 minutos;
// se o banco não responder, usa o texto padrão.
export const loadShareMeta = unstable_cache(
  async () => mergeShareMeta((await loadGeneralConfigs())?.shareMeta),
  ["share-meta"],
  { revalidate: 300 },
);

/** Imagem da prévia: cartão escuro gerado pelo site (padrão) ou a imagem como foi enviada. */
export function shareImages(meta: ShareMeta, alt: string) {
  if (!meta.image) return undefined;
  return meta.imageStyle === "original"
    ? [{ url: meta.image }]
    : [{ url: shareImagePath(meta.image), width: 1200, height: 630, alt }];
}

/** Aba do navegador e prévia do link de uma página, com a imagem configurada para o site. */
async function buildMetadata(page: PageMeta, path: string): Promise<Metadata> {
  const share = await loadShareMeta();
  const title = pageShareTitle(page.title);
  const images = shareImages(share, title);
  return {
    title: page.title, // o layout raiz completa: "Cardápio · Carcassonne Pub"
    description: page.description,
    openGraph: {
      title,
      description: page.description,
      url: path,
      type: "website",
      locale: "pt_BR",
      siteName: BRAND_NAME,
      images,
    },
    twitter: { card: images ? "summary_large_image" : "summary", title, description: page.description, images },
  };
}

export function pageMetadata(key: PageKey, path: string): Promise<Metadata> {
  return buildMetadata(PAGE_META[key], path);
}

const EVENT_TIMEOUT_MS = 4000;

// Nome e descrição de um evento. Guardados por 5 minutos; erro ou demora → título genérico.
const loadEventMeta = unstable_cache(
  async (eventId: string): Promise<PageMeta> => {
    try {
      const snap = await Promise.race([
        getAdminDb().collection("events").doc(eventId).get(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado")), EVENT_TIMEOUT_MS)),
      ]);
      const data = snap.exists ? (snap.data() as { name?: string; description?: string; subtype?: string }) : null;
      return eventMeta(data);
    } catch (error) {
      console.error("Erro ao ler o evento para a prévia do link:", error);
      return eventMeta(null);
    }
  },
  ["event-meta"],
  { revalidate: 300 },
);

export async function eventMetadata(eventId: string): Promise<Metadata> {
  return buildMetadata(await loadEventMeta(eventId), `/clientEventos/${encodeURIComponent(eventId)}`);
}
