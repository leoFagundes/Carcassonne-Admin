import "server-only";
import { createHash } from "node:crypto";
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
  type PublicReserve,
} from "@/reserves/publicReserve";
import { pastTodayLimit, sameReserveRequest, sanitizeNewReserve } from "@/reserves/newReserve";
import { applyClientEdit, clientEditView, type ClientEditInput, type EditableContactReserve } from "@/reserves/clientEdit";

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

/** Configurações gerais (o documento único de general-configs). */
async function generalConfigs(): Promise<Record<string, unknown> | null> {
  const snap = await getAdminDb().collection("general-configs").limit(1).get();
  return snap.docs[0]?.data() ?? null;
}

/**
 * Referência da reserva para alterar pela consulta: depende do id e do código,
 * então não revela nenhum dos dois (com o id dava para pedir o código, e o
 * código é o que cancela).
 */
function contactRef(id: string, data: Record<string, unknown>): string {
  return createHash("sha256").update(`${id}:${String(data.code ?? "")}`).digest("hex").slice(0, 24);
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
 * "Consultar minha reserva" de outro aparelho: o e-mail E o telefone precisam
 * bater. Volta sem o id e sem o código (cancelar pede o código do e-mail). Com
 * a opção de alterar ligada (Configurações → Reservas), cada reserva traz o que
 * dá para mudar e os limites (lotação do dia, máximo por reserva).
 */
export async function reservesByContact(email: unknown, phone: unknown): Promise<EditableContactReserve[]> {
  checkContact(email, phone);
  const today = todaySP();
  const now = new Date();
  const [docs, configs] = await Promise.all([fromThisYear(), generalConfigs()]);
  const list = docs.flatMap((d) => {
    const data = d.data();
    const date = reserveDateKey(data.bookingDate);
    if (!date || date < today || !contactMatches(data, email, phone as string)) return [];
    const r = toPublicReserve(d.id, data);
    if (!r) return [];
    const edit = clientEditView(data, configs, today, now, othersPeople(docs, date, d.id));
    return [{ r, edit, ref: contactRef(d.id, data) }];
  });
  const order = new Map(sortUpcoming(list.map((x) => x.r), today).map((r, i) => [r.id, i]));
  return list
    .filter((x) => order.has(x.r.id))
    .sort((a, b) => order.get(a.r.id)! - order.get(b.r.id)!)
    .slice(0, 20)
    .map(({ r, edit, ref }) => (edit ? { ...toContactReserve(r), ref, edit } : toContactReserve(r)));
}

/**
 * O cliente altera a reserva achada pela consulta (o e-mail e o telefone são
 * conferidos de novo). As regras do site valem; a equipe vê o que mudou
 * (clientEditNote). O código da reserva não muda.
 */
export async function updateByContact(email: unknown, phone: unknown, ref: unknown, input: ClientEditInput): Promise<EditableContactReserve> {
  checkContact(email, phone);
  if (typeof ref !== "string" || !/^[a-f0-9]{24}$/.test(ref)) throw new ApiError(400, "invalid_body", "Reserva inválida.");
  const today = todaySP();
  const [docs, configs] = await Promise.all([fromThisYear(), generalConfigs()]);
  const doc = docs.find((d) => {
    const data = d.data();
    const date = reserveDateKey(data.bookingDate);
    return !!date && date >= today && contactMatches(data, email, phone as string) && contactRef(d.id, data) === ref;
  });
  if (!doc) throw new ApiError(404, "not_found", "Reserva não encontrada. Consulte de novo.");
  const date = reserveDateKey(doc.data().bookingDate)!;
  const others = othersPeople(docs, date, doc.id);

  const result = await getAdminDb().runTransaction(async (tx) => {
    const fresh = await tx.get(doc.ref);
    const data = fresh.data();
    if (!fresh.exists || !data) throw new ApiError(404, "not_found", "Reserva não encontrada. Consulte de novo.");
    const edit = applyClientEdit(data, input, configs, others, today, new Date());
    if (!edit.ok) throw new ApiError(edit.code === "no_changes" ? 400 : 409, edit.code, edit.message);
    const patch = { ...edit.patch, clientEditedAt: new Date().toISOString(), clientEditNote: edit.changes.join(" · ") };
    tx.update(doc.ref, patch);
    return { ...data, ...patch };
  });

  const r = toPublicReserve(doc.id, result);
  if (!r) throw new ApiError(500, "internal", "Erro interno do servidor.");
  const edit = clientEditView(result, configs, today, new Date(), others);
  return edit ? { ...toContactReserve(r), ref, edit } : toContactReserve(r);
}
