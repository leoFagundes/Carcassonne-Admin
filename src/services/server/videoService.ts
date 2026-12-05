import "server-only";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import type { RentalType, RentalVideo, VideoShareLink } from "@/types";
import {
  VIDEO_LINK_MINUTES,
  VIDEO_MAX_BYTES,
  VIDEO_TYPES,
  fileLinkExpiry,
  isVideoPathOf,
  newVideoToken,
  sameToken,
  shareState,
  validShareMs,
  videoAccess,
  videoPagePath,
} from "@/rental/videos";
import { siteUrl } from "./accountEmails";
import { ApiError, isAdminUid, isDocId } from "./apiHelpers";
import { getAdminBucket, getAdminDb } from "./firebaseAdmin";

// Galeria de vídeos do aluguel (rentalVideos/{id}). Cada vídeo é avulso ou
// ligado a um jogo (no máximo um vídeo por jogo e um jogo por vídeo). O
// arquivo fica trancado no Storage; só daqui sai um link temporário, e só
// para quem está com o jogo alugado (ou admin).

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
    console.error(`Não foi possível apagar o vídeo ${storagePath}:`, error);
  }
}

const cleanTitle = (title: unknown, fallback: string) =>
  (typeof title === "string" ? title.trim().replace(/\s+/g, " ").slice(0, 80) : "") || fallback;

/**
 * Liga `videoId` ao jogo (ou desliga, com null), dentro da transação. Mantém
 * 1 para 1: o vídeo antigo do jogo fica avulso, e o jogo que tinha este vídeo
 * fica sem. Todas as leituras antes das escritas (regra do Firestore).
 */
