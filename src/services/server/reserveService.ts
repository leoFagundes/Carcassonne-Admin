import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";
import { sendReserveCanceledEmail, type CanceledEmailResult } from "./reserveEmails";
import { ApiError, isDocId } from "./apiHelpers";
import { todaySP } from "@/rental/dates";
import { generateReserveCode, normalizeReserveCode } from "@/utils/utilFunctions";
import {
  contactMatches,
  occupancyByDay,
  reserveDateKey,
  sortUpcoming,
  toContactReserve,
  toPublicReserve,
  MAX_DEVICE_RESERVES,
  type ContactReserve,
  type PublicReserve,
} from "@/reserves/publicReserve";

/**
 * Tudo o que o site (sem login) faz com reservas passa por aqui: o navegador
 * do cliente não lê mais a coleção `reserves` direto (ela tinha nome, e-mail e
 * telefone de todo mundo). Só saem os campos de PublicReserve.
 */

const reserves = () => getAdminDb().collection("reserves");

/** Reservas do ano atual em diante (o resto é filtrado pela data de verdade). */
async function fromThisYear() {
  const year = todaySP().slice(0, 4);
  const snap = await reserves().where("bookingDate.year", ">=", year).get();
  return snap.docs;
}

/** Pessoas confirmadas por dia, de hoje em diante (para o calendário da reserva). */
export async function dayOccupancy(): Promise<Record<string, number>> {
  const docs = await fromThisYear();
  return occupancyByDay(
    docs.map((d) => d.data()),
    todaySP(),
  );
}

/** Código novo, sem colidir com nenhum existente. */
export async function newReserveCode(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = generateReserveCode();
    const snap = await reserves().where("code", "==", code).limit(1).get();
    if (snap.empty) return code;
  }
  throw new ApiError(503, "code_unavailable", "Não foi possível gerar o código agora. Tente de novo.");
}

/** Códigos novos são minúsculos; os antigos maiúsculos (alguns com "#"). */
async function docByCode(rawCode: unknown) {
  const normalized = typeof rawCode === "string" ? normalizeReserveCode(rawCode) : "";
  if (normalized.length < 6 || normalized.length > 12) return null;
  const variants = [...new Set([normalized, normalized.toUpperCase(), `#${normalized}`, `#${normalized.toUpperCase()}`])];
  const snap = await reserves().where("code", "in", variants).limit(1).get();
  return snap.empty ? null : snap.docs[0];
}

export async function reserveByCode(code: unknown): Promise<PublicReserve | null> {
  const doc = await docByCode(code);
  return doc ? toPublicReserve(doc.id, doc.data()) : null;
}

/**
 * O cliente cancela pelo código (o mesmo que já valia em /cancelreserve).
 * Só muda a situação e quem/quando/por quê; reserva já cancelada fica igual.
 */
export async function cancelByCode(code: unknown, reason: unknown): Promise<PublicReserve> {
  const doc = await docByCode(code);
  if (!doc) throw new ApiError(404, "not_found", "Nenhuma reserva encontrada com esse código.");
  const db = getAdminDb();
  const result = await db.runTransaction(async (tx) => {
    const fresh = await tx.get(doc.ref);
    const data = fresh.data();
    if (!fresh.exists || !data) throw new ApiError(404, "not_found", "Nenhuma reserva encontrada com esse código.");
    if (data.status === "canceled") return { ...data, already: true };
    const canceledReason = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
    const patch = {
      status: "canceled",
      canceledAt: new Date().toISOString(),
      canceledBy: "user",
      ...(canceledReason ? { canceledReason } : {}),
    };
    tx.update(doc.ref, patch);
    return { ...data, ...patch, already: false };
  });
  if (result.already) throw new ApiError(409, "already_canceled", "Essa reserva já está cancelada.", { reserve: toPublicReserve(doc.id, result) });
  const view = toPublicReserve(doc.id, result);
  if (!view) throw new ApiError(500, "internal", "Erro interno do servidor.");
  // Confirmação por e-mail (Configurações → E-mails → "Reserva cancelada").
  // Falha no envio não desfaz o cancelamento: só fica no log.
  try {
    await sendReserveCanceledEmail(result);
  } catch (error) {
    console.error("Erro ao enviar o e-mail de reserva cancelada:", error);
  }
  return view;
}

/**
 * Admin cancelou em Reservas (a escrita é feita pelo próprio admin, com as
 * regras do banco): avisa o cliente por e-mail. Uma vez por cancelamento:
 * `cancelEmailFor` guarda o canceledAt já avisado, então clicar de novo, ou
 * cancelar, confirmar e cancelar outra vez, nunca manda dois e-mails do mesmo.
 */
export async function notifyAdminCancel(id: unknown): Promise<CanceledEmailResult | { sent: false; skipped: "already" }> {
  if (!isDocId(id)) throw new ApiError(400, "invalid_body", "Reserva inválida.");
  const ref = reserves().doc(id);
  const claim = await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    if (!snap.exists || !data) throw new ApiError(404, "not_found", "Reserva não encontrada.");
    if (data.status !== "canceled" || data.canceledBy !== "admin" || typeof data.canceledAt !== "string") {
      throw new ApiError(409, "not_canceled", "A reserva não está cancelada pela equipe.");
    }
    if (data.cancelEmailFor === data.canceledAt) return null;
    tx.update(ref, { cancelEmailFor: data.canceledAt });
    return data;
  });
  if (!claim) return { sent: false, skipped: "already" };
  try {
    return await sendReserveCanceledEmail(claim);
  } catch (error) {
    console.error("Erro ao enviar o e-mail de reserva cancelada:", error);
    // Libera para uma nova tentativa
    await ref.update({ cancelEmailFor: FieldValue.delete() }).catch(() => {});
    throw new ApiError(502, "send_failed", "A reserva foi cancelada, mas o e-mail ao cliente não saiu.");
  }
}

/** As reservas guardadas no aparelho do cliente (pelos ids), de hoje em diante. */
export async function reservesByIds(ids: unknown): Promise<PublicReserve[]> {
  if (!Array.isArray(ids)) throw new ApiError(400, "invalid_body", "Lista de reservas inválida.");
  const valid = [...new Set(ids.filter(isDocId))].slice(0, MAX_DEVICE_RESERVES);
  if (!valid.length) return [];
  const snaps = await getAdminDb().getAll(...valid.map((id) => reserves().doc(id)));
  const list = snaps.flatMap((s) => {
    const r = s.exists ? toPublicReserve(s.id, s.data()) : null;
    return r ? [r] : [];
  });
  return sortUpcoming(list, todaySP());
}

/**
 * "Consultar minha reserva" de outro aparelho: o e-mail E o telefone precisam
 * bater. Só para ver: volta sem o id e sem o código (cancelar pede o código do e-mail).
 */
export async function reservesByContact(email: unknown, phone: unknown): Promise<ContactReserve[]> {
  if (typeof email !== "string" || typeof phone !== "string" || email.length > 200 || phone.length > 40) {
    throw new ApiError(400, "invalid_body", "Informe o e-mail e o telefone da reserva.");
  }
  const today = todaySP();
  const docs = await fromThisYear();
  const list = docs.flatMap((d) => {
    const data = d.data();
    const date = reserveDateKey(data.bookingDate);
    if (!date || date < today || !contactMatches(data, email, phone)) return [];
    const r = toPublicReserve(d.id, data);
    return r ? [r] : [];
  });
  return sortUpcoming(list, today).slice(0, 20).map(toContactReserve);
}
