import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import { CLOSING_RULES_DOC, sanitizeClosingRules, type ClosingRules } from "@/pedidos/closingRules";
import { PEDIDOS_CONFIG_COLLECTION } from "@/pedidos/config";
import { billFallbackItems, CONTAS, MAX_COMANDAS_PER_CONTA, reopenProblem, sanitizeConta, type Conta, type ContaDoc } from "@/pedidos/contas";
import { sanitizeComanda, type Comanda } from "@/pedidos/orders";
import { PRINT_JOBS_COLLECTION, type BillPrintRow } from "@/pedidos/printJobs";
import { hasShared } from "@/pedidos/sharedLines";
import { CONTAS_PENDENTES, reopenedDraft, sanitizePendingConta, type PendingConta, type PendingDoc } from "@/pedidos/pendingConta";
import type { CashMethod } from "@/caixa/types";
import CashRepository from "./CashRepository";
import { COMANDA_PEDIDOS, COMANDAS, COMANDAS_ABERTAS, TREINO } from "./ComandaRepository";
import { markPrepComandasCanceled } from "./PreparoRepository";
import { CONTAS_EXCLUIDAS, sanitizeDeletedConta, type DeletedConta, type TestCleanup } from "@/pedidos/testContas";
import { staffMonthKey, staffMonthSummary } from "@/pedidos/staffPay";

// Fechar a conta (Pedidos, etapa 3). As regras (firestore.rules) conferem quem
// fecha (pedidos.fechar) e quem dá desconto (pedidos.desconto); o cálculo é o
// da tela (src/pedidos/bill.ts), gravado congelado na conta.

/** Sem campos `undefined` (o Firestore recusa). */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const me = () => {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  return { uid: user.uid, name: user.displayName || user.email || "Admin" };
};

/** Regras do fechamento (entrada, serviço, consumo, combos), ao vivo. */
export function subscribeClosingRules(onData: (r: ClosingRules) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(doc(db, PEDIDOS_CONFIG_COLLECTION, CLOSING_RULES_DOC), (snap) => onData(sanitizeClosingRules(snap.exists() ? snap.data() : undefined)), onError);
}

export async function saveClosingRules(rules: ClosingRules): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, CLOSING_RULES_DOC), plain(sanitizeClosingRules(rules)));
}

/**
 * Fecha a conta numa transação: confere que cada comanda segue aberta e sem
 * pedido novo desde o cálculo, grava a conta e fecha as comandas. Depois tira
 * os ponteiros de "comanda aberta" (cada um numa escrita; se falhar, o ponteiro
 * para comanda fechada já é ignorado).
 */
export async function closeConta(input: { comandas: Comanda[]; doc: Omit<ContaDoc, "closedBy" | "closedByName">; pendingId?: string | null }): Promise<string> {
  const user = me();
  if (!input.comandas.length) throw new Error("Nenhuma comanda para fechar.");
  if (input.comandas.length > MAX_COMANDAS_PER_CONTA) throw new Error(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);

  const contaId = await runTransaction(db, async (tx) => {
    for (const c of input.comandas) {
      const snap = await tx.get(doc(db, COMANDAS, c.id));
      const now = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
      if (!now || now.status !== "aberta") throw new Error(`A comanda ${c.number} já foi fechada.`);
      if (now.orderCount !== c.orderCount) throw new Error(`Chegou pedido novo na comanda ${c.number}. Confira a conta antes de fechar.`);
      // Item cancelado ou transferido não muda a contagem de envios: confere também o total
      if (now.totalCents !== c.totalCents || now.itemCount !== c.itemCount) throw new Error(`A comanda ${c.number} mudou (item cancelado ou transferido). Confira a conta antes de fechar.`);
      if (now.aniversariante !== (c.aniversariante === true)) throw new Error(`O aniversariante da comanda ${c.number} mudou em outro aparelho. Confira a conta antes de fechar.`);
    }
    const ref = doc(collection(db, CONTAS));
    tx.set(ref, { ...plain(input.doc), treino: TREINO, closedAt: serverTimestamp(), closedBy: user.uid, closedByName: user.name });
    for (const c of input.comandas) {
      tx.update(doc(db, COMANDAS, c.id), { status: "fechada", closedAt: serverTimestamp(), closedBy: user.uid, closedByName: user.name, contaId: ref.id });
    }
    // A conta impressa (aguardando pagamento) acaba junto
    if (input.pendingId) tx.delete(doc(db, CONTAS_PENDENTES, input.pendingId));
    return ref.id;
  });

  await Promise.allSettled(input.comandas.map((c) => deleteDoc(doc(db, COMANDAS_ABERTAS, c.key))));
  // Comanda cancelada: a tela de preparo mostra "não fazer"
  if (input.doc.canceled && !TREINO) await markPrepComandasCanceled(input.comandas.map((c) => c.id), input.doc.canceled.reason);
  return contaId;
}

