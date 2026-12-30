import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import {
  cleanCustomerName,
  comandaKey,
  itemCount,
  MAX_ORDER_LINES,
  orderTotalCents,
  resolveTable,
  sanitizeComanda,
  sanitizeComandaOrder,
  splitBySector,
  type Comanda,
  type ComandaOrder,
  type OrderLine,
} from "@/pedidos/orders";
import { PRINT_JOBS_COLLECTION, sanitizePrintJob, type PrintJob } from "@/pedidos/printJobs";
import { isFromPreviousDay, staleComandaMessage } from "@/pedidos/workday";
import { cancelLineProblem, cancelNoticeJobs, moveLineProblem, planCancel, planMove } from "@/pedidos/lineChanges";
import type { RoundJob, RoundPrint } from "@/pedidos/tableLaunch";
import { createCacheGate } from "@/pedidos/cacheGate";
import { closedWhileQueuedMessage } from "@/pedidos/sendQueue";

// Comandas e pedidos lançados (Pedidos, etapa 2). As regras (firestore.rules)
// conferem cada peça: quem lança (pedidos.lancar), quem acompanha
// (pedidos.aovivo) e quem fecha a conta (pedidos.fechar).

export const COMANDAS = "comandas";
export const COMANDAS_ABERTAS = "comandasAbertas";
export const COMANDA_PEDIDOS = "comandaPedidos";

/**
 * O modo treino acabou: tudo é de verdade. O campo "treino" continua gravado
 * (sempre false) porque as regras do Firestore conferem que é false.
 */
export const TREINO = false;

const me = () => {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  return user;
};

/** A comanda aberta com esse número (ou null), ao vivo. */
export function subscribeOpenComanda(key: string, onData: (c: Comanda | null) => void, onError: (e: Error) => void): () => void {
  // A cópia do aparelho pode dizer "não existe" para a comanda que este mesmo
  // aparelho acabou de abrir (a transação não atualiza a cópia): com internet,
  // decide pela resposta do servidor (cacheGate.ts)
  const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
  let stopComanda: (() => void) | null = null;
  let comandaGate: { stop: () => void } | null = null;
  let currentId: string | null | undefined;
  const pointerGate = createCacheGate<string | null>(
    (comandaId) => {
      if (comandaId === currentId) return;
      currentId = comandaId;
      stopComanda?.();
      comandaGate?.stop();
      stopComanda = null;
      comandaGate = null;
      if (!comandaId) return onData(null);
      const gate = createCacheGate<Comanda | null>(onData, { online });
      comandaGate = gate;
      stopComanda = onSnapshot(
        doc(db, COMANDAS, comandaId),
        { includeMetadataChanges: true },
        (c) => {
          const comanda = c.exists() ? sanitizeComanda(c.id, c.data({ serverTimestamps: "estimate" })) : null;
          gate.push(comanda && comanda.status === "aberta" ? comanda : null, c.metadata.fromCache);
        },
        onError,
      );
    },
    { online },
  );
  const stopPointer = onSnapshot(
    doc(db, COMANDAS_ABERTAS, key),
    { includeMetadataChanges: true },
    (snap) => {
      const comandaId = snap.exists() ? snap.data().comandaId : null;
      pointerGate.push(typeof comandaId === "string" && comandaId ? comandaId : null, snap.metadata.fromCache);
    },
    onError,
  );
  return () => {
    pointerGate.stop();
    comandaGate?.stop();
    stopComanda?.();
    stopPointer();
  };
}

/**
 * Abre uma comanda sem pedido (quem fecha conta): a pessoa não pediu nada, mas
 * paga a entrada. A comanda nasce aberta e vazia, e o fechamento cobra só a
 * entrada. Se já estiver aberta, devolve a mesma. Devolve o id.
 */
