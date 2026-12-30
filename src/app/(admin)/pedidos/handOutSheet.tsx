"use client";

/**
 * Entregar comandas (Regras → Entrega de comandas): mesa, os números entregues
 * e pronto: todas abrem de uma vez, já com a entrada. Fica aberta para o
 * próximo grupo. Enter na mesa vai para as comandas; Enter com o campo vazio
 * entrega. "1001-1006" põe o bloco inteiro; "+ 1007" põe a próxima.
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuPlus, LuX } from "react-icons/lu";
import { handOutProblem, MAX_HAND_OUT, nextHandOut, parseHandOut } from "@/pedidos/handOut";
import type { Comanda } from "@/pedidos/orders";
import type { openEmptyComanda, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import BottomSheet from "../lancar/bottomSheet";

export type HandOutServices = { subscribeOpenComandas: typeof subscribeOpenComandas; openEmptyComanda: typeof openEmptyComanda };

type Props = { services: HandOutServices; byName?: string; onClose: () => void };

const field = "h-14 min-w-0 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 font-mono text-2xl font-semibold text-primary-gold outline-none placeholder:text-primary-gold/45 focus:border-primary-gold";

export default function HandOutSheet({ services, byName, onClose }: Props) {
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [table, setTable] = useState("");
  const [text, setText] = useState("");
  const [numbers, setNumbers] = useState<number[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ table: number; numbers: number[] }[]>([]);
  const tableRef = useRef<HTMLInputElement>(null);
  const numRef = useRef<HTMLInputElement>(null);
  useEffect(
    () =>
      services.subscribeOpenComandas(setOpen, (e) => {
        console.error("Erro ao ler as comandas abertas:", e);
        setErr("Não deu para ler as comandas abertas. Confira a internet.");
      }),
    [services],
  );
  const list = open ?? [];
  const problem = (n: number) => handOutProblem(n, list, Date.now());
  const busyOnes = numbers.filter((n) => problem(n));
  const next = nextHandOut(numbers, list);
  /** O número que acabou de ser digitado (sem traço): pode virar o começo de um bloco. */
  const lastOne = /(?:^|[\s,;.])(\d{3,5})$/.exec(text.trim())?.[1];
  /** Quantas vão: as da lista e as que estão no campo agora. */
  const count = new Set([...numbers, ...parseHandOut(text).numbers]).size;
  const mesa = Number(table);
  const tableOk = Number.isInteger(mesa) && mesa >= 1 && mesa <= 999;

  /** Põe o que está no campo na lista; devolve a lista nova (null = tem erro). */
  function take(): number[] | null {
    const r = parseHandOut(text);
    if (r.error) return setErr(r.error), null;
    const all = [...numbers, ...r.numbers.filter((n) => !numbers.includes(n))];
    if (all.length > MAX_HAND_OUT) return setErr(`No máximo ${MAX_HAND_OUT} comandas por vez.`), null;
    setNumbers(all);
    setText("");
    setErr("");
    return all;
  }

  async function deliver() {
    if (busy || open === null) return;
    const all = take();
    if (!all) return numRef.current?.focus();
    if (!tableOk) {
      setErr("Informe a mesa (1 a 999).");
      return tableRef.current?.focus();
    }
    if (!all.length) {
      setErr("Digite os números das comandas.");
      return numRef.current?.focus();
    }
    const taken = all.filter((n) => problem(n));
    if (taken.length) return setErr(`${taken.map((n) => `${n} (${problem(n)})`).join(", ")}: tire da lista para entregar as outras.`);
    setBusy(true);
    setErr("");
    const r = await Promise.allSettled(all.map((n) => services.openEmptyComanda({ number: n, table: mesa, byName })));
    setBusy(false);
    const ok = all.filter((_, i) => r[i].status === "fulfilled");
    const bad = all.filter((_, i) => r[i].status === "rejected");
    if (ok.length) setDone((d) => [{ table: mesa, numbers: ok }, ...d].slice(0, 4));
    if (bad.length) {
      const first = r.find((x): x is PromiseRejectedResult => x.status === "rejected");
      console.error("Erro ao abrir as comandas:", first?.reason);
      setNumbers(bad);
      return setErr(`Não abriu: ${bad.join(", ")}. Confira a internet e tente de novo.`);
    }
    setNumbers([]);
    setTable("");
    tableRef.current?.focus();
  }

  return (
    <BottomSheet
      title="Entregar comandas"
      onClose={onClose}
      autoFocus="input"
      footer={
        <div className="flex flex-col gap-2">
          {err && <p role="alert" className="text-sm text-orange-200">{err}</p>}
          <button
            type="button"
            onClick={() => void deliver()}
            disabled={busy || open === null}
            className="h-12 w-full cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
          >
            {busy ? "Abrindo…" : count ? `Entregar ${count === 1 ? "1 comanda" : `${count} comandas`}${tableOk ? ` na mesa ${mesa}` : ""}` : "Entregar"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        <div className="flex gap-2">
          <label className="flex w-24 shrink-0 flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
            Mesa
            <input
              ref={tableRef}
              value={table}
              onChange={(e) => {
                setTable(e.target.value.replace(/\D/g, "").slice(0, 3));
                setErr("");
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
              className={`${field} w-full`}
            />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
            Comandas
            <span className="flex gap-2">
              <input
                ref={numRef}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setErr("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (text.trim()) take();
                  else void deliver();
                }}
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                aria-describedby="entregar-como"
                placeholder="1001-1006"
                className={`${field} w-full flex-1 max-sm:px-3 max-sm:text-xl`}
              />
              <button
                type="button"
                onClick={() => {
                  if (text.trim()) take();
                  numRef.current?.focus();
                }}
                aria-label="Pôr na lista"
                title="Pôr na lista (Enter)"
                className="flex h-14 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary-gold/35 text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
              >
                <LuPlus size={20} />
              </button>
            </span>
          </label>
        </div>

        <div id="entregar-como" className="flex flex-col gap-1 text-[13px] leading-relaxed text-primary-gold/80">
          <p>
            <strong className="font-mono text-primary-gold">1001-1006</strong> pega todas do intervalo. <strong className="font-mono text-primary-gold">1001,1004</strong> pega só as digitadas.
          </p>
          <p>
            Dá para juntar os dois: <strong className="font-mono text-primary-gold">1001-1003,1010,1015-1017</strong>.
          </p>
        </div>

        {/* Teclado do iPhone não tem o traço: põe o "até" do bloco */}
        {lastOne && (
          <button
            type="button"
            onClick={() => {
              setText((t) => `${t.trim()}-`);
              numRef.current?.focus();
            }}
            className="hidden min-h-10 cursor-pointer items-center self-start rounded-lg border border-dashed border-primary-gold/35 px-3 text-sm text-primary-gold/85 pointer-coarse:flex"
          >
            <span className="font-mono text-base">{lastOne}</span>&nbsp;até…
          </button>
        )}

        {numbers.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Comandas para entregar">
            {numbers.map((n) => {
              const p = problem(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setNumbers((ns) => ns.filter((x) => x !== n));
                    setErr("");
                  }}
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
                onClick={() => setNumbers((ns) => [...ns, next])}
                aria-label={`Pôr também a ${next}`}
                className="flex min-h-10 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-primary-gold/35 px-2.5 font-mono text-base text-primary-gold/85 hover:border-primary-gold hover:text-primary-gold"
              >
                <LuPlus size={14} aria-hidden /> {next}
              </button>
            )}
          </div>
        )}
        {busyOnes.length > 0 && !err && (
          <button
            type="button"
            onClick={() => setNumbers((ns) => ns.filter((n) => !problem(n)))}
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
                  Mesa <strong className="text-primary-gold">{d.table}</strong>: {d.numbers.join(", ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
