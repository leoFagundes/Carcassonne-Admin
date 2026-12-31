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
import { pastTodayLimit, sameReserveRequest, sanitizeNewReserve } from "@/reserves/newReserve";
import { applyClientEdit, clientEditView, type ClientEditInput, type DeviceReserveView, type EditableReserve } from "@/reserves/clientEdit";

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

/**
 * Reserva nova feita pelo site. O servidor grava (antes o navegador gravava
 * direto no banco, e em alguns iPhones e no navegador do Instagram a conexão
 * com o banco trava sem dar erro). Mandar o mesmo pedido de novo, com o mesmo
 * código, devolve a reserva já gravada em vez de criar outra.
 */
export async function createReserve(body: unknown): Promise<{ id: string; code: string }> {
  const parsed = sanitizeNewReserve(body);
  if (!parsed.ok) throw new ApiError(400, "invalid_body", parsed.message);
  const reserve = parsed.reserve;

  const configSnap = await getAdminDb().collection("general-configs").limit(1).get();
  const hoursToClose = configSnap.docs[0]?.data()?.hoursToCloseReserve;
  if (pastTodayLimit(reserve.bookingDate, typeof hoursToClose === "number" ? hoursToClose : undefined)) {
    throw new ApiError(409, "too_late", "O horário limite para reservar hoje já passou.");
  }

  let code = reserve.code;
  if (code) {
    const same = await reserves().where("code", "==", code).limit(1).get();
    if (!same.empty) {
      const existing = same.docs[0];
      if (sameReserveRequest(existing.data(), reserve)) return { id: existing.id, code };
      code = "";
    }
  }
  if (!code) code = await newReserveCode();

  const ref = await reserves().add({ ...reserve, code, createdAt: FieldValue.serverTimestamp() });
  return { id: ref.id, code };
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

/** As reservas guardadas no aparelho do cliente (pelos ids), de hoje em diante, e se dá para alterar cada uma. */
export async function reservesByIds(ids: unknown): Promise<DeviceReserveView[]> {
  if (!Array.isArray(ids)) throw new ApiError(400, "invalid_body", "Lista de reservas inválida.");
  const valid = [...new Set(ids.filter(isDocId))].slice(0, MAX_DEVICE_RESERVES);
  if (!valid.length) return [];
  const today = todaySP();
  const [snaps, configs] = await Promise.all([getAdminDb().getAll(...valid.map((id) => reserves().doc(id))), generalConfigs()]);
  const list = snaps.flatMap((s) => {
    const data = s.data();
    const r = data ? toPublicReserve(s.id, data) : null;
    return r ? [{ ...r, editable: !!clientEditView(data!, configs, today, new Date()) }] : [];
  });
  return sortUpcoming(list, today);
}

/** Configurações gerais (o documento único de general-configs). */
async function generalConfigs(): Promise<Record<string, unknown> | null> {
  const snap = await getAdminDb().collection("general-configs").limit(1).get();
  return snap.docs[0]?.data() ?? null;
}

function checkContact(email: unknown, phone: unknown): asserts email is string {
  if (typeof email !== "string" || typeof phone !== "string" || email.length > 200 || phone.length > 40) {
    throw new ApiError(400, "invalid_body", "Informe o e-mail e o telefone da reserva.");
  }
}

/** Pessoas das outras reservas confirmadas do mesmo dia, a partir das reservas do ano. */
function othersPeople(docs: FirebaseFirestore.QueryDocumentSnapshot[], date: string, exceptId: string): number {
  return docs.reduce((total, d) => {
    if (d.id === exceptId) return total;
    const r = d.data();
    if (r.status !== "confirmed" || reserveDateKey(r.bookingDate) !== date) return total;
    return total + (Number(r.adults) || 0) + (Number(r.childs) || 0);
  }, 0);
}

/**
 * Consulta de outro aparelho pelo e-mail E telefone (os dois precisam bater):
 * só para ver. Volta sem o id e sem o código, que é o que altera e cancela.
 */
export async function reservesByContact(email: unknown, phone: unknown): Promise<ContactReserve[]> {
  checkContact(email, phone);
  const list = (await fromThisYear()).flatMap((d) => {
    const data = d.data();
    const r = contactMatches(data, email, phone as string) ? toPublicReserve(d.id, data) : null;
    return r ? [r] : [];
  });
  return sortUpcoming(list, todaySP()).slice(0, 20).map(toContactReserve);
}

/**
 * Consulta pelo código do e-mail: quem tem o código é quem reservou. Com a
 * opção ligada (Configurações → Reservas), traz também o que dá para mudar e os
 * limites (lotação do dia, máximo por reserva).
 */
export async function reserveToEdit(code: unknown): Promise<EditableReserve | null> {
  const doc = await docByCode(code);
  const r = doc && toPublicReserve(doc.id, doc.data());
  if (!doc || !r) return null;
  const data = doc.data();
  const today = todaySP();
  const configs = await generalConfigs();
  // Desligada ou reserva que não muda mais: nem lê a lotação do dia
  if (!clientEditView(data, configs, today, new Date())) return r;
  const others = othersPeople(await fromThisYear(), r.date, doc.id);
  return { ...r, edit: clientEditView(data, configs, today, new Date(), others) ?? undefined };
}

/**
 * O cliente altera a própria reserva pelo código do e-mail (o e-mail e o
 * telefone só servem para ver). As regras do site valem; a equipe vê o que
 * mudou (clientEditNote). O código da reserva não muda.
 */
export async function updateByCode(code: unknown, input: ClientEditInput): Promise<EditableReserve> {
  const doc = await docByCode(code);
  if (!doc) throw new ApiError(404, "not_found", "Nenhuma reserva encontrada com esse código.");
  const today = todaySP();
  const [docs, configs] = await Promise.all([fromThisYear(), generalConfigs()]);

  const { data, others } = await getAdminDb().runTransaction(async (tx) => {
    const fresh = await tx.get(doc.ref);
    const data = fresh.data();
    if (!fresh.exists || !data) throw new ApiError(404, "not_found", "Nenhuma reserva encontrada com esse código.");
    // O dia sai da reserva de agora: a equipe pode ter trocado a data
    const others = othersPeople(docs, reserveDateKey(data.bookingDate) ?? "", doc.id);
    const edit = applyClientEdit(data, input, configs, others, today, new Date());
    if (!edit.ok) throw new ApiError(edit.code === "no_changes" ? 400 : 409, edit.code, edit.message);
    const patch = { ...edit.patch, clientEditedAt: new Date().toISOString(), clientEditNote: edit.changes.join(" · ") };
    tx.update(doc.ref, patch);
    return { data: { ...data, ...patch } as Record<string, unknown>, others };
  });

  const r = toPublicReserve(doc.id, data);
  if (!r) throw new ApiError(500, "internal", "Erro interno do servidor.");
  return { ...r, edit: clientEditView(data, configs, today, new Date(), others) ?? undefined };
}