/**
 * Reabre uma conta fechada por engano (gerente, no mesmo dia de trabalho): a conta
 * fica marcada como reaberta (não soma no dia) e as comandas voltam a ficar
 * abertas, com os pedidos de antes. Fechar de novo cria outra conta.
 * Recusa se outra comanda com o mesmo número já abriu nesse meio-tempo.
 */
export async function reopenConta(contaId: string): Promise<void> {
  const user = me();
  let canceledIds: string[] = [];
  await runTransaction(db, async (tx) => {
    const contaRef = doc(db, CONTAS, contaId);
    const snap = await tx.get(contaRef);
    if (!snap.exists()) throw new Error("Conta não encontrada.");
    const conta = sanitizeConta(snap.id, snap.data());
    const problem = reopenProblem(conta, Date.now());
    if (problem) throw new Error(problem);

    const comandas: Comanda[] = [];
    for (const id of conta.comandaIds) {
      const s = await tx.get(doc(db, COMANDAS, id));
      const c = s.exists() ? sanitizeComanda(s.id, s.data()) : null;
      if (!c) throw new Error("Uma comanda desta conta não existe mais.");
      if (c.status !== "fechada" || c.contaId !== contaId) throw new Error(`A comanda ${c.number} não está mais fechada nesta conta.`);
      comandas.push(c);
    }
    // O número não pode estar em uso por outra comanda aberta
    const pointers: { key: string; exists: boolean }[] = [];
    for (const c of comandas) {
      const p = await tx.get(doc(db, COMANDAS_ABERTAS, c.key));
      const otherId = p.exists() ? (p.data().comandaId as string | undefined) : undefined;
      if (otherId && otherId !== c.id) {
        const o = await tx.get(doc(db, COMANDAS, otherId));
        if (o.exists() && sanitizeComanda(o.id, o.data()).status === "aberta") throw new Error(`A comanda ${c.number} já foi aberta de novo com pedidos novos. Feche essa primeiro.`);
      }
      pointers.push({ key: c.key, exists: p.exists() });
    }

    // Item dividido com outra conta do grupo: a divisão volta junto (a outra pode já ter pago a parte dela)
    if (hasShared(conta.options)) tx.set(doc(collection(db, CONTAS_PENDENTES)), { ...plain(reopenedDraft(conta, comandas)), treino: TREINO, printedAt: null });
    canceledIds = conta.canceled ? comandas.map((c) => c.id) : [];
    tx.update(contaRef, { reopenedAt: serverTimestamp(), reopenedBy: user.uid, reopenedByName: user.name });
    for (const c of comandas) {
      tx.update(doc(db, COMANDAS, c.id), { status: "aberta", closedAt: null, closedBy: "", closedByName: "", contaId: "" });
    }
    for (const [i, p] of pointers.entries()) {
      if (p.exists) tx.update(doc(db, COMANDAS_ABERTAS, p.key), { comandaId: comandas[i].id });
      else tx.set(doc(db, COMANDAS_ABERTAS, p.key), { comandaId: comandas[i].id });
    }
  });
  // Cancelamento desfeito: a tela de preparo volta a mostrar os pedidos normais
  await markPrepComandasCanceled(canceledIds, null);
}

// ── Comandas de teste (src/pedidos/testContas.ts) ──

/**
 * Marca ou desmarca uma conta fechada como teste (gerente, no mesmo dia de
 * trabalho; master em qualquer dia). Fica gravado quem mudou e quando.
 */
export async function setContaTeste(contaId: string, teste: boolean): Promise<void> {
  const user = me();
  await updateDoc(doc(db, CONTAS, contaId), { teste, testeBy: user.uid, testeByName: user.name.slice(0, 60), testeAt: serverTimestamp() });
}

/** CPF na nota depois de fechada (só os 11 dígitos; vazio tira). */
export async function setContaCpf(contaId: string, cpf: string): Promise<void> {
  await updateDoc(doc(db, CONTAS, contaId), { cpf });
}

