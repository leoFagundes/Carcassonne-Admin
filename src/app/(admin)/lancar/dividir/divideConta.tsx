"use client";

/**
 * Dividir conta, passo 2: a conta. De cima para baixo: total (com os 10%), como
 * dividir, quanto cada parte paga; no pé, sempre à mão, o que falta e Receber.
 * "Quem paga" (o mesmo quadro do fechamento), os itens e as comandas abrem por
 * cima; o voltar do celular fecha um de cada vez.
 */
import { useEffect, useMemo, useState } from "react";
import { LuCheck, LuChevronRight, LuCloudOff, LuInfo, LuListChecks, LuLoaderCircle, LuMinus, LuPlus, LuSend, LuTrash2, LuTriangleAlert, LuUsers, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { billLinesFromOrders, computeBill, type BillComanda, type BillOptions, type BillRow } from "@/pedidos/bill";
import { addSeen, worthKeeping, type CalcMode, type DivideSession } from "@/pedidos/calcStore";
import { calcMembers, calcShares, comandaPart, contaChoices, realId, withJoined, type ContaChoice } from "@/pedidos/calculator";
import type { ClosingRules } from "@/pedidos/closingRules";
import { cleanMoves, rowOwner, type ComandaMoves } from "@/pedidos/comandaSplit";
import { MAX_COMANDAS_PER_CONTA } from "@/pedidos/contas";
import { closingCombos, type ComboCatalog } from "@/pedidos/manualCombo";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { MAX_SPLIT_PEOPLE, pendingChanges, type PendingConta } from "@/pedidos/pendingConta";
import type { Picked } from "@/pedidos/pickComandas";
import { computerPayments, tableView, WHOLE_PART, type TablePart, type TablePayment } from "@/pedidos/tablePay";
import { tableSplitDocFrom, tableSplitId } from "@/pedidos/tableSplit";
import { formatBRL } from "@/rental/money";
import SplitBoard from "../../pedidos/fechar/splitBoard";
import { radioKeys } from "../../pedidos/fechar/splitParts";
import BottomSheet from "../bottomSheet";
import { LayerKeydown, ShortcutLayer } from "../layers";
import { newId, TopBar, type DivideServices } from "./divideScreen";
import { ChooseConta, ComandaField, joinNumbers } from "./divideStart";
import { getStore, patchSession, removeSession, useSendErrors } from "./divideStore";
import ReceiveSheet, { PaymentRow, shortPart } from "./receiveSheet";
import { useDivideSync } from "./useDivideSync";

const DEFAULT_OPTIONS: BillOptions = { service: true, autoCombos: true, consumo: true, skipCombos: [] };
/** A primeira leitura pode ser a que o aparelho lembrava: espera antes de dizer que algo fechou ou mudou. */
const SETTLE_MS = 1500;
const hour = (ms: number | null) => (ms === null ? "" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));
const sum = (list: { amountCents: number }[]) => list.reduce((t, p) => t + p.amountCents, 0);
const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;
const quiet = "flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/25 px-3.5 text-sm font-semibold text-primary-gold/90 hover:border-primary-gold/60";
const MODES: { id: CalcMode; label: string }[] = [
  { id: "livre", label: "Inteira" },
  { id: "igual", label: "Igual" },
  { id: "comanda", label: "Comandas" },
  { id: "itens", label: "Itens" },
];

