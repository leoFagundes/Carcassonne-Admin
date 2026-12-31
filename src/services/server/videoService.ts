import "server-only";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import type { RentalGameType, RentalSettingsType, RentalType, RentalVideo, VideoShareLink } from "@/types";
import {
  VIDEO_LINK_MINUTES,
  VIDEO_MAX_BYTES,
  VIDEO_TYPES,
  cleanCategory,
  fileLinkExpiry,
  isVideoPathOf,
  newVideoToken,
  sameToken,
  shareState,
  validShareMs,
  videoCover,
  videoPagePath,
} from "@/rental/videos";
import { laterPrice, packPrice, videoState, type VideoState } from "@/rental/videoPack";
import { mergeRentalSettings } from "@/rental/defaults";
import { cleanHelpGuides, type HelpVideo } from "@/help/videos";
import { siteUrl } from "./accountEmails";
import { ApiError, isAdminUid, isDocId } from "./apiHelpers";
import { getAdminBucket, getAdminDb } from "./firebaseAdmin";

// Galeria de vídeos (rentalVideos/{id}): avulsos (ex.: explicação do sistema)
// ou de um jogo. Um jogo pode ter vários, em ordem; o cliente compra o pacote
// do jogo (ou ganha, se grátis) e vê todos. O arquivo fica trancado no
// Storage; só daqui sai um link temporário, e só para quem tem direito.

const db = () => getAdminDb();
const videosCol = () => db().collection("rentalVideos");
const gamesCol = () => db().collection("rentalGames");

const notFound = () => new ApiError(404, "video_not_found", "Vídeo não encontrado (talvez já apagado).");
const badBody = () => new ApiError(400, "invalid_body", "Corpo da requisição inválido.");

/** Link do arquivo que expira em VIDEO_LINK_MINUTES. */
async function signedUrl(storagePath: string): Promise<{ url: string; expiresAt: number }> {
  const expiresAt = Date.now() + VIDEO_LINK_MINUTES * 60_000;
  const [url] = await getAdminBucket().file(storagePath).getSignedUrl({ version: "v4", action: "read", expires: expiresAt });
  return { url, expiresAt };
}

async function deleteFile(storagePath: string | undefined) {
  if (!storagePath) return;
  try {
    await getAdminBucket().file(storagePath).delete({ ignoreNotFound: true });
  } catch (error) {
    console.error(`Não foi possível apagar o arquivo ${storagePath}:`, error);
  }
}

const cleanTitle = (title: unknown, fallback: string) =>
  (typeof title === "string" ? title.trim().replace(/\s+/g, " ").slice(0, 80) : "") || fallback;

const cleanDuration = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(24 * 3600, Math.round(value)) : undefined;

/** Miniatura: imagem pública na pasta do vídeo (rental-video-thumbs/{videoId}/…). */
const isThumbPathOf = (videoId: string, path: string) =>
  path.startsWith(`rental-video-thumbs/${videoId}/`) && !path.includes("..") && /^[\w./-]+$/.test(path);

/** Vídeos de um jogo, em ordem (dentro da transação). */
async function gameVideosInTx(tx: Transaction, gameId: string) {
  const snap = await tx.get(videosCol().where("gameId", "==", gameId));
  return snap.docs
    .map((doc) => ({ ref: doc.ref, id: doc.id, data: doc.data() as RentalVideo }))
    .sort((a, b) => (a.data.position ?? 9999) - (b.data.position ?? 9999) || a.data.uploadedAt - b.data.uploadedAt);
}

