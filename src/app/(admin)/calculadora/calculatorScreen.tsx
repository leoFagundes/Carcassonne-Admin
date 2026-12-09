"use client";

/**
 * Calculadora do garçom: divide a conta na mesa, com a maquininha na mão.
 * Só calcula (não lança, não fecha, não grava nada). Três passos na tela:
 *   1. O que dividir: comandas (1001 · 1001,1002 · m42) ou um valor digitado.
 *   2. A conta: itens, descontos do computador (se ele já montou a conta) e
 *      a taxa de serviço, que dá para tirar se o cliente não quiser.
 *   3. Como dividir: igual, por item ou por comanda (com meia pizza etc.);
 *      cada parte vira um cartão para marcar "passou" ao cobrar.
 * Tudo por teclado: Enter põe a comanda, Tab passa pelos botões.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LuCalculator,
  LuCheck,
  LuChevronDown,
  LuInfo,
  LuLink,
  LuRotateCcw,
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
import { MAX_COMANDAS_PER_CONTA, type SplitShare } from "@/pedidos/contas";
import {
  cleanLiveQuery,
  liveTargets,
  missingNumbers,
  parseLiveQuery,
} from "@/pedidos/liveSearch";
import { closingCombos, type ComboCatalog } from "@/pedidos/manualCombo";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { pendingChanges, type PendingConta } from "@/pedidos/pendingConta";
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
import ComandaMovesEditor from "../pedidos/fechar/comandaMoves";
import { ItemOwners, People, radioKeys } from "../pedidos/fechar/splitParts";

export type CalculatorServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePendingContas: typeof subscribePendingContas;
  loadSaleCatalog: typeof loadSaleCatalog;
};

type Source = "comandas" | "valor";
type Mode = "igual" | "itens" | "comanda";

const card =
  "flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5";
const step =
  "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55";
const hour = (ms: number | null) =>
  ms === null
    ? ""
    : new Date(ms).toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      });
const DEFAULT_OPTIONS: BillOptions = {
  service: true,
  autoCombos: true,
  consumo: true,
  skipCombos: [],
};

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className={step}>
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-gold/15 text-[11px] text-primary-gold">
        {n}
      </span>
      {children}
    </h2>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string; disabled?: boolean; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const ids = options.filter((o) => !o.disabled).map((o) => o.id);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => radioKeys(e, ids, value, onChange)}
      className="grid gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1"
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
          className={`min-h-11 cursor-pointer rounded-lg px-1 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
            value === o.id
              ? "bg-primary-gold text-primary-black"
              : "text-primary-gold/65 hover:text-primary-gold"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function CalculatorScreen({
  services,
  initialNumbers = [],
}: {
  services: CalculatorServices;
  initialNumbers?: number[];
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
    const parsed = parseLiveQuery(text);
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
  useEffect(() => {
    if (seeded.current || !open || !initialNumbers.length) return;
    seeded.current = true;
    addNumbers(initialNumbers.join(","));
    // addNumbers lê o estado atual; roda uma vez, quando a lista chega
  }, [open]);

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
    }));
    return computeBill(comandas, billRules, pending?.adjustments ?? [], {
      ...(pending?.options ?? DEFAULT_OPTIONS),
      service,
    });
  }, [billRules, members, loadingOrders, orders, pending, service]);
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
  useEffect(() => {
    if (!pending || prefilled.current === pending.id) return;
    prefilled.current = pending.id;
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

  const shares: SplitShare[] = useMemo(() => {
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

  // Marcar "passou" (só nesta tela). Mudou o valor da parte: desmarca sozinho.
  const [passed, setPassed] = useState<Set<string>>(new Set());
  const keyOf = (s: SplitShare) => `${s.label}|${s.cents}`;
  const passedCents = shares
    .filter((s) => passed.has(keyOf(s)))
    .reduce((a, s) => a + s.cents, 0);
  const left = Math.max(0, total - passedCents);
  const togglePassed = (s: SplitShare) =>
    setPassed((set) => {
      const next = new Set(set);
      if (next.has(keyOf(s))) next.delete(keyOf(s));
      else next.add(keyOf(s));
      return next;
    });

  const restart = () => {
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
    setPassed(new Set());
    prefilled.current = null;
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const hasSomething =
    source === "valor" ? valueCents > 0 : members.length > 0;
  const itemRows =
    bill?.rows.filter((r) => r.netCents > 0 || r.grossCents > 0) ?? [];

  return (
    <div className="mx-auto flex min-h-full w-full max-w-xl flex-col gap-4 px-3 pt-4 sm:px-4">
      <header className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-gold/15 text-primary-gold">
          <LuCalculator size={22} />
        </span>
        <div className="flex flex-col">
          <h1 className="text-xl font-bold text-primary-gold">Calculadora</h1>
          <p className="text-sm text-primary-gold/60">
            Para dividir a conta na mesa. Só calcula: não lança nem fecha nada.
          </p>
        </div>
      </header>

      {failed && (
        <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-sm text-orange-200">
          Não foi possível ler tudo. Confira a internet e recarregue a página.
        </p>
      )}

      {/* 1. O que dividir */}
      <section className={card} aria-labelledby="calc-1">
        <div id="calc-1">
          <Step n={1}>O que dividir</Step>
        </div>
        <Segmented<Source>
          label="O que dividir"
          value={source}
          onChange={(v) => {
            setSource(v);
            setPassed(new Set());
          }}
          options={[
            { id: "comandas", label: "Comandas" },
            { id: "valor", label: "Valor digitado" },
          ]}
        />

        {source === "comandas" ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (addNumbers(query)) setQuery("");
              }}
              className="flex gap-2"
            >
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(cleanLiveQuery(e.target.value));
                  setQueryErr("");
                  setAskEmpty([]);
                }}
                inputMode="numeric"
                enterKeyHint="go"
                autoComplete="off"
                placeholder={
                  members.length ? "Juntar outra comanda" : "Número da comanda"
                }
                aria-label="Número da comanda (1001,1002 junta; m42 é a mesa)"
                aria-invalid={!!queryErr}
                className="h-14 min-w-0 flex-1 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 font-mono text-xl font-bold text-primary-gold outline-none placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-primary-gold/35 focus:border-primary-gold"
              />
              <button
                type="submit"
                disabled={!query.trim() || !open}
                className="h-14 shrink-0 cursor-pointer rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black hover:brightness-105 disabled:opacity-40"
              >
                Pôr
              </button>
            </form>
            {!members.length && !queryErr && !askEmpty.length && (
              <p className="-mt-1 text-xs text-primary-gold/45">
                Dá para pôr várias: 1001,1002 junta as duas; m42 põe a mesa 42
                inteira.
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
                className="-mt-1 flex flex-col gap-2 rounded-xl border border-amber-300/35 bg-amber-300/[0.07] px-3 py-2.5"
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
                    className="h-11 flex-1 cursor-pointer rounded-lg bg-amber-300 px-3 text-sm font-bold text-primary-black hover:brightness-105"
                  >
                    Contar só a entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAskEmpty([]);
                      inputRef.current?.focus();
                    }}
                    className="h-11 cursor-pointer rounded-lg border border-primary-gold/30 px-3 text-sm text-primary-gold/80 hover:border-primary-gold"
                  >
                    Cancelar
                  </button>
                </div>
                <p className="text-[11px] text-amber-100/60">
                  Enter de novo também confirma. Nada é aberto no sistema: a
                  comanda só entra na conta desta tela.
                </p>
              </div>
            )}
            {notice && (
              <p className="-mt-1 flex items-start gap-1.5 text-xs text-sky-200/85">
                <LuLink size={13} className="mt-0.5 shrink-0" /> {notice}
              </p>
            )}
            {members.length > 0 && (
              <ul
                className="flex flex-wrap gap-2"
                aria-label="Comandas na conta"
              >
                {members.map((c) => (
                  <li
                    key={c.id}
                    className={`flex items-center gap-2 rounded-xl border py-1.5 pl-3 pr-1 ${
                      c.empty
                        ? "border-dashed border-amber-300/40 bg-amber-300/[0.05]"
                        : "border-primary-gold/25 bg-primary-gold/[0.06]"
                    }`}
                  >
                    <span className="flex flex-col leading-tight">
                      <span className="font-mono text-base font-bold text-primary-gold">
                        {c.number}
                      </span>
                      <span
                        className={`text-[11px] ${c.empty ? "text-amber-200/80" : "text-primary-gold/50"}`}
                      >
                        {c.empty ? "só entrada" : `mesa ${c.table}`}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(c.id)}
                      aria-label={`Tirar a comanda ${c.number}`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:bg-primary-gold/10 hover:text-primary-gold"
                    >
                      <LuX size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-primary-gold/70">Valor total</span>
            <span className="flex h-14 items-center gap-2 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 focus-within:border-primary-gold">
              <span className="text-base text-primary-gold/50">R$</span>
              <input
                value={valueText}
                onChange={(e) => {
                  setValueText(
                    e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30),
                  );
                  setPassed(new Set());
                }}
                onBlur={() =>
                  valueCents > 0 && setValueText(amountToInput(valueCents))
                }
                inputMode="decimal"
                placeholder="0,00"
                aria-label="Valor total em reais"
                className="min-w-0 flex-1 bg-transparent text-right font-mono text-2xl font-bold text-primary-gold outline-none placeholder:text-primary-gold/30"
              />
            </span>
            <span className="text-xs text-primary-gold/45">
              O valor como vai ser cobrado (com ou sem os 10%).
            </span>
          </label>
        )}
      </section>

      {/* 2. A conta */}
      {source === "comandas" && members.length > 0 && (
        <section className={card} aria-labelledby="calc-2">
          <div id="calc-2" className="flex items-center justify-between gap-2">
            <Step n={2}>A conta</Step>
            {pending && (
              <span className="rounded-md bg-amber-300/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-200">
                {pending.printedAt === null
                  ? "montada no computador"
                  : `impressa às ${hour(pending.printedAt)}`}
              </span>
            )}
          </div>
          {pending && (
            <p className="flex items-start gap-1.5 text-xs text-primary-gold/60">
              <LuInfo size={13} className="mt-0.5 shrink-0" />
              Com os descontos e combos que o computador pôs nesta conta.
            </p>
          )}
          {changedSincePrint.length > 0 && (
            <p
              role="alert"
              className="rounded-lg border border-orange-300/35 bg-orange-300/[0.07] px-2.5 py-1.5 text-xs text-orange-200"
            >
              Teve pedido depois da impressão (
              {changedSincePrint.length === 1 ? "comanda" : "comandas"}{" "}
              {changedSincePrint.join(", ")}): o valor aqui já está atualizado,
              o papel não.
            </p>
          )}
          {!bill ? (
            <p className="text-sm text-primary-gold/50">Calculando…</p>
          ) : (
            <>
              <button
                type="button"
                aria-expanded={showItems}
                onClick={() => setShowItems((v) => !v)}
                className="flex h-10 cursor-pointer items-center gap-1.5 self-start rounded-lg px-1 text-sm text-primary-gold/70 hover:text-primary-gold"
              >
                <LuChevronDown
                  size={15}
                  className={`transition-transform ${showItems ? "rotate-180" : ""}`}
                />
                {showItems
                  ? "Esconder os itens"
                  : `Ver os itens (${itemRows.length})`}
              </button>
              {showItems && (
                <ul className="-mt-1 flex flex-col gap-1 rounded-xl bg-primary-black/30 px-3 py-2 text-sm">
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
                      <span className="flex shrink-0 flex-col items-end leading-tight tabular-nums">
                        <span className="text-primary-gold/80">
                          {formatBRL(r.netCents)}
                        </span>
                        {r.discountCents > 0 && (
                          <span className="text-[10px] text-primary-gold/40 line-through">
                            {formatBRL(r.grossCents)}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-col gap-1 text-sm text-primary-gold/75">
                <span className="flex justify-between">
                  Consumo{" "}
                  <span className="tabular-nums">
                    {formatBRL(bill.subtotalCents)}
                  </span>
                </span>
                {bill.contaDiscountCents > 0 && (
                  <span className="flex justify-between text-sky-200/85">
                    Desconto na conta{" "}
                    <span className="tabular-nums">
                      −{formatBRL(bill.contaDiscountCents)}
                    </span>
                  </span>
                )}
                {bill.savingsCents > 0 && (
                  <span className="text-right text-xs text-emerald-300/80">
                    Descontos e combos: −{formatBRL(bill.savingsCents)}
                  </span>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={service}
                onClick={() => {
                  setServiceOn(!service);
                  setPassed(new Set());
                }}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/15 px-3 py-2 text-left transition-colors hover:border-primary-gold/40"
              >
                <span
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${service ? "bg-primary-gold" : "bg-primary-gold/20"}`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-primary-black transition-all ${service ? "left-6" : "left-1"}`}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="text-sm font-semibold text-primary-gold">
                    Taxa de serviço (
                    {String(bill.serviceBps / 100).replace(".", ",")}%)
                  </span>
                  <span className="text-xs text-primary-gold/50">
                    {service
                      ? "Toque para tirar, se o cliente não quiser"
                      : "Tirada: o cliente não quis"}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-sm tabular-nums ${service ? "text-primary-gold/85" : "text-primary-gold/35 line-through"}`}
                >
                  {formatBRL(service ? bill.serviceCents : 0)}
                </span>
              </button>
              <div className="flex items-baseline justify-between border-t border-primary-gold/10 pt-2">
                <span className="text-base font-semibold text-primary-gold">
                  Total
                </span>
                <span className="text-3xl font-bold tabular-nums text-primary-gold">
                  {formatBRL(bill.totalCents)}
                </span>
              </div>
            </>
          )}
        </section>
      )}

      {/* 3. Como dividir */}
      {hasSomething && total > 0 && (
        <section className={card} aria-labelledby="calc-3">
          <div id="calc-3">
            <Step n={source === "valor" ? 2 : 3}>Como dividir</Step>
          </div>
          {source === "comandas" && (
            <Segmented<Mode>
              label="Como dividir"
              value={effMode}
              onChange={(v) => {
                setMode(v);
                setPassed(new Set());
              }}
              options={[
                { id: "igual", label: "Igual" },
                { id: "itens", label: "Por item" },
                {
                  id: "comanda",
                  label: "Por comanda",
                  disabled: !multi,
                  hint: "Ponha mais de uma comanda para dividir por comanda",
                },
              ]}
            />
          )}
          {(effMode === "igual" || effMode === "itens") && (
            <People
              value={people}
              onChange={(n) => {
                setPeople(n);
                setPassed(new Set());
              }}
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
              totals={shares.map((s) => s.cents)}
            />
          )}
        </section>
      )}

      {/* 4. Cada um paga */}
      {shares.length > 0 && (
        <section className={card} aria-labelledby="calc-4">
          <div id="calc-4" className="flex items-center justify-between gap-2">
            <Step n={source === "valor" ? 3 : 4}>Cada um paga</Step>
            <span className="text-xs text-primary-gold/45">
              Toque quando passar na maquininha
            </span>
          </div>
          <ul className="grid grid-cols-2 gap-2">
            {shares.map((s) => {
              const done = passed.has(keyOf(s));
              return (
                <li key={s.label}>
                  <button
                    type="button"
                    aria-pressed={done}
                    onClick={() => togglePassed(s)}
                    className={`flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      done
                        ? "border-emerald-400/35 bg-emerald-400/[0.08]"
                        : "border-primary-gold/25 hover:border-primary-gold/60"
                    }`}
                  >
                    <span
                      className={`text-xs ${done ? "text-emerald-200/80" : "text-primary-gold/65"}`}
                    >
                      {s.label}
                    </span>
                    <span
                      className={`text-2xl font-bold tabular-nums ${done ? "text-emerald-200/70 line-through decoration-1" : "text-primary-gold"}`}
                    >
                      {formatBRL(s.cents)}
                    </span>
                    <span
                      className={`flex items-center gap-1 text-[11px] ${done ? "text-emerald-300" : "text-primary-gold/40"}`}
                    >
                      {done ? (
                        <>
                          <LuCheck size={12} /> passou
                        </>
                      ) : (
                        "a passar"
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {shares.length > 1 &&
            new Set(shares.map((s) => s.cents)).size > 1 &&
            effMode === "igual" && (
              <p className="text-[11px] text-primary-gold/45">
                Os centavos que sobram da divisão ficam nas primeiras partes.
              </p>
            )}
        </section>
      )}

      {/* Barra de baixo: total e quanto falta passar */}
      {total > 0 && hasSomething && (
        <div
          className="sticky bottom-0 z-30 -mx-3 mt-auto border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur sm:-mx-4 sm:px-4"
          style={{
            paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="text-xs text-primary-gold/55">
                {left === 0 && shares.length
                  ? `Total ${formatBRL(total)}`
                  : `Falta passar (de ${formatBRL(total)})`}
              </span>
              <span
                className={`flex items-center gap-1.5 text-xl font-bold tabular-nums ${left === 0 && shares.length ? "text-emerald-300" : "text-primary-gold"}`}
                aria-live="polite"
              >
                {left === 0 && shares.length ? (
                  <>
                    <LuCheck size={18} /> Tudo passado
                  </>
                ) : (
                  formatBRL(left)
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={restart}
              className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/30 px-3 text-sm text-primary-gold/80 hover:border-primary-gold"
            >
              <LuRotateCcw size={15} /> Recomeçar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