/**
 * Lançada no Catedral (Resumo do dia): marca com quem, quando e o CPF que foi
 * junto (o de agora na conta); desmarcar tira. O banco confere o CPF: se mudou
 * em outro aparelho, a marca não grava.
 */
export async function setContaCatedral(contaId: string, on: boolean, cpf: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  await updateDoc(doc(db, CONTAS, contaId), {
    catedral: on ? { at: serverTimestamp(), by: user.uid, byName: (user.displayName || user.email || "Admin").slice(0, 60), cpf } : null,
  });
}

/** As contas de teste apagadas por último (registro mínimo de cada uma), mais nova primeiro. */
export async function loadDeletedContas(max = 30): Promise<DeletedConta[]> {
  const snap = await getDocs(query(collection(db, CONTAS_EXCLUIDAS), orderBy("deletedAt", "desc"), limit(max)));
  return snap.docs.map((d) => sanitizeDeletedConta(d.id, d.data()));
}

/** Todas as contas marcadas como teste, de qualquer dia (mais nova primeiro). */
export async function loadTestContas(max = 500): Promise<Conta[]> {
  const snap = await getDocs(query(collection(db, CONTAS), where("teste", "==", true), limit(max)));
  return snap.docs.map((d) => sanitizeConta(d.id, d.data())).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
}

/**
 * Apaga as contas de teste: primeiro os envios de cada comanda, depois a
 * comanda, por último a conta, junto com o registro mínimo dela em
 * contasExcluidas (as regras conferem pela conta marcada como teste e exigem
 * o registro; se parar no meio, dá para rodar de novo). As impressões ficam na
 * fila do dia, como as outras.
 */
export async function deleteTestContas(plan: TestCleanup[], onProgress?: (done: number) => void): Promise<void> {
  const user = me();
  let done = 0;
  for (const item of plan) {
    for (const comandaId of item.comandaIds) {
      const orders = await getDocs(query(collection(db, COMANDA_PEDIDOS), where("comandaId", "==", comandaId)));
      for (const o of orders.docs) await deleteDoc(o.ref);
      await deleteDoc(doc(db, COMANDAS, comandaId)).catch((e) => {
        // Já apagada numa tentativa anterior
        if ((e as { code?: string }).code !== "permission-denied") throw e;
      });
    }
    const batch = writeBatch(db);
    batch.set(doc(db, CONTAS_EXCLUIDAS, item.contaId), { ...plain(item.record), deletedBy: user.uid, deletedByName: user.name.slice(0, 60), deletedAt: serverTimestamp() });
    batch.delete(doc(db, CONTAS, item.contaId));
    await batch.commit();
    onProgress?.(++done);
  }
}

// ── Conta impressa, aguardando pagamento (src/pedidos/pendingConta.ts) ──

/** Todas as contas impressas ainda não fechadas, ao vivo. */
export function subscribePendingContas(onData: (list: PendingConta[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    collection(db, CONTAS_PENDENTES),
    (snap) => onData(snap.docs.map((d) => sanitizePendingConta(d.id, d.data({ serverTimestamps: "estimate" })))),
    onError,
  );
}

/** A conta impressa de uma comanda (tela do garçom), ao vivo; null se não houver. */
export function subscribePendingForComanda(comandaId: string, onData: (p: PendingConta | null) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, CONTAS_PENDENTES), where("comandaIds", "array-contains", comandaId), limit(1)),
    (snap) => onData(snap.docs[0] ? sanitizePendingConta(snap.docs[0].id, snap.docs[0].data({ serverTimestamps: "estimate" })) : null),
    onError,
  );
}

/** Imprimiu: cria (id null) ou regrava a conta impressa inteira, com a foto nova. Devolve o id. */
export async function savePrintedConta(id: string | null, data: PendingDoc): Promise<string> {
  const body = { ...plain(data), treino: TREINO, printedAt: serverTimestamp() };
  if (!id) return (await addDoc(collection(db, CONTAS_PENDENTES), body)).id;
  await setDoc(doc(db, CONTAS_PENDENTES, id), body);
  return id;
}

/** Juntou comandas no fechamento (ainda sem imprimir): guarda a conta "em montagem" (printedAt null). Devolve o id. */
export async function saveDraftConta(data: PendingDoc): Promise<string> {
  return (await addDoc(collection(db, CONTAS_PENDENTES), { ...plain(data), treino: TREINO, printedAt: null })).id;
}