/** Selo do jogo: quantos vídeos tem (o catálogo e o pedido leem daqui). */
function writeGameCount(tx: Transaction, gameId: string, count: number) {
  tx.update(gamesCol().doc(gameId), {
    videoCount: count,
    hasVideo: count > 0,
    videoId: FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

/**
 * Resumo público dos vídeos do jogo (títulos, miniaturas, duração, em ordem),
 * para o catálogo e o pedido mostrarem o que vem no pacote. Roda depois de
 * cada mudança; o arquivo e o caminho nunca vão para o jogo.
 */
export async function refreshGameVideos(gameId: string | null | undefined) {
  if (!gameId || !isDocId(gameId)) return;
  try {
    await db().runTransaction(async (tx) => {
      const game = await tx.get(gamesCol().doc(gameId));
      if (!game.exists) return;
      const list = await gameVideosInTx(tx, gameId);
      tx.update(game.ref, {
        videoCount: list.length,
        hasVideo: list.length > 0,
        videoPreview: list.slice(0, 12).map(({ data }) => ({
          title: data.title,
          ...(videoCover(data) ? { thumbnailUrl: videoCover(data) } : {}),
          ...(data.durationSec ? { durationSec: data.durationSec } : {}),
        })),
        videoId: FieldValue.delete(),
      });
    });
  } catch (error) {
    console.error(`Não foi possível atualizar o resumo dos vídeos do jogo ${gameId}:`, error);
  }
}

/**
 * Admin enviou o arquivo (direto para o Storage): confere que ele existe, é
 * vídeo e cabe no limite, e cria o vídeo na Galeria — no fim da lista do jogo,
 * se veio jogo.
 */
export async function createVideo(
  input: {
    videoId: string;
    storagePath: string;
    fileName: string;
    title?: string;
    gameId?: string | null;
    durationSec?: unknown;
    thumbnailUrl?: string;
    thumbnailPath?: string;
    frameUrl?: string;
    framePath?: string;
    category?: unknown;
  },
  adminUid: string,
) {
  const { videoId, storagePath } = input;
  if (!isDocId(videoId) || !isVideoPathOf(videoId, storagePath)) throw badBody();
  if (input.gameId && !isDocId(input.gameId)) throw badBody();
  if (input.thumbnailPath && !isThumbPathOf(videoId, input.thumbnailPath)) throw badBody();
  if (input.framePath && !isThumbPathOf(videoId, input.framePath)) throw badBody();
  const meta = (
    await getAdminBucket()
      .file(storagePath)
      .getMetadata()
      .catch(() => null)
  )?.[0];
  if (!meta) throw new ApiError(400, "file_missing", "O envio do vídeo não terminou. Tente de novo.");
  const size = Number(meta.size ?? 0);
  const contentType = String(meta.contentType ?? "");
  if (!VIDEO_TYPES.includes(contentType) || size <= 0 || size > VIDEO_MAX_BYTES) {
    await deleteFile(storagePath);
    throw new ApiError(400, "invalid_file", "Use um vídeo MP4, WebM ou MOV de até 500 MB.");
  }
  const fileName = input.fileName.slice(0, 120) || "video";
  const durationSec = cleanDuration(input.durationSec);
  const category = input.gameId ? null : cleanCategory(input.category);
  await db().runTransaction(async (tx) => {
    const existing = await tx.get(videosCol().doc(videoId));
    if (existing.exists) throw new ApiError(409, "video_exists", "Este vídeo já foi registrado.");
    let position: number | undefined;
    if (input.gameId) {
      const game = await tx.get(gamesCol().doc(input.gameId));
      if (!game.exists) throw new ApiError(404, "game_not_found", "Jogo não encontrado.");
      const list = await gameVideosInTx(tx, input.gameId);
      position = list.length + 1;
      writeGameCount(tx, input.gameId, list.length + 1);
    }
    const video: RentalVideo = {
      title: cleanTitle(input.title, fileName.replace(/\.[^.]+$/, "")),
      gameId: input.gameId ?? null,
      storagePath,
      contentType,
      size,
      fileName,
      uploadedAt: Date.now(),
      uploadedBy: adminUid,
      views: 0,
      ...(durationSec ? { durationSec } : {}),
      ...(position ? { position } : {}),
      ...(category ? { category } : {}),
      ...(input.thumbnailUrl && input.thumbnailPath ? { thumbnailUrl: input.thumbnailUrl, thumbnailPath: input.thumbnailPath } : {}),
      ...(input.frameUrl && input.framePath ? { frameUrl: input.frameUrl, framePath: input.framePath } : {}),
    };
    tx.set(videosCol().doc(videoId), video);
  });
  await refreshGameVideos(input.gameId);
  return { videoId };
}

/**
 * Admin: põe o vídeo num jogo (no fim da lista dele) ou tira de jogo (null:
 * fica em "Outros vídeos"). Recalcula a contagem dos dois jogos.
 */
export async function moveVideo(videoId: string, gameId: string | null) {
  if (!isDocId(videoId) || (gameId !== null && !isDocId(gameId))) throw badBody();
  let previous: string | null = null;
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(videosCol().doc(videoId));
    if (!snap.exists) throw notFound();
    const from = (snap.data() as RentalVideo).gameId ?? null;
    previous = from;
    if (from === gameId) return;
    const target = gameId ? await tx.get(gamesCol().doc(gameId)) : null;
    if (gameId && !target?.exists) throw new ApiError(404, "game_not_found", "Jogo não encontrado.");
    const fromList = from ? await gameVideosInTx(tx, from) : [];
    const fromGame = from ? await tx.get(gamesCol().doc(from)) : null;
    const toList = gameId ? await gameVideosInTx(tx, gameId) : [];
    // ---- escritas ----
    tx.update(snap.ref, { gameId, ...(gameId ? { position: toList.length + 1 } : { position: FieldValue.delete() }) });
    if (from && fromGame?.exists) {
      const rest = fromList.filter((item) => item.id !== videoId);
      rest.forEach((item, i) => item.data.position !== i + 1 && tx.update(item.ref, { position: i + 1 }));
      writeGameCount(tx, from, rest.length);
    }
    if (gameId) writeGameCount(tx, gameId, toList.length + 1);
  });
  await Promise.all([refreshGameVideos(previous), refreshGameVideos(gameId)]);
  return { ok: true as const };
}

/** Admin: nova ordem dos vídeos de um jogo (os ids na ordem em que o cliente vê). */
export async function reorderVideos(gameId: string, ids: unknown) {
  if (!isDocId(gameId) || !Array.isArray(ids) || !ids.every((id) => typeof id === "string")) throw badBody();
  await db().runTransaction(async (tx) => {
    const list = await gameVideosInTx(tx, gameId);
    const order = new Map((ids as string[]).map((id, i) => [id, i]));
    const sorted = [...list].sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
    sorted.forEach((item, i) => item.data.position !== i + 1 && tx.update(item.ref, { position: i + 1 }));
  });
  await refreshGameVideos(gameId);
  return { ok: true as const };
}

/** Admin: título e/ou miniatura do vídeo. */
export async function updateVideo(
  videoId: string,
  patch: { title?: unknown; thumbnailUrl?: unknown; thumbnailPath?: unknown; category?: unknown; helpGuides?: unknown },
) {
  if (!isDocId(videoId)) throw badBody();
  const ref = videosCol().doc(videoId);
  const snap = await ref.get();
  if (!snap.exists) throw notFound();
  const video = snap.data() as RentalVideo;
  const update: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const name = cleanTitle(patch.title, "");
    if (!name) throw new ApiError(400, "invalid_title", "Escreva um título para o vídeo.");
    update.title = name;
  }
  if (patch.category !== undefined) {
    const category = cleanCategory(patch.category);
    update.category = category ?? FieldValue.delete();
  }
  if (patch.helpGuides !== undefined) {
    const guides = cleanHelpGuides(patch.helpGuides);
    if (!guides) throw badBody();
    update.helpGuides = guides.length ? guides : FieldValue.delete();
  }
  if (patch.thumbnailPath !== undefined) {
    if (patch.thumbnailPath === null) {
      update.thumbnailUrl = FieldValue.delete();
      update.thumbnailPath = FieldValue.delete();
    } else if (typeof patch.thumbnailPath === "string" && typeof patch.thumbnailUrl === "string" && isThumbPathOf(videoId, patch.thumbnailPath)) {
      update.thumbnailUrl = patch.thumbnailUrl;
      update.thumbnailPath = patch.thumbnailPath;
    } else {
      throw badBody();
    }
  }
  if (Object.keys(update).length === 0) return { ok: true as const };
  await ref.update(update);
  if (patch.thumbnailPath !== undefined && video.thumbnailPath && video.thumbnailPath !== patch.thumbnailPath) {
    await deleteFile(video.thumbnailPath);
  }
  await refreshGameVideos(video.gameId);
  return { ok: true as const };
}