export async function openEmptyComanda(input: { number: number; table: number; /** Quem entregou (padrão: o nome da conta). */ byName?: string }): Promise<string> {
  const user = me();
  if (!Number.isInteger(input.number) || input.number < 1 || input.number > 99999) throw new Error("Número de comanda inválido.");
  if (!Number.isInteger(input.table) || input.table < 1 || input.table > 999) throw new Error("Informe a mesa (1 a 999).");
  const key = comandaKey(input.number, TREINO);
  const byName = (input.byName || user.displayName || user.email || "Admin").slice(0, 60);
  return runTransaction(db, async (tx) => {
    const pointerRef = doc(db, COMANDAS_ABERTAS, key);
    const pointer = await tx.get(pointerRef);
    const openId = pointer.exists() ? (pointer.data().comandaId as string | undefined) : undefined;
    if (openId) {
      const snap = await tx.get(doc(db, COMANDAS, openId));
      const c = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
      if (c && c.status === "aberta") {
        if (isFromPreviousDay(c, Date.now())) throw new Error(staleComandaMessage(c));
        return c.id;
      }
    }
    const comandaRef = doc(collection(db, COMANDAS));
    tx.set(comandaRef, {
      key,
      number: input.number,
      treino: TREINO,
      status: "aberta",
      table: input.table,
      firstTable: input.table,
      openedAt: serverTimestamp(),
      openedBy: user.uid,
      openedByName: byName,
      lastOrderAt: serverTimestamp(),
      lastWaiterName: byName,
      totalCents: 0,
      itemCount: 0,
      orderCount: 0,
    });
    tx.set(pointerRef, { comandaId: comandaRef.id });
    return comandaRef.id;
  });
}

/** Põe, troca ou tira ("") o nome do cliente de uma comanda aberta. */
export async function setComandaName(comandaId: string, name: string): Promise<void> {
  me();
  await updateDoc(doc(db, COMANDAS, comandaId), { customerName: cleanCustomerName(name) });
}

/**
 * Passa a comanda aberta para outra mesa (Ao vivo: arrastar para o cartão da
 * mesa, ou Mover para…). Os pedidos já lançados guardam a mesa em que saíram.
 */
export async function setComandaTable(comandaId: string, table: number): Promise<void> {
  const user = me();
  if (!Number.isInteger(table) || table < 1 || table > 999) throw new Error("Mesa de 1 a 999.");
  await runTransaction(db, async (tx) => {
    const ref = doc(db, COMANDAS, comandaId);
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().status !== "aberta") throw new Error("A comanda já fechou: a mesa não mudou.");
    tx.update(ref, { table, tableMovedAt: serverTimestamp(), tableMovedBy: user.uid, tableMovedByName: (user.displayName || user.email || "Admin").slice(0, 60) });
  });
}

/** Aniversariante (Contas da mesa ou Fechar conta): a entrada da comanda sai sozinha. Com quem marcou e quando. */
export async function setComandaAniversariante(comandaId: string, on: boolean): Promise<void> {
  const user = me();
  await updateDoc(doc(db, COMANDAS, comandaId), {
    aniversariante: on,
    aniversarianteAt: serverTimestamp(),
    aniversarianteBy: user.uid,
    aniversarianteByName: (user.displayName || user.email || "Admin").slice(0, 60),
  });
}

/** O pedido já está no banco? (rascunho de um envio que não respondeu antes de a tela fechar) */
export async function orderExists(orderId: string): Promise<boolean> {
  return (await getDoc(doc(db, COMANDA_PEDIDOS, orderId))).exists();
}

/** Id novo para um pedido (escolhido antes de enviar: a fila do aparelho reenvia com o mesmo). */
export function newOrderId(): string {
  return doc(collection(db, COMANDA_PEDIDOS)).id;
}

/**
 * Lança um pedido numa transação: abre a comanda (se for nova), grava o pedido
 * com a cópia dos itens, cria uma impressão por setor e soma na comanda.
 * Ou grava tudo, ou nada. Com `orderId`: se esse pedido já foi gravado (envio
 * repetido depois de cair a internet), devolve o que já está lá sem gravar de novo.
 */
