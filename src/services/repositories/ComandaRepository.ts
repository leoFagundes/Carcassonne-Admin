import {
  collection,
  doc,
  documentId,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import {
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

// Comandas e pedidos lançados (Pedidos, etapa 2). As regras (firestore.rules)
// conferem cada peça: quem lança (pedidos.lancar), quem acompanha e fecha o
// treino (pedidos.aovivo). Nesta etapa tudo é TREINO: imprime como TESTE e não
// conta em nada.

export const COMANDAS = "comandas";
export const COMANDAS_ABERTAS = "comandasAbertas";
export const COMANDA_PEDIDOS = "comandaPedidos";

/** Nesta etapa só existe o treino (pedido de verdade vem com o fechar conta). */
export const TREINO = true;

const me = () => {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  return user;
};

/** A comanda aberta com esse número (ou null), ao vivo. */
export function subscribeOpenComanda(key: string, onData: (c: Comanda | null) => void, onError: (e: Error) => void): () => void {
  let stopComanda: (() => void) | null = null;
  const stopPointer = onSnapshot(
    doc(db, COMANDAS_ABERTAS, key),
    (snap) => {
      stopComanda?.();
      stopComanda = null;
      const comandaId = snap.exists() ? snap.data().comandaId : null;
      if (typeof comandaId !== "string" || !comandaId) return onData(null);
      stopComanda = onSnapshot(
        doc(db, COMANDAS, comandaId),
        (c) => {
          const comanda = c.exists() ? sanitizeComanda(c.id, c.data({ serverTimestamps: "estimate" })) : null;
          onData(comanda && comanda.status === "aberta" ? comanda : null);
        },
        onError,
      );
    },
    onError,
  );
  return () => {
    stopComanda?.();
    stopPointer();
  };
}

/**
 * Lança um pedido numa transação: abre a comanda (se for nova), grava o pedido
 * com a cópia dos itens, cria uma impressão por setor e soma na comanda.
 * Ou grava tudo, ou nada.
 */
export async function launchOrder(input: {
  number: number;
  table: number | null;
  lines: OrderLine[];
  waiterName: string;
  sectorOrder: string[];
}): Promise<{ comandaId: string; orderId: string; printJobIds: string[]; table: number }> {
  const user = me();
  if (!input.lines.length) throw new Error("Nenhum item para enviar.");
  if (input.lines.length > MAX_ORDER_LINES) throw new Error(`No máximo ${MAX_ORDER_LINES} linhas por envio.`);
  const key = comandaKey(input.number, TREINO);
  const total = orderTotalCents(input.lines);
  const count = itemCount(input.lines);
  const groups = splitBySector(input.lines, input.sectorOrder);
  const byName = user.displayName || user.email || "Admin";

  return runTransaction(db, async (tx) => {
    const pointerRef = doc(db, COMANDAS_ABERTAS, key);
    const pointer = await tx.get(pointerRef);
    const openId = pointer.exists() ? (pointer.data().comandaId as string | undefined) : undefined;
    let open: Comanda | null = null;
    if (openId) {
      const snap = await tx.get(doc(db, COMANDAS, openId));
      const c = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
      open = c && c.status === "aberta" ? c : null;
    }

    // Comanda de um dia anterior ainda aberta: o caixa fecha antes (o número volta a ser usado)
    if (open && isFromPreviousDay(open, Date.now())) throw new Error(staleComandaMessage(open));

    const resolved = resolveTable(open, input.table);
    if (!resolved.ok) throw new Error(resolved.error);
    const table = resolved.table;

    const comandaRef = open ? doc(db, COMANDAS, open.id) : doc(collection(db, COMANDAS));
    const orderRef = doc(collection(db, COMANDA_PEDIDOS));
    const jobRefs = groups.map(() => doc(collection(db, PRINT_JOBS_COLLECTION)));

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
      printJobIds: jobRefs.map((r) => r.id),
    });

    groups.forEach((g, i) => {
      tx.set(jobRefs[i], {
        // Treino: o programa de impressão já marca "*** TESTE ***"
        kind: "teste",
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

    return { comandaId: comandaRef.id, orderId: orderRef.id, printJobIds: jobRefs.map((r) => r.id), table };
  });
}

/**
 * Comandas que fecharam desde essa hora (a mais recente primeiro), uma vez.
 * Filtro e ordem no mesmo campo: não precisa de índice composto.
 */
export async function findClosedSince(startMs: number, max = 300): Promise<Comanda[]> {
  const snap = await getDocs(query(collection(db, COMANDAS), where("closedAt", ">=", Timestamp.fromMillis(startMs)), orderBy("closedAt", "desc"), limit(max)));
  return snap.docs.map((d) => sanitizeComanda(d.id, d.data()));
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

/** Fecha comandas do treino (libera o número). */
export async function closeComandas(list: Comanda[]): Promise<number> {
  const user = me();
  const targets = list.filter((c) => c.treino && c.status === "aberta");
  // Lotes pequenos: as regras leem cada comanda e o Firestore limita a 20 leituras por escrita em lote
  for (let i = 0; i < targets.length; i += 8) {
    const batch = writeBatch(db);
    for (const c of targets.slice(i, i + 8)) {
      batch.update(doc(db, COMANDAS, c.id), {
        status: "fechada",
        closedAt: serverTimestamp(),
        closedBy: user.uid,
        closedByName: user.displayName || user.email || "Admin",
      });
      batch.delete(doc(db, COMANDAS_ABERTAS, c.key));
    }
    await batch.commit();
  }
  return targets.length;
}