/** Admin: apaga o vídeo de vez (arquivo, miniatura e links especiais dele). */
export async function deleteVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  let removed: RentalVideo | null = null;
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(videosCol().doc(videoId));
    if (!snap.exists) return;
    const video = snap.data() as RentalVideo;
    removed = video;
    const list = video.gameId ? await gameVideosInTx(tx, video.gameId) : [];
    const game = video.gameId ? await tx.get(gamesCol().doc(video.gameId)) : null;
    tx.delete(snap.ref);
    if (video.gameId && game?.exists) {
      const rest = list.filter((item) => item.id !== videoId);
      rest.forEach((item, i) => item.data.position !== i + 1 && tx.update(item.ref, { position: i + 1 }));
      writeGameCount(tx, video.gameId, rest.length);
    }
  });
  const video = removed as RentalVideo | null;
  if (video) {
    await deleteFile(video.storagePath);
    await deleteFile(video.thumbnailPath);
    await deleteFile(video.framePath);
    await refreshGameVideos(video.gameId);
  }
  const shares = await db().collection("videoShareLinks").where("videoId", "==", videoId).get();
  if (!shares.empty) {
    const batch = db().batch();
    shares.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  return { ok: true as const };
}

/** Admin, ao excluir um jogo: os vídeos dele vão para "Outros vídeos" ou são apagados. */
export async function detachGameVideos(gameId: string, mode: "keep" | "delete") {
  if (!isDocId(gameId)) throw badBody();
  const snap = await videosCol().where("gameId", "==", gameId).get();
  if (mode === "delete") {
    for (const doc of snap.docs) await deleteVideo(doc.id);
  } else {
    for (const doc of snap.docs) await moveVideo(doc.id, null);
  }
  return { count: snap.size };
}