async function linkInTx(tx: Transaction, videoId: string | null, gameId: string, video?: RentalVideo) {
  const gameRef = gamesCol().doc(gameId);
  const gameSnap = await tx.get(gameRef);
  if (!gameSnap.exists) throw new ApiError(404, "game_not_found", "Jogo não encontrado.");
  const previousId = gameSnap.get("videoId") as string | undefined;
  const current = videoId && !video ? await tx.get(videosCol().doc(videoId)) : null;
  if (videoId && current && !current.exists) throw notFound();
  const otherGameId = videoId ? ((video ?? (current?.data() as RentalVideo))?.gameId ?? null) : null;
  const otherGame = otherGameId && otherGameId !== gameId ? await tx.get(gamesCol().doc(otherGameId)) : null;

  if (previousId && previousId !== videoId) tx.set(videosCol().doc(previousId), { gameId: null }, { merge: true });
  if (otherGame?.exists) {
    tx.update(otherGame.ref, { hasVideo: false, videoId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
  }
  if (videoId) {
    if (!video) tx.update(videosCol().doc(videoId), { gameId });
    tx.update(gameRef, { hasVideo: true, videoId, updatedAt: FieldValue.serverTimestamp() });
  } else {
    tx.update(gameRef, { hasVideo: false, videoId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
  }
}

/**
 * Admin enviou o arquivo (direto para o Storage): confere que ele existe, é
 * vídeo e cabe no limite, e cria o vídeo na Galeria — ligado ao jogo, se veio.
 */
export async function createVideo(
  input: { videoId: string; storagePath: string; fileName: string; title?: string; gameId?: string | null },
  adminUid: string,
) {
  const { videoId, storagePath } = input;
  if (!isDocId(videoId) || !isVideoPathOf(videoId, storagePath)) throw badBody();
  if (input.gameId && !isDocId(input.gameId)) throw badBody();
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
  };
  await db().runTransaction(async (tx) => {
    const existing = await tx.get(videosCol().doc(videoId));
    if (existing.exists) throw new ApiError(409, "video_exists", "Este vídeo já foi registrado.");
    if (input.gameId) await linkInTx(tx, videoId, input.gameId, video);
    tx.set(videosCol().doc(videoId), video);
  });
  return { videoId };
}

/** Admin: liga um vídeo da Galeria ao jogo (null = o jogo fica sem vídeo; o vídeo continua na Galeria). */
export async function linkVideo(videoId: string | null, gameId: string) {
  if (!isDocId(gameId) || (videoId !== null && !isDocId(videoId))) throw badBody();
  await db().runTransaction((tx) => linkInTx(tx, videoId, gameId));
  return { ok: true as const };
}

/** Admin: desliga o vídeo do jogo em que está (ele fica avulso na Galeria). */
export async function unlinkVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(videosCol().doc(videoId));
    if (!snap.exists) throw notFound();
    const gameId = (snap.data() as RentalVideo).gameId;
    const gameSnap = gameId ? await tx.get(gamesCol().doc(gameId)) : null;
    tx.update(snap.ref, { gameId: null });
    if (gameSnap?.exists && gameSnap.get("videoId") === videoId) {
      tx.update(gameSnap.ref, { hasVideo: false, videoId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    }
  });
  return { ok: true as const };
}

/** Admin: novo título do vídeo (aparece na Galeria e no cadastro do jogo). */
export async function renameVideo(videoId: string, title: unknown) {
  if (!isDocId(videoId)) throw badBody();
  const name = cleanTitle(title, "");
  if (!name) throw new ApiError(400, "invalid_title", "Escreva um título para o vídeo.");
  const ref = videosCol().doc(videoId);
  if (!(await ref.get()).exists) throw notFound();
  await ref.update({ title: name });
  return { ok: true as const };
}

/** Admin: apaga o vídeo de vez (o jogo ligado fica sem vídeo; o arquivo sai do Storage). */
export async function deleteVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  let storagePath: string | undefined;
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(videosCol().doc(videoId));
    if (!snap.exists) return;
    const video = snap.data() as RentalVideo;
    storagePath = video.storagePath;
    const gameSnap = video.gameId ? await tx.get(gamesCol().doc(video.gameId)) : null;
    if (gameSnap?.exists && gameSnap.get("videoId") === videoId) {
      tx.update(gameSnap.ref, { hasVideo: false, videoId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    }
    tx.delete(snap.ref);
  });
  await deleteFile(storagePath);
  // Links especiais do vídeo saem junto
  const shares = await db().collection("videoShareLinks").where("videoId", "==", videoId).get();
  if (!shares.empty) {
    const batch = db().batch();
    shares.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  return { ok: true as const };
}

/** Admin: link para conferir o vídeo (não conta visualização). */
export async function previewVideo(videoId: string) {
  if (!isDocId(videoId)) throw badBody();
  const snap = await videosCol().doc(videoId).get();
  if (!snap.exists) throw notFound();
  return signedUrl((snap.data() as RentalVideo).storagePath);
}

export type WatchResult =
  | { state: "ok"; url: string; expiresAt: number; gameName: string; dueDate: string; status: RentalType["status"] }
  | { state: "not_yet" | "ended" | "no_video"; gameName: string };

/**
 * Cliente (pelo link do aluguel) ou admin: confere o código do link (ou a
 * conta dona do aluguel) e a situação do aluguel, e entrega o link temporário
 * do vídeo ligado ao jogo agora. Link errado ou aluguel inexistente: a mesma
 * resposta (não revela se existe).
 */
export async function watchVideo(
  rentalId: string,
  token: string | undefined,
  uid: string | null,
  /** Só renovando o link (a página ficou aberta): não conta outra visualização. */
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

  const gameName = rental.gameName;
  const access = staff ? "active" : videoAccess(rental);
  if (access !== "active") return { state: access, gameName };

  const gameSnap = isDocId(rental.gameId) ? await gamesCol().doc(rental.gameId).get() : null;
  const videoId = gameSnap?.exists ? (gameSnap.get("videoId") as string | undefined) : undefined;
  const videoSnap = videoId && isDocId(videoId) ? await videosCol().doc(videoId).get() : null;
  if (!videoSnap?.exists) return { state: "no_video", gameName };
  const link = await signedUrl((videoSnap.data() as RentalVideo).storagePath);
  if (!staff && !refresh) {
    // Contagem de visualizações (cada abertura da página do cliente)
    await videoSnap.ref.update({ views: FieldValue.increment(1), lastViewedAt: Date.now() }).catch(() => undefined);
  }
  return { state: "ok", ...link, gameName, dueDate: rental.dueDate, status: rental.status };
}

/**
 * Link da página do vídeo de cada aluguel (para o e-mail), na mesma ordem;
 * undefined para jogo sem vídeo ou aluguel antigo sem código. Falha → nenhum.
 */
export async function videoLinksFor(
  list: { rentalId: string; gameId: string; videoToken?: string }[],
): Promise<(string | undefined)[]> {
  try {
    const gameIds = [...new Set(list.map((item) => item.gameId).filter(isDocId))];
    if (gameIds.length === 0) return list.map(() => undefined);
    const snaps = await db().getAll(...gameIds.map((id) => gamesCol().doc(id)));
    const withVideo = new Set(snaps.filter((snap) => snap.exists && snap.get("hasVideo") === true).map((snap) => snap.id));
    const base = siteUrl();
    return list.map((item) =>
      item.videoToken && withVideo.has(item.gameId) ? `${base}${videoPagePath(item.rentalId, item.videoToken)}` : undefined,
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
