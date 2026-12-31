"use client";

/**
 * Entregar comandas (Regras → Entrega de comandas): mesa, os números entregues
 * e pronto: todas abrem de uma vez, já com a entrada. Fica aberta para o
 * próximo grupo. Enter na mesa vai para as comandas; Enter nas comandas entrega.
 * "até" e "e" ficam colados no campo (muito teclado de celular não tem o traço).
 * Passou de 10 comandas: confirma antes, para um número errado não abrir várias.
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuPlus, LuTriangleAlert, LuX } from "react-icons/lu";
import { HAND_OUT_CONFIRM, handOutLabel, handOutProblem, handOutText, liveHandOut, MAX_HAND_OUT, nextHandOut, parseHandOut, withSeparator } from "@/pedidos/handOut";
import type { Comanda } from "@/pedidos/orders";
import type { openEmptyComanda, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import BottomSheet from "../lancar/bottomSheet";

export type HandOutServices = { subscribeOpenComandas: typeof subscribeOpenComandas; openEmptyComanda: typeof openEmptyComanda };

type Props = { services: HandOutServices; byName?: string; onClose: () => void };

const field = "h-14 w-full min-w-0 rounded-xl border border-primary-gold/30 bg-primary-black/60 font-mono text-xl font-semibold text-primary-gold outline-none placeholder:text-primary-gold/45 focus:border-primary-gold";
const sepButton = "flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/35 text-base font-semibold text-primary-gold transition-colors hover:border-primary-gold disabled:cursor-default disabled:border-primary-gold/15 disabled:text-primary-gold/45";

export default function HandOutSheet({ services, byName, onClose }: Props) {
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [table, setTable] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  /** Passou de 10: as comandas esperando a confirmação. */
  const [ask, setAsk] = useState<number[] | null>(null);
  const [done, setDone] = useState<{ table: number; numbers: number[] }[]>([]);
  const tableRef = useRef<HTMLInputElement>(null);
  const numRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  useEffect(
    () =>
      services.subscribeOpenComandas(setOpen, (e) => {
        console.error("Erro ao ler as comandas abertas:", e);
        setErr("Não deu para ler as comandas abertas. Confira a internet.");
      }),
    [services],
  );
  useEffect(() => {
    if (ask) askRef.current?.focus();
  }, [ask]);

  const list = open ?? [];
  const problem = (n: number) => handOutProblem(n, list, Date.now());
  // O que o campo já diz (o intervalo pela metade ainda não é erro)
  const { numbers, error: typing } = liveHandOut(text);
  const busyOnes = numbers.filter((n) => problem(n));
  const next = nextHandOut(numbers, list);
  const mesa = Number(table);
  const tableOk = Number.isInteger(mesa) && mesa >= 1 && mesa <= 999;
  const many = numbers.length > HAND_OUT_CONFIRM;

  const change = (value: string) => {
    setText(value);
    setErr("");
    setAsk(null);
  };
  const put = (sep: "-" | ",") => {
    change(withSeparator(text, sep));
    numRef.current?.focus();
  };

  async function deliver(confirmed = false) {
    if (busy || open === null) return;
    const r = parseHandOut(text.trim().replace(/[\s,;.+#\-–]+$/, ""));
    if (r.error) return setErr(r.error), numRef.current?.focus();
    const all = r.numbers;
    if (!tableOk) {
      setErr("Informe a mesa (1 a 999).");
      return tableRef.current?.focus();
    }
    if (!all.length) {
      setErr("Digite os números das comandas.");
      return numRef.current?.focus();
    }
    const taken = all.filter((n) => problem(n));
    if (taken.length) return setErr(`${taken.map((n) => `${n} (${problem(n)})`).join(", ")}: tire para entregar as outras.`);
    if (all.length > HAND_OUT_CONFIRM && !confirmed) return setAsk(all);
    setAsk(null);
    setBusy(true);
    setErr("");
    const res = await Promise.allSettled(all.map((n) => services.openEmptyComanda({ number: n, table: mesa, byName })));
    setBusy(false);
    const ok = all.filter((_, i) => res[i].status === "fulfilled");
    const bad = all.filter((_, i) => res[i].status === "rejected");
    if (ok.length) setDone((d) => [{ table: mesa, numbers: ok }, ...d].slice(0, 4));
    if (bad.length) {
      const first = res.find((x): x is PromiseRejectedResult => x.status === "rejected");
      console.error("Erro ao abrir as comandas:", first?.reason);
      setText(handOutText(bad));
      return setErr(`Não abriu: ${bad.join(", ")}. Confira a internet e tente de novo.`);
    }
    setText("");
    setTable("");
    tableRef.current?.focus();
  }

  return (
    <BottomSheet
      title="Entregar comandas"
      onClose={onClose}
      autoFocus="input"
      footer={
        ask ? (
          <div role="alertdialog" aria-label="Confirmar a quantidade" className="flex flex-col gap-2.5">
            <p className="flex items-start gap-2 text-sm leading-snug text-orange-100">
              <LuTriangleAlert size={18} className="mt-px shrink-0 text-orange-200" aria-hidden />
              <span>
                São <strong>{ask.length} comandas</strong> de uma vez na mesa {mesa}: {handOutLabel(ask)}. Está certo?
              </span>
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setAsk(null);
                  numRef.current?.focus();
                }}
                className="h-12 flex-1 cursor-pointer rounded-xl border border-primary-gold/35 px-3 text-base font-semibold text-primary-gold hover:border-primary-gold"
              >
                Corrigir
              </button>
              <button ref={askRef} type="button" onClick={() => void deliver(true)} className="h-12 flex-1 cursor-pointer rounded-xl bg-primary-gold px-3 text-base font-bold text-primary-black hover:brightness-105">
                Entregar as {ask.length}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {err && <p role="alert" className="text-sm text-orange-200">{err}</p>}
            <button
              type="button"
              onClick={() => void deliver()}
              disabled={busy || open === null}
              className="h-12 w-full cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
            >
              {busy ? "Abrindo…" : numbers.length ? `Entregar ${numbers.length === 1 ? "1 comanda" : `${numbers.length} comandas`}${tableOk ? ` na mesa ${mesa}` : ""}` : "Entregar"}
            </button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <div className="flex gap-2">
          <label className="flex w-20 shrink-0 flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
            Mesa
            <input
              ref={tableRef}
              value={table}
              onChange={(e) => {
                setTable(e.target.value.replace(/\D/g, "").slice(0, 3));
                setErr("");
                setAsk(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                numRef.current?.focus();
              }}
              inputMode="numeric"
              enterKeyHint="next"
              autoComplete="off"
              placeholder="12"
              className={`${field} px-2 text-center`}
            />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
            Comandas
            <input
              ref={numRef}
              value={text}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void deliver();
              }}
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              aria-describedby="entregar-resumo"
              placeholder="1001-1006"
              className={`${field} px-3`}
            />
          </label>
        </div>

        {/* Colados no campo: à vista mesmo com o teclado do celular aberto */}
        <div className="flex gap-2" role="group" aria-label="Juntar números">
          <button type="button" disabled={!/\d/.test(text)} onClick={() => put("-")} title="Todas de um número até o outro" className={sepButton}>
            até <span aria-hidden className="font-mono text-sm font-normal opacity-70">1001-1006</span>
          </button>
          <button type="button" disabled={!/\d/.test(text)} onClick={() => put(",")} title="Mais um número, separado" className={sepButton}>
            e <span aria-hidden className="font-mono text-sm font-normal opacity-70">1001,1010</span>
          </button>
        </div>

        <p id="entregar-resumo" aria-live="polite" className={`text-sm leading-snug ${typing ? "text-orange-200" : many ? "font-semibold text-orange-200" : "text-primary-gold/80"}`}>
          {typing ?? (numbers.length ? `${numbers.length === 1 ? "1 comanda" : `${numbers.length} comandas`}: ${handOutLabel(numbers)}.` : "“Até” pega todas do intervalo; “e” soma outro número. Dá para usar os dois juntos.")}
        </p>

        {numbers.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Comandas para entregar">
            {numbers.map((n) => {
              const p = problem(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => change(handOutText(numbers.filter((x) => x !== n)))}
                  aria-label={`Tirar a ${n}${p ? ` (${p})` : ""}`}
                  className={`flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors ${p ? "border-orange-300/60 bg-orange-300/10 text-orange-100" : "border-primary-gold/30 text-primary-gold hover:border-primary-gold"}`}
                >
                  <span className="font-mono text-base font-bold">{n}</span>
                  {p && <span className="text-[13px]">{p}</span>}
                  <LuX size={13} aria-hidden className="opacity-70" />
                </button>
              );
            })}
            {next !== null && numbers.length < MAX_HAND_OUT && (
              <button
                type="button"
                onClick={() => change(handOutText([...numbers, next]))}
                aria-label={`Pôr também a ${next}`}
                className="flex min-h-10 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-primary-gold/35 px-2.5 font-mono text-base text-primary-gold/85 hover:border-primary-gold hover:text-primary-gold"
              >
                <LuPlus size={14} aria-hidden /> {next}
              </button>
            )}
          </div>
        )}
        {busyOnes.length > 0 && (
          <button
            type="button"
            onClick={() => change(handOutText(numbers.filter((n) => !problem(n))))}
            className="min-h-10 cursor-pointer self-start rounded-lg px-1 text-left text-sm font-semibold text-orange-200 underline underline-offset-4"
          >
            Tirar {busyOnes.length === 1 ? "a que já está aberta" : `as ${busyOnes.length} que já estão abertas`}
          </button>
        )}

        {done.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm text-primary-gold/80" aria-live="polite">
            {done.map((d, i) => (
              <li key={`${d.table}-${d.numbers[0]}-${i}`} className="flex items-start gap-2">
                <LuCheck size={15} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden />
                <span className="min-w-0">
                  Mesa <strong className="text-primary-gold">{d.table}</strong>: {handOutLabel(d.numbers)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