/** Admin: link para conferir o vídeo (não conta visualização). */
export async function previewVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  const snap = await videosCol().doc(videoId).get();
  if (!snap.exists) throw notFound();
  return signedUrl((snap.data() as RentalVideo).storagePath);
}

export type PlaylistItem = { id: string; title: string; durationSec?: number; thumbnailUrl?: string; url?: string };

export type WatchResult = {
  state: VideoState | "no_video";
  gameName: string;
  dueDate: string;
  rentalStatus: RentalType["status"];
  /** Vídeos do jogo (sem `url` quando não pode assistir: só títulos e miniaturas). */
  videos: PlaylistItem[];
  /** Preço para comprar depois (estado "buy"). */
  price?: number;
  /** Até quando o link do arquivo vale (estado "watch"). */
  expiresAt?: number;
  /** Compra em andamento (Pix gerado, esperando). */
  pendingPurchaseId?: string;
};

async function loadRentalSettings(): Promise<RentalSettingsType> {
  const snap = await db().collection("rental-config").doc("settings").get();
  return mergeRentalSettings(snap.exists ? (snap.data() as Partial<RentalSettingsType>) : undefined);
}

/**
 * Página dos vídeos de um aluguel: confere o código do link (ou a conta dona,
 * ou admin) e mostra os vídeos do jogo — com o arquivo só para quem tem direito.
 * Link errado ou aluguel inexistente: a mesma resposta (não revela se existe).
 */