export async function launchOrder(input: {
  number: number;
  table: number | null;
  lines: OrderLine[];
  waiterName: string;
  sectorOrder: string[];
  orderId?: string;
  /** Mesa com papel por setor: os ids dos papéis da mesa e, no último pedido, os papéis. */
  round?: RoundPrint;
  /** Nome do cliente (opcional): só vale quando este envio abre a comanda. */
  customerName?: string;
  /** A comanda que estava aberta quando o pedido foi feito: se fechou nesse meio-tempo, recusa (não abre outra com o número). */
  expectComandaId?: string;
}): Promise<{ comandaId: string; orderId: string; printJobIds: string[]; table: number }> {
  const user = me();
  if (!input.lines.length) throw new Error("Nenhum item para enviar.");
  if (input.lines.length > MAX_ORDER_LINES) throw new Error(`No máximo ${MAX_ORDER_LINES} linhas por envio.`);
  const key = comandaKey(input.number, TREINO);
  const total = orderTotalCents(input.lines);
  const count = itemCount(input.lines);
  const groups = splitBySector(input.lines, input.sectorOrder);
  const byName = user.displayName || user.email || "Admin";
  const customerName = cleanCustomerName(input.customerName);

  return runTransaction(db, async (tx) => {
    const orderRef = input.orderId ? doc(db, COMANDA_PEDIDOS, input.orderId) : doc(collection(db, COMANDA_PEDIDOS));
    if (input.orderId) {
      const already = await tx.get(orderRef);
      if (already.exists()) {
        const o = sanitizeComandaOrder(already.id, already.data());
        return { comandaId: o.comandaId, orderId: o.id, printJobIds: o.printJobIds, table: o.table };
      }
    }
    const pointerRef = doc(db, COMANDAS_ABERTAS, key);
    const pointer = await tx.get(pointerRef);
    const openId = pointer.exists() ? (pointer.data().comandaId as string | undefined) : undefined;
    let open: Comanda | null = null;
    if (openId) {
      const snap = await tx.get(doc(db, COMANDAS, openId));
      const c = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
      open = c && c.status === "aberta" ? c : null;
    }

    // O pedido era para uma comanda que fechou enquanto esperava (fila do aparelho,
    // tela desatualizada): não vai para outra comanda com o mesmo número
    if (input.expectComandaId && open?.id !== input.expectComandaId) {
      const was = await tx.get(doc(db, COMANDAS, input.expectComandaId));
      const c = was.exists() ? sanitizeComanda(was.id, was.data()) : null;
      if (!c || c.status !== "aberta") throw new Error(closedWhileQueuedMessage(input.number));
      // Segue aberta, só o ponteiro sumiu: o pedido vai para ela
      if (!open) open = c;
    }

    // Comanda de um dia anterior ainda aberta: o caixa fecha antes (o número volta a ser usado)
    if (open && isFromPreviousDay(open, Date.now())) throw new Error(staleComandaMessage(open));

    const resolved = resolveTable(open, input.table);
    if (!resolved.ok) throw new Error(resolved.error);
    const table = resolved.table;

    const comandaRef = open ? doc(db, COMANDAS, open.id) : doc(collection(db, COMANDAS));
    const jobRefs = input.round ? [] : groups.map(() => doc(collection(db, PRINT_JOBS_COLLECTION)));
    const printJobIds = input.round ? input.round.printJobIds : jobRefs.map((r) => r.id);

    if (open) {
      tx.update(comandaRef, {
        table,
        lastOrderAt: serverTimestamp(),
        lastWaiterName: input.waiterName,
        totalCents: increment(total),
        itemCount: increment(count),
        orderCount: increment(1),
      });
    } else {
      tx.set(comandaRef, {
        key,
        number: input.number,
        treino: TREINO,
        status: "aberta",
        table,
        firstTable: table,
        openedAt: serverTimestamp(),
        openedBy: user.uid,
        openedByName: input.waiterName,
        lastOrderAt: serverTimestamp(),
        lastWaiterName: input.waiterName,
        totalCents: total,
        itemCount: count,
        orderCount: 1,
        ...(customerName ? { customerName } : {}),
      });
      // Ponteiro novo, ou trocando o de uma comanda que já fechou
      tx.set(pointerRef, { comandaId: comandaRef.id });
    }

    tx.set(orderRef, {
      comandaId: comandaRef.id,
      number: input.number,
      table,
      treino: TREINO,
      createdAt: serverTimestamp(),
      createdBy: user.uid,
      waiterName: input.waiterName,
      totalCents: total,
      items: input.lines,
      printJobIds,
    });

    // Papéis da mesa: só o último pedido da mesa cria (os outros já guardaram os ids)
    for (const j of input.round?.jobs ?? []) tx.set(doc(db, PRINT_JOBS_COLLECTION, j.id), roundJobData(j, orderRef.id, input.round?.tableLabel ?? String(table), input.waiterName, user.uid, byName));

    groups.forEach((g, i) => {
      tx.set(jobRefs[i], {
        kind: "comanda",
        orderId: orderRef.id,
        sector: g.sector,
        comanda: String(input.number),
        table: String(table),
        waiter: input.waiterName,
        items: g.items,
        status: "pendente",
        attempts: 0,
        createdAt: serverTimestamp(),
        createdBy: user.uid,
        createdByName: byName,
      });
    });

    return { comandaId: comandaRef.id, orderId: orderRef.id, printJobIds, table };
  });
}

