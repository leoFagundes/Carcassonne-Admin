"use client";

/**
 * Dois garçons (ou dois celulares) na mesma conta: junta o que os outros já
 * receberam e deixa no ponto de sair o que falta mandar. Quem manda de fato é o
 * divideFlusher.tsx, de qualquer tela. Pagamento nunca some por engano: só sai
 * daqui o que os dois lados já conheciam e alguém apagou.
 */
import { useEffect, useMemo, useState } from "react";
import { addSeen, type DivideOutbox, type DivideSession } from "@/pedidos/calcStore";
import { MAX_TABLE_PAYMENTS, mergePayments } from "@/pedidos/tablePay";
import { splitConfig, type TableSplit, type TableSplitDoc } from "@/pedidos/tableSplit";
import type { subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import { patchSession } from "./divideStore";

const ids = (list: { id: string }[]) => list.map((p) => p.id);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** A divisão de outra pessoa vira a daqui. */
const adopt = (d: TableSplit): Partial<DivideSession> => ({
  mode: d.mode,
  people: d.mode === "igual" || d.mode === "itens" ? Math.max(2, d.people) : 2,
  owners: d.owners,
  moves: d.moves,
  serviceOn: d.service ?? null,
  sentConfig: splitConfig(d),
});

export function useDivideSync({
  session,
  myId,
  doc,
  realIds,
  numbers,
  subscribe,
}: {
  session: DivideSession;
  /** O documento destas comandas (null = ainda carregando, ou só um valor). Já lê o dos outros antes de poder mandar. */
  myId: string | null;
  /** Como a divisão vai para o banco; null = não dá para mandar agora (carregando, comanda fechou, só um valor). */
  doc: TableSplitDoc | null;
  realIds: string[];
  numbers: number[];
  subscribe: typeof subscribeTableSplits;
}) {
  const [by, setBy] = useState<Record<string, TableSplit[]>>({});
  const realKey = realIds.join();
  useEffect(() => {
    const offs = realIds.map((id) =>
      subscribe(
        id,
        // O que o aparelho lembrava pode estar velho: só vale o que veio do servidor
        (list, fromServer) => fromServer && setBy((b) => ({ ...b, [id]: list })),
        (e) => console.error("Erro ao ler a divisão da mesa:", e),
      ),
    );
    return () => offs.forEach((off) => off());
    // realKey resume realIds
  }, [realKey, subscribe]);

  const remote = useMemo(() => {
    const newest = new Map<string, TableSplit>();
    for (const id of realIds) for (const d of by[id] ?? []) if ((newest.get(d.id)?.sentAt ?? -1) <= (d.sentAt ?? 0)) newest.set(d.id, d);
    return [...newest.values()];
    // realKey resume realIds
  }, [by, realKey]);

  const same = myId ? (remote.find((d) => d.id === myId) ?? null) : null;
  const inside = (d: TableSplit) => d.comandaIds.every((id) => realIds.includes(id)) && d.emptyNumbers.every((n) => numbers.includes(n));
  const others = remote.filter((d) => d.id !== myId && d.payments.length > 0);
  // Divisão menor, só com comandas desta conta: os pagamentos passam para cá
  const smaller = myId ? others.filter(inside) : [];
  // Divide alguma comanda daqui com outra de fora, e já recebeu
  const crossing = myId ? (others.find((d) => !inside(d) && d.id !== session.sentId) ?? null) : null;

  // ── A mesma conta em outro aparelho ──
  const sameKey = same ? JSON.stringify([same.id, same.payments, splitConfig(same)]) : "";
  useEffect(() => {
    if (!same) return;
    patchSession(session.id, (s) => {
      const theirs = ids(same.payments);
      return {
        payments: mergePayments(s.payments, same.payments, s.sentId === same.id ? s.sentPayments : []),
        sentId: same.id,
        sentPayments: theirs,
        seen: addSeen(s.seen, theirs),
        shared: true,
        sentAt: same.sentAt ?? s.sentAt,
        // Ninguém mexeu aqui: segue a divisão de lá
        ...(s.fresh ? adopt(same) : {}),
      };
    });
    // sameKey resume same
  }, [sameKey, session.id]);

  const smallKey = JSON.stringify(smaller.map((d) => [d.id, ids(d.payments)]));
  useEffect(() => {
    if (!smaller.length) return;
    patchSession(session.id, (s) => {
      const add = smaller.flatMap((d) => d.payments).filter((p) => !s.seen.includes(p.id) && !s.payments.some((x) => x.id === p.id));
      return add.length ? { payments: [...s.payments, ...add].slice(0, MAX_TABLE_PAYMENTS), seen: addSeen(s.seen, ids(add)), shared: true } : {};
    });
    // smallKey resume smaller
  }, [smallKey, session.id]);

  // ── O que falta mandar ──
  const config = doc ? splitConfig({ ...doc, owners: Object.fromEntries(doc.owners.map((o) => [o.key, o.who])), moves: movesOf(doc) }) : "";
  const known = session.sentId === myId;
  const needs =
    !!doc &&
    session.shared &&
    (!known || !sameIds(ids(doc.payments), session.sentPayments) || smaller.length > 0 || (!session.fresh && config !== session.sentConfig));
  const box: DivideOutbox | null =
    needs && doc
      ? {
          doc,
          config,
          base: known ? session.sentPayments : [],
          replaces: [...new Set([...(session.sentId && !known ? [session.sentId] : []), ...smaller.map((d) => d.id)])],
          seen: addSeen(session.seen, session.sentPayments),
        }
      : null;
  const boxKey = JSON.stringify(box);
  useEffect(() => {
    // Sem como montar agora (carregando...): o que já estava esperando continua esperando
    if (!doc || boxKey === JSON.stringify(session.outbox)) return;
    patchSession(session.id, { outbox: box });
    // boxKey resume box
  }, [boxKey, !!doc, session.id]);

  const theirConfig = same ? splitConfig(same) : "";
  /** Outra pessoa mudou como divide, e aqui também já tinha uma divisão. */
  const conflict = same && doc && !session.fresh && !session.outbox && !box && theirConfig !== config && theirConfig !== session.sentConfig ? same : null;
  return {
    /** Quem começou esta divisão em outro aparelho (enquanto ninguém mexe aqui). */
    following: same && session.fresh ? same.byName : "",
    conflict,
    useTheirs: () => conflict && patchSession(session.id, adopt(conflict)),
    keepMine: () => conflict && patchSession(session.id, { sentConfig: theirConfig }),
    crossing,
  };
}

const movesOf = (doc: TableSplitDoc) => Object.fromEntries(doc.moves.map((m) => [m.key, Object.fromEntries(m.by.map((b) => [b.id, b.w]))]));