export async function watchVideo(
  rentalId: string,
  token: string | undefined,
  uid: string | null,
  /** Só renovando os links (a página ficou aberta): não conta outra visualização. */
  refresh = false,
): Promise<WatchResult> {
  const invalid = new ApiError(404, "invalid_link", "Link inválido. Confira se copiou o link inteiro do e-mail.");
  if (!isDocId(rentalId)) throw invalid;
  const snap = await db().collection("rentals").doc(rentalId).get();
  if (!snap.exists) throw invalid;
  const rental = snap.data() as RentalType;

  const owner = !!uid && rental.customerUid === uid;
  const staff = !!uid && !owner && (await isAdminUid(uid));
  if (!sameToken(token, rental.videoToken) && !owner && !staff) throw invalid;

  const [gameSnap, listSnap, settings] = await Promise.all([
    isDocId(rental.gameId) ? gamesCol().doc(rental.gameId).get() : null,
    isDocId(rental.gameId) ? videosCol().where("gameId", "==", rental.gameId).get() : null,
    loadRentalSettings(),
  ]);
  const base = { gameName: rental.gameName, dueDate: rental.dueDate, rentalStatus: rental.status };
  const docs = (listSnap?.docs ?? [])
    .map((doc) => ({ id: doc.id, data: doc.data() as RentalVideo }))
    .sort((a, b) => (a.data.position ?? 9999) - (b.data.position ?? 9999) || a.data.uploadedAt - b.data.uploadedAt);
  const items: PlaylistItem[] = docs.map(({ id, data }) => ({
    id,
    title: data.title,
    ...(data.durationSec ? { durationSec: data.durationSec } : {}),
    ...(videoCover(data) ? { thumbnailUrl: videoCover(data) } : {}),
  }));
  if (docs.length === 0) return { state: "no_video", ...base, videos: [] };

  const current = packPrice(gameSnap?.exists ? (gameSnap.data() as RentalGameType) : {}, settings);
  const state: VideoState = staff ? "watch" : videoState(rental, settings, current);

  if (state !== "watch") {
    const pending =
      state === "buy"
        ? await db()
            .collection("videoPurchases")
            .where("rentalId", "==", rentalId)
            .where("status", "==", "pending")
            .limit(1)
            .get()
        : null;
    return {
      state,
      ...base,
      videos: items,
      ...(state === "buy" || state === "locked" ? { price: laterPrice(rental, current) } : {}),
      ...(pending && !pending.empty ? { pendingPurchaseId: pending.docs[0].id } : {}),
    };
  }

  const links = await Promise.all(docs.map(({ data }) => signedUrl(data.storagePath)));
  if (!staff && !refresh) {
    // Visualizações: cada abertura da página conta para o primeiro vídeo; os
    // outros contam quando o cliente toca neles (rota de contagem)
    await videosCol()
      .doc(docs[0].id)
      .update({ views: FieldValue.increment(1), lastViewedAt: Date.now() })
      .catch(() => undefined);
  }
  return {
    state,
    ...base,
    videos: items.map((item, i) => ({ ...item, url: links[i].url })),
    expiresAt: Math.min(...links.map((l) => l.expiresAt)),
  };
}

/** Cliente tocou num vídeo da lista: conta a visualização (só se o aluguel tem direito; a equipe conferindo não conta). */
export async function countVideoView(rentalId: string, token: string | undefined, uid: string | null, videoId: string) {
  const result = await watchVideo(rentalId, token, uid, true);
  if (result.state !== "watch" || !result.videos.some((v) => v.id === videoId)) return { ok: true as const };
  if (uid && (await isAdminUid(uid))) return { ok: true as const };
  await videosCol().doc(videoId).update({ views: FieldValue.increment(1), lastViewedAt: Date.now() }).catch(() => undefined);
  return { ok: true as const };
}

/**
 * Link da página dos vídeos de cada aluguel (para o e-mail), na mesma ordem;
 * só para quem tem os vídeos incluídos. undefined para os outros.
 */
export async function videoLinksFor(
  list: { rentalId: string; gameId: string; videoToken?: string; entitled?: boolean }[],
): Promise<(string | undefined)[]> {
  try {
    const gameIds = [...new Set(list.map((item) => item.gameId).filter(isDocId))];
    if (gameIds.length === 0) return list.map(() => undefined);
    const snaps = await db().getAll(...gameIds.map((id) => gamesCol().doc(id)));
    const withVideo = new Set(
      snaps
        .filter((snap) => snap.exists && ((snap.get("videoCount") ?? 0) > 0 || snap.get("hasVideo") === true))
        .map((snap) => snap.id),
    );
    const base = siteUrl();
    return list.map((item) =>
      item.videoToken && item.entitled !== false && withVideo.has(item.gameId)
        ? `${base}${videoPagePath(item.rentalId, item.videoToken)}`
        : undefined,
    );
  } catch (error) {
    console.error("Não foi possível montar os links dos vídeos:", error);
    return list.map(() => undefined);
  }
}

// ── Link especial: um vídeo da Galeria para alguém, por tempo limitado ──

const sharesCol = () => db().collection("videoShareLinks");

