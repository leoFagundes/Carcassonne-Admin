"use client";

/**
 * Calculadora do garçom: divide a conta na mesa, com a maquininha na mão.
 * Não lança nem fecha nada. Passos na tela:
 *   1. O que dividir: comandas (1001 · 1001,1002 · m42) ou um valor digitado.
 *   2. A conta: itens, descontos do computador (se ele já montou a conta) e
 *      a taxa de serviço, que dá para tirar se o cliente não quiser.
 *   3. Como dividir: igual, por item ou por comanda (com meia pizza etc.) e
 *      valores fixos ("Ana paga R$ 50", "R$ 30 da parte da 1002").
 *   4. Cada um paga: pagamentos de cada parte (dinheiro com troco, cartão,
 *      Pix…) e redividir o que falta.
 * O estado fica guardado no aparelho por 6 h (calcStore.ts). "Levar para o
 * fechamento" grava a divisão e os pagamentos para quem fecha usar
 * (tableSplit.ts); é a única escrita no banco desta tela.
 * Tudo por teclado: Enter põe a comanda, Tab passa pelos botões.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LuCalculator,
  LuCheck,
  LuChevronDown,
  LuEqual,
  LuInfo,
  LuLink,
  LuListChecks,
  LuReceiptText,
  LuRotateCcw,
  LuSend,
  LuX,
} from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import {
  billLinesFromOrders,
  computeBill,
  type BillComanda,
  type BillOptions,
} from "@/pedidos/bill";
import {
  calcMembers,
  calcShares,
  emptyId,
  matchingPending,
  withJoined,
} from "@/pedidos/calculator";
import { cleanMoves, type ComandaMoves } from "@/pedidos/comandaSplit";
import { entradaPriceFor, type ClosingRules } from "@/pedidos/closingRules";
import { MAX_COMANDAS_PER_CONTA, ofPart, type SplitShare } from "@/pedidos/contas";
import {
  cleanLiveQuery,
  liveTargets,
  missingNumbers,
  parseLiveQuery,
  type LiveQuery,
} from "@/pedidos/liveSearch";
import { parseTablesInput } from "@/pedidos/tableLaunch";
import { CALC_STORE_KEY, parseCalcSaved, type CalcSaved } from "@/pedidos/calcStore";
import { closingCombos, type ComboCatalog } from "@/pedidos/manualCombo";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { pendingChanges, type PendingConta } from "@/pedidos/pendingConta";
import { redivide, sharesWithContributions, tableParts, type Contribution, type TablePayment } from "@/pedidos/tablePay";
import { tableSplitDocFrom } from "@/pedidos/tableSplit";
import { formatBRL } from "@/rental/money";
import type {
  subscribeComandaOrders,
  subscribeOpenComandas,
} from "@/services/repositories/ComandaRepository";
import type {
  subscribeClosingRules,
  subscribePendingContas,
} from "@/services/repositories/ContaRepository";
import type { loadSaleCatalog } from "@/services/repositories/SaleCatalogRepository";
import type { sendTableSplit } from "@/services/repositories/TableSplitRepository";
import ComandaMovesEditor from "../pedidos/fechar/comandaMoves";
import { ItemOwners, People, radioKeys } from "../pedidos/fechar/splitParts";
import { FixedValues, PaymentLine, Redivide } from "./tablePayments";
import { PartTickets, partTone, ReceiveSheet } from "./tableTickets";

export type CalculatorServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePendingContas: typeof subscribePendingContas;
  loadSaleCatalog: typeof loadSaleCatalog;
  sendTableSplit: typeof sendTableSplit;
};

type Source = "comandas" | "valor";
type Mode = "igual" | "itens" | "comanda";

const card =
  "flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5";
const hour = (ms: number | null) =>
  ms === null
    ? ""
    : new Date(ms).toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      });
const newId = () => Math.random().toString(36).slice(2, 10);
const DEFAULT_OPTIONS: BillOptions = {
  service: true,
  autoCombos: true,
  consumo: true,
  skipCombos: [],
};

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  small = false,
}: {
  label: string;
  options: { id: T; label: string; disabled?: boolean; hint?: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  small?: boolean;
}) {
  const ids = options.filter((o) => !o.disabled).map((o) => o.id);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => radioKeys(e, ids, value, onChange)}
      className={`grid gap-1 border border-primary-gold/15 bg-primary-black/40 p-1 ${small ? "rounded-full" : "rounded-2xl"}`}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          tabIndex={value === o.id ? 0 : -1}
          disabled={o.disabled}
          title={o.disabled ? o.hint : undefined}
          onClick={() => onChange(o.id)}
          className={`flex cursor-pointer items-center justify-center gap-1 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${small ? "h-8 rounded-full px-3 text-xs" : "min-h-14 flex-col rounded-xl px-1 text-[13px] leading-tight sm:text-sm"} ${
            value === o.id
              ? "bg-primary-gold text-primary-black"
              : "text-primary-gold/65 hover:text-primary-gold"
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function CalculatorScreen({
  services,
  initialNumbers = [],
  sender = null,
}: {
  services: CalculatorServices;
  initialNumbers?: number[];
  /** Quem está usando (vai na divisão levada para o fechamento). */
  sender?: { uid: string; name: string } | null;
}) {
  // ── Dados (só leitura) ──
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [pendings, setPendings] = useState<PendingConta[]>([]);
  const [catalog, setCatalog] = useState<ComboCatalog | null>(null);
  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const fail = (what: string) => (e: Error) => {
      console.error(`Erro ao ler ${what}:`, e);
      setFailed(true);
    };
    const offs = [
      services.subscribeOpenComandas(setOpen, fail("as comandas abertas")),
      services.subscribeClosingRules(setRules, fail("as regras do fechamento")),
      services.subscribePendingContas(setPendings, (e) =>
        console.error("Erro ao ler as contas montadas:", e),
      ),
    ];
    services
      .loadSaleCatalog()
      .then(setCatalog)
      .catch((e) => console.error("Erro ao ler o cardápio (combos):", e));
    return () => offs.forEach((off) => off());
  }, [services]);

  // ── 1. O que dividir ──
  const [source, setSource] = useState<Source>("comandas");
  // O campo: por comanda ("1001", "1001,1002") ou por mesa ("42", "1,2"), no teclado numérico
  const [addBy, setAddBy] = useState<"comanda" | "mesa">("comanda");
  const [ids, setIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [queryErr, setQueryErr] = useState("");
  const [notice, setNotice] = useState("");
  const [valueText, setValueText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const openIds = useMemo(() => (open ?? []).map((c) => c.id), [open]);
  // Número sem comanda aberta (não pediu nada): pergunta antes de contar só a entrada
  const [askEmpty, setAskEmpty] = useState<number[]>([]);
  const addNumbers = (text: string, confirmEmpty = false): boolean => {
    const tablesIn = addBy === "mesa" ? parseTablesInput(text) : null;
    if (addBy === "mesa" && !tablesIn) {
      setQueryErr("Digite a mesa (ex.: 42), ou 1,2 para mesas juntas.");
      return false;
    }
    const parsed: LiveQuery = tablesIn ? { kind: "mesa", tables: tablesIn } : parseLiveQuery(text);
    const list = open ?? [];
    let found: Comanda[] = [];
    let freshEmpty: number[] = [];
    if (parsed.kind === "uma" || parsed.kind === "varias") {
      const nums = parsed.kind === "uma" ? [parsed.number] : parsed.numbers;
      if (nums.length > MAX_COMANDAS_PER_CONTA) {
        setQueryErr(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
        return false;
      }
      const notOpen = missingNumbers(parsed, list);
      freshEmpty = notOpen.filter((n) => !ids.includes(emptyId(n)));
      if (freshEmpty.length) {
        if (!rules?.entrada.enabled) {
          setQueryErr(
            freshEmpty.length === 1
              ? `A comanda ${freshEmpty[0]} não está aberta.`
              : `As comandas ${freshEmpty.join(", ")} não estão abertas.`,
          );
          return false;
        }
        // Enter de novo (ou o botão) confirma
        if (!confirmEmpty && askEmpty.join() !== freshEmpty.join()) {
          setAskEmpty(freshEmpty);
          setQueryErr("");
          setNotice("");
          return false;
        }
      }
      found = nums
        .filter((n) => !notOpen.includes(n))
        .map((n) => list.find((c) => c.number === n))
        .filter((c): c is Comanda => !!c);
    } else {
      const { comandas, error } = liveTargets(parsed, list);
      if (error) {
        setQueryErr(error);
        return false;
      }
      found = comandas;
    }
    const fresh = [
      ...found.map((c) => c.id),
      ...freshEmpty.map(emptyId),
    ].filter((id) => !ids.includes(id));
    setAskEmpty([]);
    if (!fresh.length) {
      setQueryErr(
        found.length + freshEmpty.length === 1
          ? `A comanda ${found[0]?.number ?? freshEmpty[0]} já está na conta.`
          : "Essas comandas já estão na conta.",
      );
      return false;
    }
    const before = [...ids, ...fresh];
    const next = withJoined(before, pendings, openIds).slice(
      0,
      MAX_COMANDAS_PER_CONTA,
    );
    const extra = next
      .filter((id) => !before.includes(id))
      .map((id) => open?.find((c) => c.id === id)?.number);
    setIds(next);
    setQueryErr("");
    setNotice(
      extra.length
        ? `${extra.length === 1 ? `A ${extra[0]} entrou junto: está` : `As ${extra.join(", ")} entraram juntas: estão`} na mesma conta montada no computador.`
        : "",
    );
    return true;
  };
  // Veio da consulta do Lançar (?c=12): põe quando a lista chegar
  const seeded = useRef(false);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (!restored || seeded.current || !open || !initialNumbers.length) return;
    seeded.current = true;
    addNumbers(initialNumbers.join(","));
    // addNumbers lê o estado atual; roda uma vez, quando a lista chega
  }, [open, restored]);

  // Comandas da conta: as abertas e as que só pagam a entrada (não pediram nada)
  const { ids: liveIds, members } = useMemo(
    () => calcMembers(ids, open ?? []),
    [ids, open],
  );
  const selected = useMemo(
    () =>
      members
        .filter((m) => !m.empty)
        .map((m) => open?.find((c) => c.id === m.id))
        .filter((c): c is Comanda => !!c),
    [members, open],
  );
  // Comanda que fechou no meio sai; a "só entrada" que abriu de verdade vira a real
  useEffect(() => {
    if (open && liveIds.join() !== ids.join()) setIds(liveIds);
  }, [open, liveIds, ids]);
  const remove = (id: string) => {
    setIds((list) => list.filter((x) => x !== id));
    setNotice("");
  };

  useEffect(() => {
    const offs = selected.map((c) =>
      services.subscribeComandaOrders(
        c.id,
        (list) => setOrders((o) => ({ ...o, [c.id]: list })),
        (e) => {
          console.error("Erro ao ler os pedidos:", e);
          setFailed(true);
        },
      ),
    );
    return () => offs.forEach((off) => off());
    // Assina de novo só quando muda o conjunto de comandas
  }, [services, selected.map((c) => c.id).join()]);

  // ── 2. A conta ──
  const pending = useMemo(
    () =>
      selected.length
        ? matchingPending(
            selected.map((c) => c.id),
            pendings,
          )
        : null,
    [selected, pendings],
  );
  const [serviceOn, setServiceOn] = useState<boolean | null>(null);
  const service = serviceOn ?? pending?.options.service ?? true;
  const billRules = useMemo(
    () =>
      rules
        ? {
            ...rules,
            combos: catalog
              ? closingCombos(catalog, rules).filter((c) => c.active)
              : rules.combos,
          }
        : null,
    [rules, catalog],
  );
  const loadingOrders = selected.some((c) => !orders[c.id]);
  const bill = useMemo(() => {
    if (!billRules || !members.length || loadingOrders) return null;
    const now = Date.now();
    // A "só entrada" não tem itens: paga a entrada de hoje
    const comandas: BillComanda[] = members.map((m) => ({
      id: m.id,
      number: m.number,
      table: m.table ?? 0,
      openedAt: m.openedAt ?? now,
      lines: m.empty ? [] : billLinesFromOrders(orders[m.id] ?? []),
      aniversariante: open?.find((c) => c.id === m.id)?.aniversariante === true,
    }));
    return computeBill(comandas, billRules, pending?.adjustments ?? [], {
      ...(pending?.options ?? DEFAULT_OPTIONS),
      service,
    });
  }, [billRules, members, loadingOrders, orders, pending, service, open]);
  const changedSincePrint =
    pending && pending.printedAt !== null
      ? pendingChanges(
          pending,
          selected.map((c) => ({
            ...c,
            orderCount: orders[c.id]?.length ?? c.orderCount,
          })),
        )
      : [];
  const [showItems, setShowItems] = useState(false);
  const valueCents = parseAmountExpr(valueText) ?? 0;
  const total = source === "valor" ? valueCents : (bill?.totalCents ?? 0);

  // ── 3. Como dividir ──
  const [mode, setMode] = useState<Mode>("igual");
  const [people, setPeople] = useState(2);
  const [owners, setOwners] = useState<Record<string, number[]>>({});
  const [moves, setMoves] = useState<ComandaMoves>({});
  // Conta montada no computador já dividida: começa como lá
  const prefilled = useRef<string | null>(null);
  const restoredSplit = useRef(false);
  useEffect(() => {
    if (!pending || prefilled.current === pending.id) return;
    prefilled.current = pending.id;
    // Voltou do aparelho: a divisão de lá vale
    if (restoredSplit.current) return;
    const s = pending.split;
    if (
      s.mode === "igual" ||
      s.mode === "itens" ||
      (s.mode === "comanda" && pending.comandaIds.length > 1)
    )
      setMode(s.mode);
    setPeople(s.people);
    setOwners(s.owners);
    setMoves(s.moves);
  }, [pending]);
  const multi = source === "comandas" && members.length > 1;
  const effMode: Mode =
    source === "valor"
      ? "igual"
      : mode === "comanda" && !multi
        ? "igual"
        : mode;
  const comandaRefs = useMemo(
    () => members.map((m) => ({ id: m.id, number: m.number })),
    [members],
  );
  const liveMoves = useMemo(
    () => (bill ? cleanMoves(moves, bill.rows, liveIds) : {}),
    [bill, moves, liveIds],
  );

  const baseShares: SplitShare[] = useMemo(() => {
    if (total <= 0) return [];
    if (effMode === "igual")
      return calcShares({ mode: "igual", totalCents: total, people });
    if (!bill) return [];
    if (effMode === "itens")
      return calcShares({ mode: "itens", bill, people, owners });
    return calcShares({
      mode: "comanda",
      bill,
      comandas: comandaRefs,
      moves: liveMoves,
    });
  }, [total, effMode, people, bill, owners, comandaRefs, liveMoves]);

  // Valores fixos e pagamentos na mesa (tablePay.ts)
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [payments, setPayments] = useState<TablePayment[]>([]);
  const shares = useMemo(
    () => sharesWithContributions(baseShares, contributions),
    [baseShares, contributions],
  );
  const { parts, loose, paidCents } = useMemo(
    () => tableParts(shares, payments),
    [shares, payments],
  );
  const left = Math.max(0, total - paidCents);
  const applyRedivide = (n: number) => {
    const r = redivide(shares, payments, n, () => newId());
    setContributions(r.contributions);
    setMode("igual");
    setPeople(n);
    setOwners({});
    setMoves({});
  };

  // ── Guardado no aparelho (6 h): recarregar não perde nada ──
  const seed = initialNumbers.join(",");
  const seedRef = useRef(seed);
  useEffect(() => {
    try {
      const saved = parseCalcSaved(
        localStorage.getItem(CALC_STORE_KEY),
        Date.now(),
      );
      // Veio por um link com outras comandas: começa do zero
      if (saved && (!seed || saved.seed === seed)) {
        seedRef.current = saved.seed;
        setSource(saved.source);
        setIds(saved.ids);
        setValueText(saved.valueText);
        setServiceOn(saved.serviceOn);
        setMode(saved.mode);
        setPeople(saved.people);
        setOwners(saved.owners);
        setMoves(saved.moves);
        setContributions(saved.contributions);
        setPayments(saved.payments);
        if (saved.ids.length) seeded.current = true;
        restoredSplit.current = true;
      }
    } catch {
      // Sem localStorage (aba anônima etc.): segue sem guardar
    }
    setRestored(true);
    // Só ao abrir a tela
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      if (!ids.length && !valueText && !payments.length) {
        localStorage.removeItem(CALC_STORE_KEY);
        return;
      }
      const data: CalcSaved = {
        v: 1,
        savedAt: Date.now(),
        seed: seedRef.current,
        source,
        ids,
        valueText,
        serviceOn,
        mode,
        people,
        owners,
        moves,
        contributions,
        payments,
      };
      localStorage.setItem(CALC_STORE_KEY, JSON.stringify(data));
    } catch {
      // Cheio ou bloqueado: só não guarda
    }
  }, [
    restored,
    source,
    ids,
    valueText,
    serviceOn,
    mode,
    people,
    owners,
    moves,
    contributions,
    payments,
  ]);

  // ── Levar para o fechamento ──
  const splitDoc = useMemo(
    () =>
      source === "comandas" && selected.length && sender && bill && shares.length
        ? tableSplitDocFrom({
            comandas: members.map((m) => ({ id: m.id, number: m.number })),
            mode: effMode,
            people,
            owners: effMode === "itens" ? owners : {},
            moves: effMode === "comanda" ? liveMoves : {},
            contributions,
            payments,
            totalCents: total,
            byUid: sender.uid,
            byName: sender.name,
          })
        : null,
    [source, selected, sender, bill, shares, members, effMode, people, owners, liveMoves, contributions, payments, total],
  );
  const splitKey = splitDoc ? JSON.stringify(splitDoc) : "";
  const [sent, setSent] = useState<{ key: string; at: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const send = async () => {
    if (!splitDoc || sending) return;
    setSending(true);
    setSendErr("");
    try {
      await services.sendTableSplit(splitDoc);
      setSent({ key: splitKey, at: Date.now() });
    } catch (e) {
      console.error("Erro ao levar a divisão para o fechamento:", e);
      setSendErr(
        (e as { code?: string })?.code === "permission-denied"
          ? "Sem permissão para levar a divisão (precisa de Lançar pedidos ou Fechar contas)."
          : "Não foi possível mandar. Confira a internet e tente de novo.",
      );
    } finally {
      setSending(false);
    }
  };

  // Recomeçar com pagamentos lançados: pede para tocar de novo
  const [confirmRestart, setConfirmRestart] = useState(false);
  useEffect(() => {
    if (!confirmRestart) return;
    const t = setTimeout(() => setConfirmRestart(false), 3500);
    return () => clearTimeout(t);
  }, [confirmRestart]);

  const restart = () => {
    if (payments.length && !confirmRestart) return setConfirmRestart(true);
    setConfirmRestart(false);
    setIds([]);
    setQuery("");
    setQueryErr("");
    setNotice("");
    setAskEmpty([]);
    setValueText("");
    setServiceOn(null);
    setMode("igual");
    setPeople(2);
    setOwners({});
    setMoves({});
    setContributions([]);
    setPayments([]);
    setSent(null);
    setSendErr("");
    seedRef.current = "";
    restoredSplit.current = false;
    prefilled.current = null;
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const hasSomething =
    source === "valor" ? valueCents > 0 : members.length > 0;
  const itemRows =
    bill?.rows.filter((r) => r.netCents > 0 || r.grossCents > 0) ?? [];
  // Cobrança aberta (gaveta): a parte pelo nome
  const [receiving, setReceiving] = useState<string | null>(null);
  const receivingPart = parts.find((p) => p.label === receiving) ?? null;
  const allPaid = shares.length > 0 && left === 0;
  // Barra de baixo → a próxima ficha que deve (rola até ela e abre a cobrança)
  const partsRef = useRef<HTMLElement>(null);
  const nextOpen = parts.find((p) => p.leftCents > 0) ?? null;
  const goReceive = () => {
    partsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (nextOpen) setReceiving(nextOpen.label);
  };

  return (
    <div
      className={`mx-auto flex min-h-full w-full max-w-xl flex-col gap-3 pt-1 sm:px-4 sm:pt-3 ${total > 0 && hasSomething ? "max-md:pb-24" : ""}`}
    >
      {/* No celular o botão do menu (fixo no canto) fica à esquerda: o título dá espaço */}
      <header className="flex min-h-10 items-center gap-3 max-md:pl-10">
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-gold/15 text-primary-gold sm:flex">
          <LuCalculator size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <h1 className="text-lg font-bold text-primary-gold">Calculadora</h1>
          <p className="text-xs text-primary-gold/55">
            Dividir e receber na mesa.
          </p>
        </div>
        {hasSomething && (
          <button
            type="button"
            onClick={restart}
            aria-label={
              confirmRestart
                ? "Tocar de novo apaga a conta e os pagamentos desta tela"
                : "Recomeçar"
            }
            className={`flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs ${confirmRestart ? "border-orange-300/60 text-orange-200" : "border-primary-gold/25 text-primary-gold/70 hover:border-primary-gold"}`}
          >
            <LuRotateCcw size={15} />
            {confirmRestart ? (
              "Apagar tudo?"
            ) : (
              <span className="hidden sm:inline">Recomeçar</span>
            )}
          </button>
        )}
      </header>

      {failed && (
        <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-sm text-orange-200">
          Não foi possível ler tudo. Confira a internet e recarregue a página.
        </p>
      )}

      {/* ── A conta: comandas (ou valor) e o total ── */}
      <section
        className="flex flex-col gap-3 overflow-hidden rounded-3xl border border-primary-gold/20 bg-gradient-to-b from-primary-gold/[0.08] to-secondary-black/60 p-3.5"
        aria-label="A conta"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
            A conta
          </span>
          <Segmented<Source>
            label="O que dividir"
            small
            value={source}
            onChange={setSource}
            options={[
              { id: "comandas", label: "Comandas" },
              { id: "valor", label: "Valor" },
            ]}
          />
        </div>

        {source === "comandas" ? (
          <>
            <div className="flex items-center gap-2">
              <span className="text-xs text-primary-gold/50">Pôr por</span>
              <Segmented<"comanda" | "mesa">
                label="Pôr por comanda ou por mesa"
                small
                value={addBy}
                onChange={(v) => {
                  setAddBy(v);
                  setQuery("");
                  setQueryErr("");
                  setAskEmpty([]);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                options={[
                  { id: "comanda", label: "Comanda" },
                  { id: "mesa", label: "Mesa" },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {members.map((c) => (
                <span
                  key={c.id}
                  className={`flex h-11 items-center gap-1 rounded-full border pl-3.5 pr-1 ${
                    c.empty
                      ? "border-dashed border-amber-300/45 bg-amber-300/[0.06]"
                      : "border-primary-gold/30 bg-primary-black/40"
                  }`}
                >
                  <span className="font-mono text-base font-bold text-primary-gold">
                    {c.number}
                  </span>
                  <span
                    className={`text-[10px] ${c.empty ? "text-amber-200/80" : "text-primary-gold/45"}`}
                  >
                    {c.empty ? "só entrada" : `m${c.table}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(c.id)}
                    aria-label={`Tirar a comanda ${c.number}`}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-primary-gold/45 hover:bg-primary-gold/10 hover:text-primary-gold"
                  >
                    <LuX size={14} />
                  </button>
                </span>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (addNumbers(query)) setQuery("");
                }}
                className={`flex h-11 min-w-[9rem] flex-1 items-center gap-1 rounded-full border bg-primary-black/50 pl-4 pr-1 focus-within:border-primary-gold ${queryErr ? "border-orange-300/60" : "border-primary-gold/30"}`}
              >
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => {
                    setQuery(cleanLiveQuery(e.target.value));
                    setQueryErr("");
                    setAskEmpty([]);
                  }}
                  inputMode="decimal"
                  enterKeyHint="go"
                  autoComplete="off"
                  placeholder={addBy === "mesa" ? "Nº da mesa" : members.length ? "+ comanda" : "Nº da comanda"}
                  aria-label={addBy === "mesa" ? "Número da mesa (1,2 para mesas juntas)" : "Número da comanda (1001,1002 junta as duas)"}
                  aria-invalid={!!queryErr}
                  className="h-full min-w-0 flex-1 bg-transparent font-mono text-lg font-bold text-primary-gold outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-primary-gold/40"
                />
                <button
                  type="submit"
                  disabled={!query.trim() || !open}
                  aria-label={addBy === "mesa" ? "Pôr as comandas da mesa" : "Pôr a comanda"}
                  className="flex h-9 shrink-0 cursor-pointer items-center rounded-full bg-primary-gold px-4 text-sm font-bold text-primary-black hover:brightness-105 disabled:opacity-30"
                >
                  Pôr
                </button>
              </form>
            </div>
            {!members.length && !queryErr && !askEmpty.length && (
              <p className="-mt-1 text-xs text-primary-gold/45">
                {addBy === "mesa" ? "42 põe as comandas abertas da mesa 42 · 1,2 as das mesas 1 e 2" : "1001,1002 junta as duas · Mesa, em cima, põe a mesa inteira"}
              </p>
            )}
            {queryErr && (
              <p role="alert" className="-mt-1 text-sm text-orange-200">
                {queryErr}
              </p>
            )}
            {askEmpty.length > 0 && rules && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-2xl border border-amber-300/35 bg-amber-300/[0.07] px-3 py-2.5"
              >
                <p className="text-sm text-amber-100">
                  {askEmpty.length === 1
                    ? `A ${askEmpty[0]} não está aberta (não pediu nada).`
                    : `As ${askEmpty.join(", ")} não estão abertas (não pediram nada).`}{" "}
                  Contar só a entrada ({formatBRL(entradaPriceFor(rules, Date.now()))}
                  {askEmpty.length > 1 ? " cada" : ""})?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (addNumbers(query, true)) setQuery("");
                      inputRef.current?.focus();
                    }}
                    className="h-11 flex-1 cursor-pointer rounded-xl bg-amber-300 px-3 text-sm font-bold text-primary-black hover:brightness-105"
                  >
                    Contar só a entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAskEmpty([]);
                      inputRef.current?.focus();
                    }}
                    className="h-11 cursor-pointer rounded-xl border border-primary-gold/30 px-3 text-sm text-primary-gold/80 hover:border-primary-gold"
                  >
                    Cancelar
                  </button>
                </div>
                <p className="text-[11px] text-amber-100/60">
                  Enter de novo também confirma. Nada é aberto no sistema.
                </p>
              </div>
            )}
            {notice && (
              <p className="-mt-1 flex items-start gap-1.5 text-xs text-sky-200/85">
                <LuLink size={13} className="mt-0.5 shrink-0" /> {notice}
              </p>
            )}
          </>
        ) : (
          <label className="flex flex-col items-center gap-1 py-1">
            <span className="flex items-baseline gap-1.5 border-b-2 border-primary-gold/30 px-2 pb-1 focus-within:border-primary-gold">
              <span className="text-lg text-primary-gold/50">R$</span>
              <input
                value={valueText}
                onChange={(e) =>
                  setValueText(
                    e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30),
                  )
                }
                onBlur={() =>
                  valueCents > 0 && setValueText(amountToInput(valueCents))
                }
                inputMode="decimal"
                placeholder="0,00"
                aria-label="Valor total em reais"
                className="w-48 bg-transparent text-center font-mono text-4xl font-bold text-primary-gold outline-none placeholder:text-primary-gold/25"
              />
            </span>
            <span className="text-xs text-primary-gold/45">
              O valor como vai ser cobrado (com ou sem os 10%).
            </span>
          </label>
        )}

        {source === "comandas" && members.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-primary-gold/10 pt-3">
            {(pending || changedSincePrint.length > 0) && (
              <div className="flex flex-col gap-1.5">
                {pending && (
                  <p className="flex items-start gap-1.5 text-xs text-amber-100/80">
                    <LuInfo size={13} className="mt-0.5 shrink-0" />
                    {pending.printedAt === null
                      ? "Conta montada no computador"
                      : `Conta impressa às ${hour(pending.printedAt)}`}
                    : com os descontos e combos de lá.
                  </p>
                )}
                {changedSincePrint.length > 0 && (
                  <p
                    role="alert"
                    className="rounded-lg border border-orange-300/35 bg-orange-300/[0.07] px-2.5 py-1.5 text-xs text-orange-200"
                  >
                    Teve pedido depois da impressão (
                    {changedSincePrint.length === 1 ? "comanda" : "comandas"}{" "}
                    {changedSincePrint.join(", ")}): o valor aqui já está
                    atualizado, o papel não.
                  </p>
                )}
              </div>
            )}
            {!bill ? (
              <div className="h-16 animate-pulse rounded-2xl bg-primary-gold/5" />
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                  <div className="flex min-w-0 flex-col leading-tight">
                    <span className="text-xs text-primary-gold/55">Total</span>
                    <span className="text-[34px] font-bold leading-none tabular-nums text-primary-gold min-[400px]:text-[40px]">
                      {formatBRL(bill.totalCents)}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={service}
                    aria-label={`Taxa de serviço de ${String(bill.serviceBps / 100).replace(".", ",")}%`}
                    onClick={() => setServiceOn(!service)}
                    className={`ml-auto flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border pl-1.5 pr-3 text-xs transition-colors ${service ? "border-primary-gold/40 text-primary-gold" : "border-primary-gold/15 text-primary-gold/45"}`}
                  >
                    <span
                      className={`relative h-6 w-10 rounded-full transition-colors ${service ? "bg-primary-gold" : "bg-primary-gold/20"}`}
                    >
                      <span
                        className={`absolute top-1 h-4 w-4 rounded-full bg-primary-black transition-all ${service ? "left-5" : "left-1"}`}
                      />
                    </span>
                    <span className="flex flex-col items-start leading-tight">
                      <span className="font-semibold">
                        {String(bill.serviceBps / 100).replace(".", ",")}%
                      </span>
                      <span className={service ? "" : "line-through"}>
                        {formatBRL(service ? bill.serviceCents : 0)}
                      </span>
                    </span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-primary-gold/55">
                  <span>Consumo {formatBRL(bill.subtotalCents)}</span>
                  {bill.contaDiscountCents > 0 && (
                    <span className="text-sky-200/85">
                      Desconto −{formatBRL(bill.contaDiscountCents)}
                    </span>
                  )}
                  {bill.savingsCents > 0 && (
                    <span className="text-emerald-300/80">
                      Combos e descontos −{formatBRL(bill.savingsCents)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={showItems}
                    onClick={() => setShowItems((v) => !v)}
                    className="ml-auto flex h-8 cursor-pointer items-center gap-1 rounded-lg px-1 text-primary-gold/70 hover:text-primary-gold"
                  >
                    Itens ({itemRows.length})
                    <LuChevronDown
                      size={14}
                      className={`transition-transform ${showItems ? "rotate-180" : ""}`}
                    />
                  </button>
                </div>
                {showItems && (
                  <ul className="flex flex-col gap-1 rounded-xl bg-primary-black/40 px-3 py-2 text-sm">
                    {itemRows.map((r) => (
                      <li key={r.key} className="flex justify-between gap-3">
                        <span
                          className={`min-w-0 ${r.netCents === 0 ? "text-primary-gold/40 line-through" : "text-primary-gold/85"}`}
                        >
                          {r.qty}x {r.label}
                          {r.detail && (
                            <span className="text-primary-gold/45">
                              {" "}
                              · {r.detail}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums text-primary-gold/80">
                          {formatBRL(r.netCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* ── Dividir ── */}
      {hasSomething && total > 0 && (
        <section className={card} aria-label="Como dividir">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
            Dividir
          </span>
          {source === "comandas" && (
            <Segmented<Mode>
              label="Como dividir"
              value={effMode}
              onChange={setMode}
              options={[
                { id: "igual", label: "Igual", icon: <LuEqual size={18} /> },
                { id: "itens", label: "Por item", icon: <LuListChecks size={18} /> },
                {
                  id: "comanda",
                  label: "Por comanda",
                  icon: <LuReceiptText size={18} />,
                  disabled: !multi,
                  hint: "Ponha mais de uma comanda para dividir por comanda",
                },
              ]}
            />
          )}
          {(effMode === "igual" || effMode === "itens") && (
            <People
              value={people}
              onChange={setPeople}
              min={contributions.length ? 1 : 2}
              label={contributions.length ? "Pessoas no resto" : "Quantas pessoas?"}
            />
          )}
          {effMode === "itens" && bill && (
            <ItemOwners
              rows={bill.rows}
              people={people}
              owners={owners}
              onOwners={setOwners}
            />
          )}
          {effMode === "comanda" && bill && (
            <ComandaMovesEditor
              rows={bill.rows}
              comandas={comandaRefs}
              moves={liveMoves}
              onMoves={setMoves}
              totals={baseShares.map((s) => s.cents)}
            />
          )}
          {baseShares.length > 0 && (
            <FixedValues
              base={baseShares}
              contributions={contributions}
              onChange={setContributions}
              newId={newId}
            />
          )}
        </section>
      )}

      {/* ── Quem paga quanto ── */}
      {shares.length > 0 && (
        <section ref={partsRef} className="flex scroll-mt-3 flex-col gap-2.5" aria-label="Quem paga quanto">
          <div className="flex items-baseline justify-between gap-2 px-1">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
              Quem paga quanto
            </span>
            <span className="text-xs text-primary-gold/45">
              {allPaid ? "Tudo recebido" : "Toque para receber"}
            </span>
          </div>
          <PartTickets parts={parts} onOpen={setReceiving} />
          {baseShares.length > 1 &&
            new Set(baseShares.map((s) => s.cents)).size > 1 &&
            effMode === "igual" &&
            !contributions.length && (
              <p className="px-1 text-[11px] text-primary-gold/45">
                Os centavos que sobram ficam nas primeiras partes.
              </p>
            )}
          {loose.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-2xl border border-orange-300/35 bg-orange-300/[0.07] px-3 py-2"
            >
              <p className="text-xs text-orange-200">
                A divisão mudou depois destes pagamentos (a parte deles não
                existe mais). Continuam contando; apague se foi engano.
              </p>
              <ul className="flex flex-col gap-0.5">
                {loose.map((x) => (
                  <PaymentLine
                    key={x.id}
                    p={x}
                    showWho
                    onRemove={() =>
                      setPayments((l) => l.filter((p) => p.id !== x.id))
                    }
                  />
                ))}
              </ul>
            </div>
          )}
          {payments.length > 0 && left > 0 && (
            <Redivide leftCents={left} onApply={applyRedivide} />
          )}
        </section>
      )}

      {/* ── Levar para o fechamento ── */}
      {source === "comandas" && shares.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-dashed border-primary-gold/20 p-3" aria-label="Levar para o fechamento">
          {!selected.length ? (
            <p className="text-xs text-amber-200/80">
              Levar para o fechamento: só com comandas abertas (a &ldquo;só
              entrada&rdquo; vai junto delas).
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void send()}
                disabled={!splitDoc || sending || (!!sent && sent.key === splitKey)}
                className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/40 px-4 text-sm font-bold text-primary-gold hover:bg-primary-gold hover:text-primary-black disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-primary-gold"
              >
                {sent && sent.key === splitKey ? (
                  <LuCheck size={16} />
                ) : (
                  <LuSend size={16} />
                )}
                {sending
                  ? "Mandando…"
                  : sent && sent.key === splitKey
                    ? `Levada ao fechamento às ${hour(sent.at)}`
                    : sent
                      ? "Mudou: levar de novo ao fechamento"
                      : "Levar para o fechamento"}
              </button>
              <p className="text-center text-[11px] text-primary-gold/45">
                Quem fecha vê a divisão e os pagamentos e usa com um toque.
              </p>
              {sendErr && (
                <p role="alert" className="text-sm text-orange-200">
                  {sendErr}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {/* ── Barra de baixo: o que falta, parte por parte ── */}
      {total > 0 && hasSomething && (
        <div
          className="fixed inset-x-0 bottom-0 z-30 border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur md:sticky md:inset-x-auto md:-mx-4 md:mt-auto md:px-4"
          style={{
            paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span
                  className={`flex items-center gap-1.5 text-xl font-bold tabular-nums ${allPaid ? "text-emerald-300" : "text-primary-gold"}`}
                  aria-live="polite"
                >
                  {allPaid ? (
                    <>
                      <LuCheck size={18} /> Tudo recebido
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-normal text-primary-gold/55">
                        Falta
                      </span>
                      {formatBRL(left)}
                    </>
                  )}
                </span>
                <span className="text-xs tabular-nums text-primary-gold/50">
                  {paidCents > 0 ? `${formatBRL(paidCents)} de ` : "de "}
                  {formatBRL(total)}
                </span>
              </div>
              {parts.length > 0 && (
                <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
                  {parts.map((p) => (
                    <span
                      key={p.label}
                      className="relative h-full overflow-hidden rounded-[2px] bg-primary-gold/15"
                      style={{ flexGrow: p.cents, flexBasis: 0 }}
                    >
                      <span
                        className={`absolute inset-y-0 left-0 ${partTone(p) === "paid" ? "bg-emerald-400" : "bg-amber-300"}`}
                        style={{ width: `${p.cents ? Math.min(100, (p.paidCents / p.cents) * 100) : 0}%` }}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
            {nextOpen && (
              <button
                type="button"
                onClick={goReceive}
                aria-label={`Receber ${ofPart(nextOpen.label)} (${formatBRL(nextOpen.leftCents)})`}
                className="flex h-12 shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl bg-primary-gold px-3.5 leading-tight text-primary-black hover:brightness-105 active:scale-95"
              >
                <span className="text-sm font-bold">Receber</span>
                <span className="max-w-[6.5rem] truncate text-[10px] font-medium">{nextOpen.label}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {receivingPart && (
        <ReceiveSheet
          part={receivingPart}
          count={payments.length}
          newId={newId}
          onAdd={(p) => setPayments((list) => [...list, p])}
          onRemove={(id) =>
            setPayments((list) => list.filter((p) => p.id !== id))
          }
          onClose={() => setReceiving(null)}
        />
      )}
    </div>
  );
}
