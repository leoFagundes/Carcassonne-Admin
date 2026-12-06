import type { RentalType } from "@/types";

/**
 * Vídeo de como jogar: um por jogo, opcional. Quem está com o jogo alugado
 * (da reserva confirmada até a devolução) assiste pelo link do aluguel, sem
 * precisar entrar na conta. O arquivo nunca é público: o servidor confere o
 * aluguel e entrega um link que expira.
 */

/** Pasta do Storage (as regras não deixam ninguém ler direto). */
export const VIDEO_FOLDER = "rental-videos";
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
/** Quanto vale o link temporário do arquivo (a página renova sozinha). */
export const VIDEO_LINK_MINUTES = 60;

export const MAX_CATEGORY = 40;

/** Categoria digitada: espaços limpos, até MAX_CATEGORY; vazia = null (sem categoria). */
export function cleanCategory(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ").slice(0, MAX_CATEGORY);
  return name || null;
}

export type VideoAccess = "active" | "not_yet" | "ended";

/** Pode assistir? Da reserva confirmada (ou retirada) até a devolução; pagamento pendente ainda não. */
/** Imagem do vídeo: a miniatura escolhida à mão ou, sem ela, o quadro do próprio vídeo. */
export const videoCover = (video: { thumbnailUrl?: string; frameUrl?: string }): string | undefined =>
  video.thumbnailUrl || video.frameUrl || undefined;

export function videoAccess(rental: Pick<RentalType, "status">): VideoAccess {
  if (rental.status === "reserved" || rental.status === "picked_up") return "active";
  if (rental.status === "awaiting_payment") return "not_yet";
  return "ended";
}

/** Arquivo aceito para envio? (mensagem para o admin, ou null) */
export function videoFileProblem(file: { type: string; size: number; name: string }): string | null {
  const type = file.type || (/\.mp4$/i.test(file.name) ? "video/mp4" : /\.mov$/i.test(file.name) ? "video/quicktime" : "");
  if (!VIDEO_TYPES.includes(type)) return "Use um vídeo MP4 (o formato que todo celular abre). WebM e MOV também funcionam.";
  if (file.size > VIDEO_MAX_BYTES) return "O vídeo passa de 500 MB. Exporte em 720p (ou 1080p com compressão) e tente de novo.";
  if (file.size === 0) return "O arquivo está vazio.";
  return null;
}

/** Caminho do arquivo de um vídeo da Galeria (uma pasta por vídeo). */
export function videoPath(videoId: string, fileName: string): string {
  const ext = (/\.(mp4|webm|mov)$/i.exec(fileName)?.[1] ?? "mp4").toLowerCase();
  return `${VIDEO_FOLDER}/${videoId}/video.${ext}`;
}

/** O caminho é mesmo deste vídeo? (o servidor não aceita outro arquivo do bucket) */
export const isVideoPathOf = (videoId: string, path: string) =>
  path.startsWith(`${VIDEO_FOLDER}/${videoId}/`) && !path.includes("..") && /^[\w./-]+$/.test(path);

/** Id novo de vídeo (também é o nome da pasta no Storage). */
export const newVideoId = () => `v${Date.now().toString(36)}${newVideoToken().slice(0, 8).toLowerCase()}`;

/** Título sugerido a partir do nome do arquivo ("como-jogar_azul.mp4" → "como jogar azul"). */
export function titleFromFile(fileName: string): string {
  return (
    fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Vídeo"
  );
}

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Código secreto do link do vídeo (32 caracteres, ~185 bits). */
export function newVideoToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join("");
}

/** Compara códigos sem vazar pelo tempo de resposta. */
export function sameToken(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Página do vídeo de um aluguel (o link do e-mail e de Minha conta). */
export const videoPagePath = (rentalId: string, token: string) =>
  `/aluguel/video/${encodeURIComponent(rentalId)}?t=${encodeURIComponent(token)}`;

/** "12,5 MB" */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// ── Link especial (Galeria → Vídeos): um vídeo para alguém, por tempo limitado ──

export const SHARE_DURATIONS = [
  { key: "1h", label: "1 hora", ms: 60 * 60_000 },
  { key: "1d", label: "1 dia", ms: 24 * 60 * 60_000 },
  { key: "3d", label: "3 dias", ms: 3 * 24 * 60 * 60_000 },
  { key: "7d", label: "7 dias", ms: 7 * 24 * 60 * 60_000 },
  { key: "30d", label: "30 dias", ms: 30 * 24 * 60 * 60_000 },
] as const;

/** Prazo máximo de um link especial. */
export const MAX_SHARE_MS = 90 * 24 * 60 * 60_000;
/** Prazo mínimo (evita link que já nasce vencido). */
export const MIN_SHARE_MS = 5 * 60_000;

/** Duração pedida é válida? (entre 5 minutos e 90 dias) */
export const validShareMs = (ms: unknown): ms is number =>
  typeof ms === "number" && Number.isFinite(ms) && ms >= MIN_SHARE_MS && ms <= MAX_SHARE_MS;

export type ShareState = "active" | "expired" | "revoked";

export function shareState(link: { expiresAt: number; revoked?: boolean }, nowMs: number): ShareState {
  if (link.revoked) return "revoked";
  return nowMs < link.expiresAt ? "active" : "expired";
}

/** Página pública do link especial (curta, boa para WhatsApp). */
export const sharePagePath = (linkId: string) => `/v/${encodeURIComponent(linkId)}`;

/** "falta 2 dias" / "faltam 5 h" / "faltam 12 min" */
export function timeLeftLabel(expiresAt: number, nowMs: number): string {
  const left = expiresAt - nowMs;
  if (left <= 0) return "expirado";
  const minutes = Math.ceil(left / 60_000);
  if (minutes < 60) return `${minutes === 1 ? "falta" : "faltam"} ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours === 1 ? "falta" : "faltam"} ${hours} h`;
  const days = Math.floor(hours / 24);
  return `faltam ${days} dias`;
}

/** Quanto vale o link do arquivo: 1 hora, ou menos se o link especial vence antes. */
export const fileLinkExpiry = (nowMs: number, shareExpiresAt?: number) =>
  Math.min(nowMs + VIDEO_LINK_MINUTES * 60_000, shareExpiresAt ?? Infinity);