/** Admin: cria o link (o id, longo e aleatório, é o segredo da página /v/{id}). */
export async function createShareLink(videoId: string, durationMs: unknown, label: unknown, adminUid: string) {
  if (!isDocId(videoId) || !validShareMs(durationMs)) throw badBody();
  if (!(await videosCol().doc(videoId).get()).exists) throw notFound();
  const id = newVideoToken();
  const now = Date.now();
  const link: VideoShareLink = {
    videoId,
    ...(typeof label === "string" && label.trim() ? { label: label.trim().slice(0, 60) } : {}),
    createdAt: now,
    createdBy: adminUid,
    expiresAt: now + durationMs,
    views: 0,
  };
  await sharesCol().doc(id).set(link);
  return { id, expiresAt: link.expiresAt };
}

/** Admin: desliga o link na hora. */
export async function revokeShareLink(linkId: string) {
  if (!isDocId(linkId)) throw badBody();
  const ref = sharesCol().doc(linkId);
  if (!(await ref.get()).exists) throw new ApiError(404, "link_not_found", "Link não encontrado.");
  await ref.update({ revoked: true });
  return { ok: true as const };
}

export type SharedWatchResult =
  | { state: "ok"; url: string; expiresAt: number; linkExpiresAt: number; title: string }
  | { state: "expired" | "revoked" | "no_video" };

/** Página /v/{id}: confere o link e entrega o arquivo por um tempo que não passa do fim do link. */
export async function watchShared(linkId: string, refresh = false): Promise<SharedWatchResult> {
  const invalid = new ApiError(404, "invalid_link", "Link inválido. Confira se copiou o link inteiro.");
  if (!isDocId(linkId) || linkId.length < 20) throw invalid;
  const snap = await sharesCol().doc(linkId).get();
  if (!snap.exists) throw invalid;
  const link = snap.data() as VideoShareLink;
  const now = Date.now();
  const state = shareState(link, now);
  if (state !== "active") return { state };
  const videoSnap = await videosCol().doc(link.videoId).get();
  if (!videoSnap.exists) return { state: "no_video" };
  const video = videoSnap.data() as RentalVideo;
  const expiresAt = fileLinkExpiry(now, link.expiresAt);
  const [url] = await getAdminBucket().file(video.storagePath).getSignedUrl({ version: "v4", action: "read", expires: expiresAt });
  if (!refresh) await snap.ref.update({ views: FieldValue.increment(1), lastViewedAt: now }).catch(() => undefined);
  return { state: "ok", url, expiresAt, linkExpiresAt: link.expiresAt, title: video.title };
}

/** Admin: renomeia uma categoria dos vídeos sem jogo (todos os vídeos dela). Vazio = tira a categoria. */
export async function renameVideoCategory(from: unknown, to: unknown) {
  const source = cleanCategory(from);
  if (!source) throw badBody();
  const target = cleanCategory(to);
  const snap = await videosCol().where("category", "==", source).get();
  const batch = db().batch();
  for (const doc of snap.docs) batch.update(doc.ref, { category: target ?? FieldValue.delete() });
  if (!snap.empty) await batch.commit();
  return { count: snap.size };
}

/** Vídeos ligados a guias da Ajuda (para qualquer admin ver na Ajuda). */
export async function listHelpVideos(): Promise<{ videos: HelpVideo[] }> {
  // A Galeria é pequena: lê tudo e filtra aqui (sem depender de índice)
  const snap = await videosCol().get();
  const videos = snap.docs
    .map((doc) => {
      const video = doc.data() as RentalVideo;
      const guides = cleanHelpGuides(video.helpGuides) ?? [];
      const cover = videoCover(video);
      return {
        id: doc.id,
        title: video.title,
        guides,
        ...(video.durationSec ? { durationSec: video.durationSec } : {}),
        ...(cover ? { cover } : {}),
      };
    })
    .filter((video) => video.guides.length > 0)
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  return { videos };
}

/** Link temporário de um vídeo da Ajuda: só de vídeo ligado a algum guia. */
export async function watchHelpVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  const snap = await videosCol().doc(videoId).get();
  if (!snap.exists) throw notFound();
  const video = snap.data() as RentalVideo;
  if (!(cleanHelpGuides(video.helpGuides) ?? []).length) throw notFound();
  return signedUrl(video.storagePath);
}