/** Contas da mesa / Separar: a conta (que já existe) passa a ter estas comandas e fica "em montagem" (impressa que mudou volta para montagem). */
export async function saveDraftContaAt(id: string, data: PendingDoc): Promise<void> {
  await setDoc(doc(db, CONTAS_PENDENTES, id), { ...plain(data), treino: TREINO, printedAt: null });
}

/**
 * Mexeu na conta (pagamentos, divisão, ajustes, comandas): grava sem mudar a foto
 * da impressão. Em montagem, a foto vai junto (é a prévia que o garçom vê).
 */
export async function updatePendingConta(id: string, data: Partial<Omit<PendingDoc, "treino">>): Promise<void> {
  await updateDoc(doc(db, CONTAS_PENDENTES, id), plain(data));
}

/** Desfaz a conta impressa (sem fechar nada). */
export async function deletePendingConta(id: string): Promise<void> {
  await deleteDoc(doc(db, CONTAS_PENDENTES, id));
}

/** Manda a conta para a impressora do setor escolhido. */
export async function printConta(input: { sector: string; numbers: number[]; tables: number[]; rows: BillPrintRow[]; contaId?: string }): Promise<string> {
  const user = me();
  const ref = await addDoc(collection(db, PRINT_JOBS_COLLECTION), {
    kind: "comanda",
    sector: input.sector,
    comanda: input.numbers.join(", "),
    table: [...new Set(input.tables)].join(", "),
    items: billFallbackItems(input.rows),
    bill: plain(input.rows),
    ...(input.contaId ? { contaId: input.contaId } : {}),
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: user.uid,
    createdByName: user.name,
  });
  return ref.id;
}

/** Contas com esta comanda, em qualquer dia (as 20 mais novas). Um campo só: sem índice composto. */
export async function findContasByNumber(number: number, max = 20): Promise<Conta[]> {
  const snap = await getDocs(query(collection(db, CONTAS), where("numbers", "array-contains", number), limit(max)));
  return snap.docs.map((d) => sanitizeConta(d.id, d.data())).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
}

/** Contas de um dia de trabalho ("AAAA-MM-DD"), ao vivo (mais nova primeiro).
 * Igualdade num campo só: não precisa de índice composto; a ordem é feita aqui. */
export function subscribeContasOfDay(date: string, onData: (c: Conta[]) => void, onError: (e: Error) => void, max = 500): () => void {
  return onSnapshot(
    query(collection(db, CONTAS), where("workday", "==", date), limit(max)),
    (snap) => {
      const list = snap.docs.map((d) => sanitizeConta(d.id, d.data({ serverTimestamps: "estimate" })));
      onData(list.sort((a, b) => (b.closedAt ?? Infinity) - (a.closedAt ?? Infinity)));
    },
    onError,
  );
}

/** Contas entre dois dias de trabalho (inclusive), uma vez (Estatísticas). Um campo só: sem índice composto. */
export async function loadContasBetween(from: string, to: string, max = 5000): Promise<{ contas: Conta[]; truncated: boolean }> {
  const snap = await getDocs(query(collection(db, CONTAS), where("workday", ">=", from), where("workday", "<=", to), limit(max)));
  return { contas: snap.docs.map((d) => sanitizeConta(d.id, d.data())), truncated: snap.size >= max };
}

/** Equipe ativa do Caixa (quem divide o repique), para "Descontar do repique", ao vivo. */
export function subscribeRepiqueStaff(onData: (staff: { id: string; name: string }[]) => void, onError: (e: Error) => void): () => void {
  return CashRepository.subscribeSettings(
    (s) => onData(s.staff.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))),
    onError,
  );
}

/** Quanto a pessoa já tem descontado do repique no mês (contas de Pedidos, sem as de teste e as reabertas). */
export async function fetchStaffMonth(staffId: string, ym: string): Promise<{ cents: number; contas: number }> {
  const snap = await getDocs(query(collection(db, CONTAS), where("staffKeys", "array-contains", staffMonthKey(ym, staffId)), limit(300)));
  return staffMonthSummary(snap.docs.map((d) => sanitizeConta(d.id, d.data())), staffId);
}

/** Formas de pagamento ativas do Caixa (mesmos ids, para o Caixa somar depois), ao vivo. */
export function subscribePaymentMethods(onData: (m: CashMethod[]) => void, onError: (e: Error) => void): () => void {
  return CashRepository.subscribeSettings((s) => onData(s.methods.filter((m) => m.active).sort((a, b) => a.order - b.order)), onError);
}