function roundJobData(j: RoundJob, orderId: string, tableLabel: string, waiterName: string, uid: string, byName: string) {
  return {
    kind: "comanda",
    orderId,
    round: true,
    sector: j.sector,
    comanda: j.comanda,
    table: tableLabel,
    waiter: waiterName,
    items: j.items,
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: uid,
    createdByName: byName,
  };
}

/**
 * Papéis da mesa numa escrita à parte: quando o último pedido da mesa foi recusado,
 * saem por um pedido da mesa que entrou (o banco confere que o pedido é de quem lança).
 */
export async function createRoundJobs(input: { orderId: string; table: number; tableLabel?: string; waiterName: string; jobs: RoundJob[] }): Promise<string[]> {
  const user = me();
  const byName = user.displayName || user.email || "Admin";
  const batch = writeBatch(db);
  for (const j of input.jobs) batch.set(doc(db, PRINT_JOBS_COLLECTION, j.id), roundJobData(j, input.orderId, input.tableLabel ?? String(input.table), input.waiterName, user.uid, byName));
  await batch.commit();
  return input.jobs.map((j) => j.id);
}

/** Id livre para um papel (escolhido antes de enviar a mesa). */
export const newPrintJobId = () => doc(collection(db, PRINT_JOBS_COLLECTION)).id;

/**
 * Comandas que fecharam desde essa hora (a mais recente primeiro), uma vez.
 * Filtro e ordem no mesmo campo: não precisa de índice composto.
 */
export async function findClosedSince(startMs: number, max = 300): Promise<Comanda[]> {
  const snap = await getDocs(query(collection(db, COMANDAS), where("closedAt", ">=", Timestamp.fromMillis(startMs)), orderBy("closedAt", "desc"), limit(max)));
  return snap.docs.map((d) => sanitizeComanda(d.id, d.data()));
}

/** Envios do Lançar num intervalo de tempo, uma vez (Estatísticas). Um campo só: sem índice composto. */
export async function loadOrdersBetween(startMs: number, endMs: number, max = 8000): Promise<{ orders: ComandaOrder[]; truncated: boolean }> {
  const snap = await getDocs(
    query(collection(db, COMANDA_PEDIDOS), where("createdAt", ">=", Timestamp.fromMillis(startMs)), where("createdAt", "<", Timestamp.fromMillis(endMs)), limit(max)),
  );
  return { orders: snap.docs.map((d) => sanitizeComandaOrder(d.id, d.data())), truncated: snap.size >= max };
}