export default function DivideConta({
  session,
  open,
  pendings,
  rules,
  catalog,
  services,
  sender,
  failed,
  choicesFor,
  refs,
  onOpenConta,
  onSeparate,
  onBack,
  onDone,
  onErase,
}: {
  session: DivideSession;
  open: Comanda[] | null;
  pendings: PendingConta[] | null;
  rules: ClosingRules | null;
  catalog: ComboCatalog | null | undefined;
  services: DivideServices;
  sender: { uid: string; name: string };
  failed: boolean;
  choicesFor: (list: Picked[]) => ContaChoice[];
  refs: (ids: string[]) => Picked[];
  onOpenConta: (list: Picked[], pending: PendingConta | null) => void;
  onSeparate: (choices: ContaChoice[], chosen: number) => void;
  onBack: () => void;
  onDone: () => void;
  onErase: () => void;
}) {
  const byValue = session.source === "valor";
  const ready = byValue || (!!open && !!pendings && !!rules && catalog !== undefined);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [ready]);
  const change = (c: Partial<DivideSession>) => patchSession(session.id, { ...c, fresh: false });

  // ── As comandas: as escolhidas e as que o computador juntou a elas ──
  const { members, closed, opened } = useMemo(() => {
    if (byValue || !open) return { members: [], closed: [], opened: new Map<number, string>() };
    const all = withJoined(
      session.comandas.map((c) => c.id),
      pendings ?? [],
      open.map((c) => c.id),
    ).map((id) => session.comandas.find((c) => c.id === id) ?? { id, number: open.find((c) => c.id === id)?.number ?? 0 });
    return calcMembers(all, open);
  }, [byValue, session.comandas, open, pendings]);
  const memberIds = members.map((m) => m.id);
  const memberKey = memberIds.join();
  const realIds = members.filter((m) => !m.empty).map((m) => m.id);
  const live = members.filter((m) => !m.empty).map((m) => open?.find((c) => c.id === m.id)).filter((c): c is Comanda => !!c);
  // Mesa que virou várias contas no computador: cada uma tem os seus descontos
  const choices = useMemo(() => (open && pendings ? contaChoices(memberIds, pendings, open.map((c) => c.id)) : []), [memberKey, open, pendings]);
  const touched = choices.filter((c) => c.pending);
  const pending = touched.length === 1 ? touched[0].pending : null;
  // Fica guardado quem entrou na conta (depois de confirmado pelo servidor)
  useEffect(() => {
    if (!settled || byValue || closed.length || touched.length > 1 || !members.length) return;
    if (memberKey === session.comandas.map((c) => c.id).join() && members.every((m, i) => m.number === session.comandas[i].number)) return;
    const rn = realId(opened);
    patchSession(session.id, (s) => ({
      comandas: members.slice(0, MAX_COMANDAS_PER_CONTA).map((m) => ({ id: m.id, number: m.number })),
      owners: Object.fromEntries(Object.entries(s.owners).map(([k, v]) => [rn(k), v])),
      moves: Object.fromEntries(Object.entries(s.moves).map(([k, w]) => [rn(k), Object.fromEntries(Object.entries(w).map(([id, n]) => [rn(id), n]))])),
    }));
  }, [settled, memberKey, session.comandas, closed.length, touched.length]);

  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [ordersFailed, setOrdersFailed] = useState(false);
  const realKey = realIds.join();
  useEffect(() => {
    const offs = realIds.map((id) =>
      services.subscribeComandaOrders(
        id,
        (list) => setOrders((o) => ({ ...o, [id]: list })),
        (e) => {
          console.error("Erro ao ler os pedidos:", e);
          setOrdersFailed(true);
        },
      ),
    );
    return () => offs.forEach((off) => off());
    // realKey resume realIds
  }, [services, realKey]);

  // ── A conta, igual à do fechamento ──
  const service = session.serviceOn ?? pending?.options.service ?? true;
  const billRules = useMemo(() => (rules ? { ...rules, combos: (catalog ? closingCombos(catalog, rules) : rules.combos).filter((c) => c.active) } : null), [rules, catalog]);
  const bill = useMemo(() => {
    if (!ready || !billRules || !members.length || realIds.some((id) => !orders[id])) return null;
    const now = Date.now();
    const comandas: BillComanda[] = members.map((m) => ({
      id: m.id,
      number: m.number,
      table: m.table ?? 0,
      openedAt: m.openedAt ?? now,
      lines: m.empty ? [] : billLinesFromOrders(orders[m.id] ?? []),
      aniversariante: open?.find((c) => c.id === m.id)?.aniversariante === true,
    }));
    return computeBill(comandas, billRules, pending?.adjustments ?? [], { ...(pending?.options ?? DEFAULT_OPTIONS), service });
  }, [ready, billRules, members, orders, pending, service, open]);
  const total = byValue ? session.valueCents : (bill?.totalCents ?? 0);
  const loaded = byValue || !!bill;

  // ── A divisão ──
  const multi = members.length > 1;
  const mode: CalcMode = byValue ? (session.mode === "igual" ? "igual" : "livre") : session.mode === "comanda" && !multi ? "livre" : session.mode;
  const rn = realId(opened);
  const owners = opened.size ? Object.fromEntries(Object.entries(session.owners).map(([k, v]) => [rn(k), v])) : session.owners;
  const moves: ComandaMoves = useMemo(() => {
    if (!bill) return {};
    const fix = realId(opened);
    const mine = Object.fromEntries(Object.entries(session.moves).map(([k, w]) => [fix(k), Object.fromEntries(Object.entries(w).map(([id, n]) => [fix(id), n]))]));
    return cleanMoves(mine, bill.rows, memberIds);
  }, [bill, session.moves, opened, memberKey]);
  const shares = useMemo(() => {
    if (!loaded || total <= 0) return [];
    if (mode === "livre" || !bill) return calcShares(mode === "igual" ? { mode, totalCents: total, people: session.people } : { mode: "livre", totalCents: total });
    if (mode === "igual") return calcShares({ mode, totalCents: total, people: session.people });
    if (mode === "itens") return calcShares({ mode, bill, people: session.people, owners });
    return calcShares({ mode, bill, comandas: members, moves });
  }, [loaded, total, mode, bill, session.people, session.owners, opened, members, moves]);

  // Pagamento de comanda que já fechou ficou na conta dela
  const gone = (p: TablePayment) => closed.some((n) => comandaPart(n) === p.person);
  const mine = closed.length ? session.payments.filter((p) => !gone(p)) : session.payments;
  const fromComputer = useMemo(() => (pending ? computerPayments(pending.payments, session.payments) : []), [pending, session.payments]);
  const view = useMemo(() => tableView(total, shares, [...mine, ...fromComputer], mode), [total, shares, mine, fromComputer, mode]);
  const owing = view.parts.filter((p) => p.leftCents > 0);
  const done = loaded && shares.length > 0 && view.leftCents === 0;
  useEffect(() => {
    if (loaded && (session.totalCents !== total || session.leftCents !== view.leftCents)) patchSession(session.id, { totalCents: total, leftCents: view.leftCents });
  }, [loaded, total, view.leftCents, session.totalCents, session.leftCents, session.id]);

  // ── Vai para o computador ──
  const sendable = settled && !byValue && !!bill && !closed.length && touched.length <= 1 && realIds.length > 0;
  const doc = useMemo(
    () =>
      sendable
        ? tableSplitDocFrom({
            comandas: members.map((m) => ({ id: m.id, number: m.number })),
            mode,
            people: session.people,
            owners: mode === "itens" ? owners : {},
            moves: mode === "comanda" ? moves : {},
            service: session.serviceOn,
            payments: mine,
            totalCents: total,
            byUid: sender.uid,
            byName: sender.name,
          })
        : null,
    [sendable, members, mode, session.people, session.owners, moves, session.serviceOn, mine, total, sender.uid, sender.name],
  );
  const myId = ready && !byValue && !closed.length && touched.length <= 1 && realIds.length ? tableSplitId(realIds, members.filter((m) => m.empty).map((m) => m.number)) : null;
  const sync = useDivideSync({ session, myId, doc, realIds, numbers: members.map((m) => m.number), subscribe: services.subscribeTableSplits });
  const sendError = useSendErrors()[session.id];

  // ── O que abre por cima ──
  const [receiving, setReceiving] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [sheet, setSheet] = useState<"itens" | "comandas" | null>(null);
  const boardOn = board && !!bill && (mode === "comanda" || mode === "itens");
  useBackToClose(boardOn, () => setBoard(false), { esc: false });
  const part = view.parts.find((p) => p.label === receiving) ?? null;
  const [erase, setErase] = useState(false);
  useEffect(() => {
    if (!erase) return;
    const t = setTimeout(() => setErase(false), 3500);
    return () => clearTimeout(t);
  }, [erase]);
  const removePayment = (id: string) => patchSession(session.id, (s) => ({ payments: s.payments.filter((p) => p.id !== id), seen: addSeen(s.seen, [id]) }));

  const tables = [...new Set(members.map((m) => m.table).filter((t): t is number => t !== null))];
  const title = byValue ? "Dividir um valor" : joinNumbers(members.length ? members : session.comandas);
  const bar = <TopBar title={title} sub={byValue || !tables.length ? "Dividir conta" : `Dividir conta · mesa ${tables.join(", ")}`} onBack={onBack} />;
  const page = (children: React.ReactNode) => (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-6 sm:px-6">
      {bar}
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pt-4">{children}</div>
    </div>
  );

  // ── Fechou ou mudou no computador ──
  if (ready && settled && !byValue && touched.length > 1)
    return page(<ChooseConta title="Esta mesa foi separada em contas no computador. Qual delas?" choices={choices} refs={refs} onChoose={(_, p) => onSeparate(choices, choices.findIndex((c) => (c.pending?.id ?? null) === (p?.id ?? null)))} />);
  if (ready && settled && !byValue && !members.length) {
    const unsent = session.payments.filter((p) => !session.sentPayments.includes(p.id));
    return page(
      <>
        <p className="text-[17px] font-semibold text-primary-gold">Esta conta já foi fechada no computador.</p>
        {unsent.length > 0 && (
          <div role="alert" className="flex flex-col gap-2 rounded-xl border border-orange-300/40 bg-orange-300/[0.07] p-3.5">
            <p className="text-sm leading-snug text-orange-200">Recebido na mesa depois do último envio ({formatBRL(sum(unsent))}). Quem fechou precisa saber:</p>
            <ul className="flex flex-col">
              {unsent.map((p) => (
                <PaymentRow key={p.id} p={p} who />
              ))}
            </ul>
          </div>
        )}
        <button type="button" onClick={onDone} className="h-14 cursor-pointer rounded-2xl bg-primary-gold text-base font-bold text-primary-black">
          Concluir
        </button>
      </>,
    );
  }
  if (ready && settled && closed.length > 0)
    return page(
      <>
        <p className="text-[17px] font-semibold leading-snug text-primary-gold">
          {closed.length === 1 ? `A ${closed[0]} já foi fechada` : `As ${closed.join(", ")} já foram fechadas`} no computador.
        </p>
        {mine.length > 0 && <p className="text-sm leading-snug text-primary-gold/85">Os {formatBRL(sum(mine))} recebidos na mesa continuam nesta divisão. Se algum entrou na conta que fechou, é preciso apagar aqui.</p>}
        <button
          type="button"
          onClick={() =>
            patchSession(session.id, (s) => ({
              comandas: members.map((m) => ({ id: m.id, number: m.number })),
              payments: s.payments.filter((p) => !gone(p)),
              seen: addSeen(s.seen, s.payments.map((p) => p.id)),
            }))
          }
          className="h-14 cursor-pointer rounded-2xl bg-primary-gold px-4 text-base font-bold text-primary-black"
        >
          Continuar com {joinNumbers(members)}
        </button>
      </>,
    );

  const changed = pending ? pendingChanges(pending, live.map((c) => ({ ...c, orderCount: orders[c.id]?.length ?? c.orderCount }))) : [];
  const setMode = (m: CalcMode) => {
    change({ mode: m });
    setReceiving(null);
  };
  const setPeople = (n: number) => {
    const people = Math.min(MAX_SPLIT_PEOPLE, Math.max(2, n));
    change({ people, owners: Object.fromEntries(Object.entries(owners).map(([k, who]) => [k, who.filter((i) => i < people)] as const).filter(([, who]) => who.length)) });
  };
  const modeOptions = MODES.filter((m) => (byValue ? m.id === "livre" || m.id === "igual" : m.id !== "comanda" || multi));
  const movedCount = mode === "comanda" ? Object.keys(moves).length : Object.values(owners).filter((w) => w.length).length;

  // ── Quem paga o quê: a tela toda ──
  if (boardOn && bill)
    return (
      <BoardScreen
        title={mode === "comanda" ? "Quem paga o quê" : "Quem consumiu o quê"}
        rows={bill.rows}
        columns={mode === "comanda" ? members.map((m) => ({ id: m.id, label: String(m.number) })) : Array.from({ length: session.people }, (_, i) => ({ id: String(i), label: String(i + 1) }))}
        byComanda={mode === "comanda"}
        owners={owners}
        moves={moves}
        totals={shares.map((s) => s.cents)}
        onOwners={(o) => change({ owners: o })}
        onMoves={(m) => change({ moves: m })}
        onClose={() => setBoard(false)}
      />
    );

  const step = "flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-primary-gold/35 text-primary-gold active:bg-primary-gold/15 disabled:opacity-35";
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-5 sm:px-6">
        {bar}
        <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pt-4">
          {(failed || ordersFailed) && <Note tone="warn">Não foi possível ler tudo. Confira a internet antes de cobrar.</Note>}
          {!loaded ? (
            <div role="status" aria-label="Carregando a conta" className="flex flex-col gap-3">
              <span className="h-12 w-48 animate-pulse rounded-xl bg-primary-gold/10" />
              <span className="h-12 animate-pulse rounded-xl bg-primary-gold/10" />
              <span className="h-16 animate-pulse rounded-xl bg-primary-gold/10" />
            </div>
          ) : (
            <>
              <section aria-label="Total" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <span className="text-[38px] font-bold leading-none tabular-nums text-primary-gold">{formatBRL(total)}</span>
                  {bill && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={service}
                      aria-label={`Taxa de serviço de ${pct(bill.serviceBps)}`}
                      onClick={() => change({ serviceOn: !service })}
                      className="flex h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold text-primary-gold/90"
                    >
                      {pct(bill.serviceBps)}
                      <span className={`relative h-7 w-12 rounded-full transition-colors ${service ? "bg-primary-gold" : "bg-primary-gold/25"}`}>
                        <span className={`absolute top-1 h-5 w-5 rounded-full bg-primary-black transition-all ${service ? "left-6" : "left-1"}`} />
                      </span>
                    </button>
                  )}
                </div>
                {bill && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setSheet("itens")} className={quiet}>
                      Ver itens
                    </button>
                    <button type="button" onClick={() => setSheet("comandas")} className={quiet}>
                      {multi ? `${members.length} comandas` : "Juntar comanda"}
                    </button>
                  </div>
                )}
              </section>

              {changed.length > 0 && <Note tone="warn">Pedido novo depois da impressão ({changed.join(", ")}): vale o total daqui, não o do papel.</Note>}
              {pending && !changed.length && <Note>{pending.printedAt === null ? "Conta montada no computador, com os descontos de lá." : `Conta impressa às ${hour(pending.printedAt)}, com os descontos do computador.`}</Note>}
              {catalog === null && <Note tone="warn">Cardápio não carregou: algum combo pode não ter entrado no total.</Note>}
              {sync.following && !session.payments.length && <Note>Divisão de {sync.following}, atualizada ao vivo.</Note>}
              {sync.conflict && (
                <div role="alert" className="flex flex-col gap-2.5 rounded-xl border border-sky-300/35 bg-sky-300/[0.06] p-3">
                  <p className="text-sm leading-snug text-sky-100">
                    {sync.conflict.byName || "Outra pessoa"} dividiu esta conta de outro jeito: {MODES.find((m) => m.id === sync.conflict?.mode)?.label}
                    {sync.conflict.mode === "igual" || sync.conflict.mode === "itens" ? `, ${sync.conflict.people} pessoas` : ""}. Os pagamentos são os mesmos.
                  </p>
                  <div className="flex gap-2">
                    <button type="button" onClick={sync.useTheirs} className="h-11 flex-1 cursor-pointer rounded-xl bg-sky-200 px-3 text-sm font-bold text-primary-black">
                      Usar a outra
                    </button>
                    <button type="button" onClick={sync.keepMine} className="h-11 flex-1 cursor-pointer rounded-xl border border-sky-200/40 px-3 text-sm font-semibold text-sky-100">
                      Manter esta
                    </button>
                  </div>
                </div>
              )}
              {sync.crossing && (
                <div role="alert" className="flex flex-col gap-2.5 rounded-xl border border-orange-300/40 bg-orange-300/[0.07] p-3">
                  <p className="text-sm leading-snug text-orange-200">
                    {sync.crossing.byName || "Outra pessoa"} já recebeu {formatBRL(sum(sync.crossing.payments))} numa divisão de {sync.crossing.numbers.join(" + ")}. Receber aqui pode cobrar duas vezes.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const d = sync.crossing;
                      if (!d) return;
                      const list = [...refs(d.comandaIds.filter((id) => open?.some((c) => c.id === id))), ...d.emptyNumbers.map((n) => ({ id: `vazia:${n}`, number: n }))];
                      const p = choicesFor([...list, ...members]).filter((c) => c.pending);
                      onOpenConta(list, p.length === 1 ? p[0].pending : null);
                    }}
                    className="h-11 cursor-pointer rounded-xl border border-orange-200/50 px-3 text-sm font-semibold text-orange-100"
                  >
                    Abrir essa divisão
                  </button>
                </div>
              )}
              {view.overCents > 0 && <Note tone="warn">Recebido {formatBRL(view.overCents)} a mais que o total: conferir antes de fechar.</Note>}

              {total <= 0 ? (
                <p className="py-6 text-center text-[15px] text-primary-gold/85">Nada a cobrar nesta conta.</p>
              ) : (
                <>
                  <section aria-label="Como dividir" className="flex flex-col gap-3">
                    <div
                      role="radiogroup"
                      aria-label="Como dividir"
                      onKeyDown={(e) =>
                        radioKeys(
                          e,
                          modeOptions.map((m) => m.id),
                          mode,
                          setMode,
                        )
                      }
                      className="grid auto-cols-fr grid-flow-col rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-0.5"
                    >
                      {modeOptions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={mode === m.id}
                          tabIndex={mode === m.id ? 0 : -1}
                          onClick={() => mode !== m.id && setMode(m.id)}
                          className={`h-11 min-w-0 cursor-pointer rounded-[0.6rem] px-0.5 text-sm font-semibold transition-colors ${mode === m.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/85"}`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    {(mode === "igual" || mode === "itens") && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-[15px] text-primary-gold/90">
                          <LuUsers size={18} aria-hidden /> Pessoas
                        </span>
                        <span className="flex items-center">
                          <button type="button" aria-label="Uma pessoa a menos" disabled={session.people <= 2} onClick={() => setPeople(session.people - 1)} className={step}>
                            <LuMinus size={20} aria-hidden />
                          </button>
                          <span className="w-14 text-center text-2xl font-bold tabular-nums text-primary-gold" aria-live="polite">
                            {session.people}
                          </span>
                          <button type="button" aria-label="Uma pessoa a mais" disabled={session.people >= MAX_SPLIT_PEOPLE} onClick={() => setPeople(session.people + 1)} className={step}>
                            <LuPlus size={20} aria-hidden />
                          </button>
                        </span>
                      </div>
                    )}
                    {(mode === "comanda" || mode === "itens") && (
                      <button type="button" onClick={() => setBoard(true)} className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border border-primary-gold/30 px-3.5 py-2 text-left text-[15px] font-semibold text-primary-gold hover:border-primary-gold/60">
                        <LuListChecks size={18} className="shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1 leading-snug">
                          {mode === "comanda" ? "Dividir um item entre comandas" : "Marcar quem consumiu"}
                          {movedCount > 0 && <span className="block text-[13px] font-normal text-sky-200/90">{movedCount === 1 ? "1 item marcado" : `${movedCount} itens marcados`}</span>}
                        </span>
                        <LuChevronRight size={18} className="shrink-0 text-primary-gold/80" aria-hidden />
                      </button>
                    )}
                  </section>

                  <section aria-label="Quem paga quanto" className="flex flex-col gap-2">
                    {view.parts.map((p) => (
                      <PartRow key={p.label} part={p} onOpen={() => setReceiving(p.label)} />
                    ))}
                    {view.note && <p className="text-[13px] leading-snug text-primary-gold/85">{view.note}</p>}
                    {view.loose.length > 0 && (
                      <div className="rounded-xl border border-primary-gold/15 px-3.5 py-1.5">
                        <p className="pt-1 text-[13px] text-primary-gold/85">Já abatido do total:</p>
                        <ul className="flex flex-col divide-y divide-primary-gold/10">
                          {view.loose.map((p) => (
                            <PaymentRow key={p.id} p={p} who onRemove={() => removePayment(p.id)} />
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                {!byValue && total > 0 && <SendState session={session} error={sendError} possible={realIds.length > 0} onSend={() => patchSession(session.id, { shared: true, fresh: false })} />}
                {worthKeeping(session) && (
                  <button
                    type="button"
                    onClick={() => (erase ? onErase() : setErase(true))}
                    className={`flex h-11 cursor-pointer items-center gap-1.5 rounded-lg text-sm ${erase ? "bg-invalid-color/15 px-3 font-semibold text-invalid-color" : "text-primary-gold/85"}`}
                  >
                    <LuTrash2 size={16} aria-hidden /> {erase ? (session.payments.length ? `Apagar também os ${formatBRL(sum(session.payments))} recebidos?` : "Tocar de novo apaga") : "Apagar esta divisão"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {loaded && total > 0 && (
        <div className="shrink-0 border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 sm:px-6" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-3">
            {done ? (
              <span className="flex min-w-0 flex-1 items-center gap-2 text-[17px] font-bold text-emerald-300" role="status">
                <LuCheck size={22} aria-hidden /> Tudo recebido
              </span>
            ) : (
              <span className="flex min-w-0 flex-1 flex-col leading-tight" aria-live="polite">
                <span className="text-[13px] text-primary-gold/85">{view.paidCents > 0 ? `Falta · recebido ${formatBRL(view.paidCents)}` : "Falta"}</span>
                <span className="text-2xl font-bold tabular-nums text-primary-gold">{formatBRL(view.leftCents)}</span>
              </span>
            )}
            <button
              type="button"
              // Ainda não saiu do aparelho: fica guardada até chegar ao computador
              onClick={() => (done ? (session.outbox || sync.conflict ? onBack() : onDone()) : owing[0] && setReceiving(owing[0].label))}
              className="h-14 shrink-0 cursor-pointer rounded-2xl bg-primary-gold px-6 text-base font-bold text-primary-black active:scale-[0.98]"
            >
              {done ? "Concluir" : owing[0] && view.parts.length > 1 ? `Receber ${shortPart(owing[0].label)}` : "Receber"}
            </button>
          </div>
        </div>
      )}

      {part && (
        <ReceiveSheet
          key={part.label}
          part={part}
          others={owing.filter((p) => p.label !== part.label)}
          totalLeft={view.leftCents}
          count={session.payments.length}
          newId={newId}
          onAdd={(list) => patchSession(session.id, (s) => ({ payments: [...s.payments, ...list], fresh: false, shared: !byValue }))}
          onRemove={removePayment}
          onClose={() => setReceiving(null)}
        />
      )}
      {sheet === "itens" && bill && (
        <BottomSheet title="Itens da conta" subtitle={joinNumbers(members)} onClose={() => setSheet(null)}>
          <ul className="flex flex-col divide-y divide-primary-gold/10">
            {bill.rows
              .filter((r) => r.netCents > 0 || r.grossCents > 0)
              .map((r) => (
                <li key={r.key} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 leading-snug text-primary-gold/95">
                    {r.qty}x {r.label}
                    {r.detail && <span className="block text-[13px] text-primary-gold/80">{r.detail}</span>}
                  </span>
                  <span className="shrink-0 text-right tabular-nums text-primary-gold">
                    {formatBRL(r.netCents)}
                    {r.netCents < r.grossCents && <span className="block text-[13px] text-emerald-300/90 line-through">{formatBRL(r.grossCents)}</span>}
                  </span>
                </li>
              ))}
          </ul>
          <dl className="mt-2 flex flex-col gap-1 border-t border-primary-gold/20 pt-2.5 text-sm tabular-nums text-primary-gold/90">
            {bill.contaDiscountCents > 0 && <Sum label="Desconto na conta" value={`−${formatBRL(bill.contaDiscountCents)}`} />}
            <Sum label={`Serviço (${pct(bill.serviceBps)})`} value={service ? formatBRL(bill.serviceCents) : "não cobrar"} />
            <Sum label="Total" value={formatBRL(bill.totalCents)} strong />
          </dl>
        </BottomSheet>
      )}
      {sheet === "comandas" && (
        <BottomSheet title="Comandas desta conta" onClose={() => setSheet(null)}>
          <div className="flex flex-col gap-4 pb-1">
            <ul className="flex flex-col divide-y divide-primary-gold/10">
              {members.map((m) => {
                const lock =
                  members.length < 2
                    ? "única da conta"
                    : pending && pending.comandaIds.includes(m.id) && realIds.filter((id) => pending.comandaIds.includes(id)).length > 1
                      ? "junta no computador"
                      : session.payments.some((p) => p.person === comandaPart(m.number))
                        ? "já pagou"
                        : "";
                return (
                  <li key={m.id} className="flex min-h-12 items-center gap-3">
                    <span className="font-mono text-lg font-bold text-primary-gold">{m.number}</span>
                    <span className="min-w-0 flex-1 text-[13px] text-primary-gold/85">
                      {m.empty ? "só a entrada" : `mesa ${m.table}`}
                      {lock && ` · ${lock}`}
                    </span>
                    {!lock && (
                      <button
                        type="button"
                        aria-label={`Tirar a comanda ${m.number} desta conta`}
                        onClick={() => change({ comandas: members.filter((x) => x.id !== m.id).map((x) => ({ id: x.id, number: x.number })) })}
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-primary-gold/85 hover:text-invalid-color"
                      >
                        <LuX size={18} aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <ComandaField key={memberKey} open={open} rules={rules} onlyComanda autoFocus={!multi} onPick={(list) => addComandas(list)} />
          </div>
        </BottomSheet>
      )}
    </>
  );

  /** Põe mais comandas nesta conta (com as que o computador já juntou a elas). Devolve o motivo se não deu. */
  function addComandas(list: Picked[]): string | null {
    const fresh = list.filter((c) => !members.some((m) => m.id === c.id || m.number === c.number));
    if (!fresh.length) return list.length === 1 ? `A ${list[0].number} já está nesta conta.` : "Essas comandas já estão nesta conta.";
    const found = choicesFor([...members, ...fresh]);
    if (found.filter((c) => c.pending).length > 1) return "Está em outra conta no computador: para juntar, só no fechamento.";
    const all = refs([...new Set([...memberIds, ...found.flatMap((c) => c.ids)])]);
    if (all.length > MAX_COMANDAS_PER_CONTA) return `No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`;
    // Divisão que já estava em andamento só com as que entraram: os pagamentos vêm junto
    const inside = getStore().sessions.filter((s) => s.id !== session.id && s.source === "comandas" && s.comandas.every((c) => all.some((x) => x.id === c.id)));
    patchSession(session.id, (s) => ({
      comandas: all,
      mode: s.fresh && !s.payments.length ? "comanda" : s.mode,
      payments: [...s.payments, ...inside.flatMap((x) => x.payments).filter((p) => !s.payments.some((y) => y.id === p.id))],
      seen: addSeen(s.seen, inside.flatMap((x) => [...x.seen, ...x.sentPayments])),
      shared: s.shared || inside.some((x) => x.shared),
      fresh: false,
    }));
    inside.forEach((x) => removeSession(x.id));
    return null;
  }
}

function Sum({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "text-base font-bold text-primary-gold" : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Note({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  const Icon = tone === "warn" ? LuTriangleAlert : LuInfo;
  return (
    <p role={tone === "warn" ? "alert" : undefined} className={`flex items-start gap-2 text-[13px] leading-snug ${tone === "warn" ? "text-orange-200" : "text-primary-gold/85"}`}>
      <Icon size={15} className="mt-px shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Uma parte: quem, quanto e se já pagou. Tocar abre o recebimento. */
function PartRow({ part, onOpen }: { part: TablePart; onOpen: () => void }) {
  const paid = part.leftCents === 0;
  const free = paid && part.paidCents === 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={free}
      className={`flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition-colors disabled:cursor-default ${
        free ? "border-primary-gold/12" : paid ? "border-emerald-300/30 bg-emerald-300/[0.05]" : "border-primary-gold/30 bg-primary-gold/[0.05] hover:border-primary-gold/70 active:bg-primary-gold/15"
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-col leading-snug">
        <span className="text-[15px] font-semibold text-primary-gold">{part.label === WHOLE_PART ? "Conta inteira" : part.label}</span>
        {!paid && part.paidCents > 0 && (
          <span className="text-[13px] text-primary-gold/85">
            pagou {formatBRL(part.paidCents)} de {formatBRL(part.cents)}
          </span>
        )}
        {part.changeCents > 0 && <span className="text-[13px] text-primary-gold/85">troco {formatBRL(part.changeCents)}</span>}
      </span>
      {free ? (
        <span className="text-sm text-primary-gold/80">nada a pagar</span>
      ) : paid ? (
        <span className="flex shrink-0 items-center gap-1.5 text-[17px] font-semibold tabular-nums text-emerald-300">
          <LuCheck size={18} aria-label="Pago" /> {formatBRL(part.paidCents)}
        </span>
      ) : (
        <span className="shrink-0 text-xl font-bold tabular-nums text-primary-gold">{formatBRL(part.leftCents)}</span>
      )}
    </button>
  );
}

/** O fechamento já sabe desta divisão? */
function SendState({ session, error, possible, onSend }: { session: DivideSession; error?: string; possible: boolean; onSend: () => void }) {
  const line = "flex min-h-11 items-center gap-1.5 text-[13px] leading-snug";
  if (!possible) return <span className={`${line} text-primary-gold/85`}>Vai para o fechamento quando alguma comanda for aberta.</span>;
  if (!session.shared)
    return (
      <button type="button" onClick={onSend} className="flex h-11 cursor-pointer items-center gap-1.5 text-sm text-primary-gold/85">
        <LuSend size={16} aria-hidden /> Mandar para o fechamento
      </button>
    );
  if (session.outbox)
    return error ? (
      <span role="alert" className={`${line} min-w-0 flex-1 basis-56 text-orange-200`}>
        <LuCloudOff size={16} className="shrink-0" aria-hidden /> {error}
      </span>
    ) : (
      <span className={`${line} text-primary-gold/85`}>
        <LuLoaderCircle size={15} className="animate-spin" aria-hidden /> Mandando para o fechamento…
      </span>
    );
  return (
    <span role="status" className={`${line} text-emerald-300/90`}>
      <LuCheck size={15} aria-hidden /> No fechamento{session.sentAt ? ` às ${hour(session.sentAt)}` : ""}
    </span>
  );
}

/** Quem paga cada item, na tela toda: o mesmo quadro do fechamento, com os totais no pé. */
function BoardScreen({
  title,
  rows,
  columns,
  byComanda,
  owners,
  moves,
  totals,
  onOwners,
  onMoves,
  onClose,
}: {
  title: string;
  rows: BillRow[];
  columns: { id: string; label: string }[];
  byComanda: boolean;
  owners: Record<string, number[]>;
  moves: ComandaMoves;
  totals: number[];
  onOwners: (o: Record<string, number[]>) => void;
  onMoves: (m: ComandaMoves) => void;
  onClose: () => void;
}) {
  const ids = columns.map((c) => c.id);
  // O que ficou com outra conta do grupo não se mexe aqui: só a parte desta
  const list = rows.filter((r) => r.netCents > 0).map((r) => (r.share?.dir === "out" ? { ...r, share: undefined } : r));
  const order = (r: BillRow) => rowOwner(r, ids) ?? 99;
  return (
    <ShortcutLayer>
      <LayerKeydown
        onKey={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onClose();
        }}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-5 sm:px-6">
        <TopBar title={title} onBack={onClose} />
        <div className="mx-auto w-full max-w-3xl pt-3">
          <SplitBoard
            rows={byComanda ? [...list].sort((a, b) => order(a) - order(b)) : list}
            columns={columns}
            totals={totals}
            units={byComanda}
            groupOf={
              byComanda
                ? (r) => {
                    const o = rowOwner(r, ids);
                    return o === null ? "Da conta toda" : `Da ${columns[o]?.label}`;
                  }
                : undefined
            }
            help={byComanda ? "Aceso é quem paga. Para dividir um item, acenda as outras comandas." : "Acenda quem consumiu cada item. Tudo aceso: o valor é dividido por todos."}
            weightsOf={(r) => {
              if (!byComanda) {
                const who = owners[r.key] ?? [];
                return { weights: columns.map((_, i) => (!who.length || who.includes(i) ? 1 : 0)), moved: false };
              }
              const m = moves[r.key];
              const o = rowOwner(r, ids);
              return { weights: ids.map((id, i) => (m ? (m[id] ?? 0) : o === null || i === o ? 1 : 0)), moved: !!m };
            }}
            onWeights={(r, w) => {
              if (!byComanda) {
                const who = (w ?? []).flatMap((x, i) => (x ? [i] : []));
                return onOwners({ ...owners, [r.key]: who.length === columns.length ? [] : who });
              }
              const next = { ...moves };
              if (w?.some(Boolean)) next[r.key] = Object.fromEntries(ids.map((id, i) => [id, w[i]] as const).filter(([, x]) => x > 0));
              else delete next[r.key];
              onMoves(next);
            }}
            onReset={() => (byComanda ? onMoves({}) : onOwners({}))}
          />
        </div>
      </div>
      <div className="shrink-0 border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 sm:px-6" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
          <span className="flex max-h-24 min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 overflow-y-auto" aria-live="polite">
            {columns.map((c, i) => (
              <span key={c.id} className="flex items-baseline gap-1.5 text-sm tabular-nums">
                <span className="text-primary-gold/85">{c.label}</span>
                <strong className="text-primary-gold">{formatBRL(totals[i] ?? 0)}</strong>
              </span>
            ))}
          </span>
          <button type="button" onClick={onClose} className="h-14 shrink-0 cursor-pointer rounded-2xl bg-primary-gold px-6 text-base font-bold text-primary-black active:scale-[0.98]">
            Pronto
          </button>
        </div>
      </div>
    </ShortcutLayer>
  );
}
