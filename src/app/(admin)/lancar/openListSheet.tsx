"use client";

/**
 * Lançar → lupa sem número digitado: tudo que está aberto agora, em duas abas
 * (Comandas e Mesas), para achar tocando. Tocar na comanda abre a consulta;
 * "Lançar" vai direto para o cardápio. Na aba Mesas, tocar na mesa mostra as
 * comandas dela, e "Lançar" abre a mesa inteira. O campo filtra as duas abas.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuSearch } from "react-icons/lu";
import { type Comanda } from "@/pedidos/orders";
import { groupByTable } from "@/pedidos/tables";
import { isFromPreviousDay } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import { radioKeys } from "../pedidos/fechar/splitParts";
import BottomSheet from "./bottomSheet";

type Tab = "comandas" | "mesas";
const TABS: Tab[] = ["comandas", "mesas"];

type Props = {
  tab: Tab;
  /** Filtro que já vem escrito (o que estava no campo). */
  text: string;
  services: { subscribeOpenComandas: typeof subscribeOpenComandas };
  onConsult: (number: number) => void;
  onLaunch: (number: number) => void;
  onTable: (table: number) => void;
  onClose: () => void;
};

const launchButton = "flex h-10 shrink-0 cursor-pointer items-center rounded-lg border border-primary-gold/40 px-3 text-[13px] font-semibold text-primary-gold transition-colors hover:border-primary-gold hover:bg-primary-gold/10";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function OpenListSheet({ tab: firstTab, text: firstText, services, onConsult, onLaunch, onTable, onClose }: Props) {
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>(firstTab);
  const [text, setText] = useState(firstText);
  const [openTable, setOpenTable] = useState<number | null>(null);
  const now = Date.now();
  // No celular o teclado cobriria a lista: o campo só recebe o foco com teclado de verdade
  const [focus] = useState(() => (window.matchMedia("(pointer: fine)").matches ? "input" : undefined));
  const list = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      services.subscribeOpenComandas(
        (l) => {
          setOpen(l);
          setFailed(false);
        },
        (e) => {
          console.error("Erro ao ler as comandas abertas:", e);
          setFailed(true);
        },
      ),
    [services],
  );

  const all = useMemo(() => [...(open ?? [])].sort((a, b) => a.number - b.number), [open]);
  const comandas = all.filter((c) => !text || String(c.number).includes(text) || String(c.table) === text);
  const tables = useMemo(() => groupByTable(all), [all]).filter((t) => !text || String(t.table).startsWith(text) || t.comandas.some((c) => String(c.number).includes(text)));
  const total = { comandas: all.length, mesas: new Set(all.map((c) => c.table)).size };

  const comandaRow = (c: Comanda, inTable = false) => {
    const old = isFromPreviousDay(c, now);
    return (
      <li key={c.id} className="flex items-center gap-2 rounded-xl border border-primary-gold/15 pr-2 transition-colors hover:border-primary-gold/40">
        <button
          type="button"
          onClick={() => onConsult(c.number)}
          aria-label={`Consultar a comanda ${c.number}, mesa ${c.table}`}
          className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left"
        >
          <span className="w-14 shrink-0 font-mono text-lg font-bold text-primary-gold tabular-nums">{c.number}</span>
          <span className="flex min-w-0 flex-1 flex-col text-[13px] leading-snug text-primary-gold/80">
            {(c.customerName || !inTable) && (
              <span className="truncate font-semibold text-primary-gold">{[inTable ? "" : `Mesa ${c.table}`, c.customerName].filter(Boolean).join(" · ")}</span>
            )}
            <span className="truncate tabular-nums">{old ? "aberta de outro dia" : c.orderCount === 0 ? "sem pedido ainda" : `${plural(c.itemCount, "item", "itens")} · ${formatBRL(c.totalCents)}`}</span>
          </span>
        </button>
        {!old && (
          <button type="button" onClick={() => onLaunch(c.number)} aria-label={`Lançar na comanda ${c.number}`} className={launchButton}>
            Lançar
          </button>
        )}
      </li>
    );
  };

  const shown = tab === "comandas" ? comandas.length : tables.length;

  return (
    <BottomSheet tall title="Abertas agora" onClose={onClose} autoFocus={focus}>
      <div className="flex flex-col gap-3 pb-1">
        <div role="radiogroup" aria-label="Mostrar comandas ou mesas" onKeyDown={(e) => radioKeys(e, TABS, tab, setTab)} className="flex rounded-xl border border-primary-gold/25 p-0.5">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tab === t}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => setTab(t)}
              className={`h-10 min-w-0 flex-1 cursor-pointer rounded-[0.6rem] px-3 text-sm font-semibold transition-colors ${tab === t ? "bg-primary-gold text-primary-black" : "text-primary-gold/80 hover:text-primary-gold"}`}
            >
              {t === "comandas" ? "Comandas" : "Mesas"}
              {open && <span className="font-normal tabular-nums"> · {total[t]}</span>}
            </button>
          ))}
        </div>
        <label className="flex h-11 items-center gap-2 rounded-xl border border-primary-gold/25 px-3 focus-within:border-primary-gold">
          <LuSearch size={16} className="shrink-0 text-primary-gold/80" aria-hidden />
          <input
            value={text}
            onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 5))}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== "ArrowDown") return;
              e.preventDefault();
              // Uma só na lista: Enter já abre; senão, vai para a primeira
              const buttons = list.current?.querySelectorAll<HTMLElement>("li button") ?? [];
              if (e.key === "Enter" && shown === 1) buttons[0]?.click();
              else buttons[0]?.focus();
            }}
            inputMode="numeric"
            autoComplete="off"
            placeholder="Número da comanda ou da mesa"
            aria-label="Filtrar pelo número da comanda ou da mesa"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/55"
          />
        </label>

        {failed ? (
          <p role="alert" className="text-sm text-orange-200">Não deu para ler as comandas abertas. Confira a internet.</p>
        ) : open === null ? (
          <p className="text-sm text-primary-gold/80">Carregando…</p>
        ) : !shown ? (
          <p className="rounded-xl border border-dashed border-primary-gold/25 px-4 py-6 text-center text-sm text-primary-gold/80">{text ? `Nada aberto com ${text}.` : "Nenhuma comanda aberta agora."}</p>
        ) : null}

        <div ref={list}>
          {tab === "comandas" ? (
            <ul aria-label="Comandas abertas" className="flex flex-col gap-1.5">{comandas.map((c) => comandaRow(c))}</ul>
          ) : (
            <ul aria-label="Mesas com comanda aberta" className="flex flex-col gap-1.5">
              {tables.map((t) => {
                const expanded = openTable === t.table;
                return (
                  <li key={t.table} className={`rounded-xl border transition-colors ${expanded ? "border-primary-gold/40" : "border-primary-gold/15 hover:border-primary-gold/40"}`}>
                    <div className="flex items-center gap-2 pr-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setOpenTable(expanded ? null : t.table)}
                        className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left"
                      >
                        <span className="flex w-16 shrink-0 items-baseline gap-1.5 text-primary-gold">
                          <span className="text-[13px] text-primary-gold/80">Mesa</span>
                          <span className="font-mono text-lg font-bold tabular-nums">{t.table}</span>
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col text-[13px] leading-snug text-primary-gold/80 tabular-nums">
                          <span className="truncate font-mono font-semibold text-primary-gold">{t.comandas.map((c) => c.number).join(", ")}</span>
                          <span className="truncate">
                            {plural(t.comandas.length, "comanda", "comandas")}
                            {t.totalCents > 0 && ` · ${formatBRL(t.totalCents)}`}
                          </span>
                        </span>
                        <LuChevronDown size={16} aria-hidden className={`shrink-0 text-primary-gold/80 transition-transform ${expanded ? "rotate-180" : ""}`} />
                      </button>
                      <button type="button" onClick={() => onTable(t.table)} aria-label={`Lançar na mesa ${t.table}`} className={launchButton}>
                        Lançar
                      </button>
                    </div>
                    {expanded && <ul className="flex flex-col gap-1.5 px-2 pb-2">{t.comandas.map((c) => comandaRow(c, true))}</ul>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