/** Comandas abertas, ao vivo (último pedido primeiro). */
export function subscribeOpenComandas(onData: (c: Comanda[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, COMANDAS), where("status", "==", "aberta"));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => sanitizeComanda(d.id, d.data({ serverTimestamps: "estimate" })))
          .sort((a, b) => (b.lastOrderAt ?? 0) - (a.lastOrderAt ?? 0) || a.number - b.number),
      ),
    onError,
  );
}

/** Os envios de uma comanda, ao vivo (mais antigo primeiro). */
export function subscribeComandaOrders(comandaId: string, onData: (o: ComandaOrder[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, COMANDA_PEDIDOS), where("comandaId", "==", comandaId));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => sanitizeComandaOrder(d.id, d.data({ serverTimestamps: "estimate" })))
          .sort((a, b) => (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity)),
      ),
    onError,
  );
}

/**
 * Envios do Lançar desde essa hora, ao vivo (tela de preparo). Filtro e ordem
 * no mesmo campo: não precisa de índice composto.
 */
/**
 * Envios desde `startMs`, ao vivo (tela de preparo): os 400 mais novos.
 * `fromCache`: ainda sem resposta do servidor (sem internet ou reconectando).
 */
export function subscribeOrdersSince(startMs: number, onData: (o: ComandaOrder[], fromCache: boolean) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, COMANDA_PEDIDOS), where("createdAt", ">=", Timestamp.fromMillis(startMs)), orderBy("createdAt", "desc"), limit(400));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => onData(snap.docs.map((d) => sanitizeComandaOrder(d.id, d.data({ serverTimestamps: "estimate" }))), snap.metadata.fromCache),
    onError,
  );
}

/** Impressões pelo id, ao vivo (em blocos de 30, o limite do "in"). */
export function subscribeJobs(ids: string[], onData: (jobs: PrintJob[]) => void, onError: (e: Error) => void): () => void {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) {
    onData([]);
    return () => {};
  }
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));
  const parts: PrintJob[][] = chunks.map(() => []);
  const stops = chunks.map((chunk, i) =>
    onSnapshot(
      query(collection(db, PRINT_JOBS_COLLECTION), where(documentId(), "in", chunk)),
      (snap) => {
        parts[i] = snap.docs.map((d) => sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" })));
        onData(parts.flat());
      },
      onError,
    ),
  );
  return () => stops.forEach((s) => s());
}

const readOpen = async (tx: Parameters<Parameters<typeof runTransaction>[1]>[0], comandaId: string) => {
  const snap = await tx.get(doc(db, COMANDAS, comandaId));
  const c = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
  if (!c || c.status !== "aberta") throw new Error("A comanda já foi fechada.");
  return c;
};

/**
 * Cancela unidades de um item já lançado (gerente). Numa transação: relê o envio,
 * grava em "canceled", tira do total da comanda e, se a regra liga, cria o aviso
 * "CANCELAR" no setor do item.
 */
export async function cancelOrderLine(input: { orderId: string; key: string; qty: number; reason: string; notice: boolean; sectorOrder: string[] }): Promise<void> {
  const user = me();
  const byName = user.displayName || user.email || "Admin";
  await runTransaction(db, async (tx) => {
    const ref = doc(db, COMANDA_PEDIDOS, input.orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Esse envio não existe mais.");
    const order = sanitizeComandaOrder(snap.id, snap.data());
    const comanda = await readOpen(tx, order.comandaId);
    const problem = cancelLineProblem(order, input.key, input.qty, input.reason);
    if (problem) throw new Error(problem);
    const plan = planCancel({ order, key: input.key, qty: input.qty, reason: input.reason, byName, now: Date.now() });
    const notices = input.notice ? cancelNoticeJobs({ order, key: input.key, qty: input.qty, reason: input.reason, byName, sectorOrder: input.sectorOrder }) : [];
    tx.update(ref, { canceled: plan.canceled });
    tx.update(doc(db, COMANDAS, comanda.id), {
      totalCents: Math.max(0, comanda.totalCents + plan.deltaCents),
      itemCount: Math.max(0, comanda.itemCount + plan.deltaItems),
    });
    for (const n of notices) {
      tx.set(doc(collection(db, PRINT_JOBS_COLLECTION)), {
        kind: "comanda",
        cancelNotice: true,
        sector: n.sector,
        comanda: String(comanda.number),
        table: String(comanda.table),
        waiter: byName,
        items: n.items,
        notes: n.notes,
        status: "pendente",
        attempts: 0,
        createdAt: serverTimestamp(),
        createdBy: user.uid,
        createdByName: byName,
      });
    }
  });
}

/**
 * Transfere unidades de um item para outra comanda (quem fecha conta).
 * Numa transação: grava em "moved" na origem, cria o envio na comanda de destino
 * (sem imprimir) e acerta o total das duas. Destino que não está aberto: com
 * `toTable`, abre a comanda nessa mesa (como no Lançar); sem, recusa.
 * Devolve se abriu a comanda de destino.
 */
export async function moveOrderLine(input: { orderId: string; key: string; qty: number; toNumber: number; toTable?: number | null }): Promise<{ opened: boolean }> {
  const user = me();
  const byName = user.displayName || user.email || "Admin";
  return runTransaction(db, async (tx) => {
    const ref = doc(db, COMANDA_PEDIDOS, input.orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Esse envio não existe mais.");
    const order = sanitizeComandaOrder(snap.id, snap.data());
    const from = await readOpen(tx, order.comandaId);
    const key = comandaKey(input.toNumber, TREINO);
    const pointerRef = doc(db, COMANDAS_ABERTAS, key);
    const pointer = await tx.get(pointerRef);
    const toId = pointer.exists() ? (pointer.data().comandaId as string | undefined) : undefined;
    let to: Comanda | null = null;
    if (toId) {
      const t = await tx.get(doc(db, COMANDAS, toId));
      const c = t.exists() ? sanitizeComanda(t.id, t.data()) : null;
      to = c && c.status === "aberta" ? c : null;
    }
    const problem = moveLineProblem(order, input.key, input.qty, to ?? { opening: true, number: input.toNumber, table: input.toTable ?? null });
    if (problem) throw new Error(problem);
    if (to && isFromPreviousDay(to, Date.now())) throw new Error(staleComandaMessage(to));
    const newRef = doc(collection(db, COMANDA_PEDIDOS));
    // Não está aberta: abre agora, na mesa informada, já com o item
    const destRef = to ? doc(db, COMANDAS, to.id) : doc(collection(db, COMANDAS));
    const table = to ? to.table : (input.toTable as number);
    const plan = planMove({ order, key: input.key, qty: input.qty, to: { id: destRef.id, number: input.toNumber, table }, toOrderId: newRef.id, byName, now: Date.now() });
    tx.update(ref, { moved: plan.moved });
    tx.update(doc(db, COMANDAS, from.id), {
      totalCents: Math.max(0, from.totalCents - plan.deltaCents),
      itemCount: Math.max(0, from.itemCount - plan.deltaItems),
    });
    tx.set(newRef, { ...plan.newOrder, treino: TREINO, createdAt: serverTimestamp(), createdBy: user.uid });
    if (to) {
      tx.update(destRef, {
        totalCents: to.totalCents + plan.deltaCents,
        itemCount: to.itemCount + plan.deltaItems,
        orderCount: to.orderCount + 1,
      });
    } else {
      tx.set(destRef, {
        key,
        number: input.toNumber,
        treino: TREINO,
        status: "aberta",
        table,
        firstTable: table,
        openedAt: serverTimestamp(),
        openedBy: user.uid,
        openedByName: byName,
        lastOrderAt: serverTimestamp(),
        lastWaiterName: byName,
        totalCents: plan.deltaCents,
        itemCount: plan.deltaItems,
        orderCount: 1,
        // O envio da transferência que abriu a comanda (as regras conferem)
        openedByTransfer: newRef.id,
      });
      // Ponteiro novo, ou trocando o de uma comanda que já fechou
      tx.set(pointerRef, { comandaId: destRef.id });
    }
    return { opened: !to };
  });
}
