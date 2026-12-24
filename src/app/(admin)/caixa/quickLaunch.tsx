"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { LuCornerDownLeft, LuUndo2, LuZap } from "react-icons/lu";
import { parseAmountExpr } from "@/caixa/amounts";
import { addToField, readQuickCode, readQuickValue, type QuickRow, type QuickValue } from "@/caixa/quickEntry";
import { brl } from "./cashShared";

const fieldCls =
  "w-full min-w-0 rounded-lg border border-primary-gold/20 bg-primary-black/70 px-2.5 py-2 text-sm tabular-nums text-primary-gold outline-none transition-colors placeholder:text-primary-gold/25 focus:border-primary-gold/60 disabled:opacity-50";

type Launched = { key: number; rowId: string; name: string; value: QuickValue };

/**
 * Lançar por código só com o lado direito do teclado: código, Enter, valor,
 * Enter (volta para o código). "-" na frente do valor tira. Enter com o
 * código vazio segue para o Repique.
 */
export default function QuickLaunch({
  rows,
  amounts,
  setAmounts,
  onEmptyEnter,
}: {
  rows: QuickRow[];
  amounts: Record<string, string>;
  setAmounts: Dispatch<SetStateAction<Record<string, string>>>;
  /** Enter com o código vazio: terminou as formas, vai para o próximo campo. */
  onEmptyEnter: () => void;
}) {
  const [code, setCode] = useState("");
  const [value, setValue] = useState("");
  const [row, setRow] = useState<QuickRow | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [log, setLog] = useState<Launched[]>([]);
  const codeRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  // Para onde o foco vai depois de desenhar (o campo de valor só existe ativo com a forma escolhida)
  const [focus, setFocus] = useState<"code" | "value" | null>(null);

  useEffect(() => {
    if (focus === "value") valueRef.current?.focus();
    if (focus === "code") codeRef.current?.focus();
    if (focus) setFocus(null);
  }, [focus]);

  // No computador o cursor já começa no código (no celular não abre o teclado sozinho)
  useEffect(() => {
    if (window.matchMedia?.("(pointer: fine)").matches) codeRef.current?.focus({ preventScroll: true });
  }, []);

  const launch = (target: QuickRow, v: QuickValue) => {
    const res = addToField(amounts[target.id] ?? "", v);
    if (!res.ok) {
      setMsg({ ok: false, text: res.text });
      return false;
    }
    setAmounts((a) => ({ ...a, [target.id]: res.text }));
    setLog((l) => [{ key: ++seq.current, rowId: target.id, name: target.name, value: v }, ...l].slice(0, 6));
    setMsg({ ok: true, text: `${v.sign < 0 ? "Tirado" : "Lançado"} ${brl(v.cents)} ${v.sign < 0 ? "de" : "em"} ${target.name}. ${target.name} agora: ${brl(res.total)}.` });
    return true;
  };

  const backToCode = () => {
    setRow(null);
    setValue("");
    setCode("");
    setFocus("code");
  };

  const onCodeEnter = () => {
    const r = readQuickCode(code, rows);
    if (r.kind === "empty") return onEmptyEnter();
    if (r.kind === "error") return setMsg({ ok: false, text: r.text });
    if (r.kind === "direct") {
      if (launch(r.row, r.value)) backToCode();
      return;
    }
    setRow(r.row);
    setMsg(null);
    setFocus("value");
  };

  const onValueEnter = () => {
    if (!row) return setFocus("code");
    if (!value.trim()) return backToCode(); // Enter vazio: desiste desta forma
    const v = readQuickValue(value);
    if (!v) return setMsg({ ok: false, text: `Valor inválido: ${value}` });
    if (launch(row, v)) backToCode();
  };

  const undo = (item: Launched) => {
    const target = rows.find((r) => r.id === item.rowId);
    if (!target) return;
    const res = addToField(amounts[item.rowId] ?? "", { sign: item.value.sign === 1 ? -1 : 1, cents: item.value.cents });
    if (!res.ok) return setMsg({ ok: false, text: res.text });
    setAmounts((a) => ({ ...a, [item.rowId]: res.text }));
    setLog((l) => l.filter((x) => x.key !== item.key));
    setMsg({ ok: true, text: `Desfeito. ${target.name} agora: ${brl(res.total)}.` });
    setFocus("code");
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
        <LuZap size={12} /> Lançar por código
      </div>
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-primary-gold/45">Código</span>
          <input
            ref={codeRef}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (row) setRow(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCodeEnter();
              }
            }}
            inputMode="numeric"
            placeholder="3"
            aria-label="Código da forma de pagamento"
            className={`${fieldCls} text-center text-base font-semibold`}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[10px] text-primary-gold/45">
            {row ? (
              <>
                Valor em <strong className="text-primary-gold">{row.name}</strong>
                {parseAmountExpr(amounts[row.id] ?? "") ? ` (já tem ${brl(parseAmountExpr(amounts[row.id] ?? "") ?? 0)})` : ""}
              </>
            ) : (
              "Valor"
            )}
          </span>
          <input
            ref={valueRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onValueEnter();
              } else if (e.key === "Escape") {
                e.preventDefault();
                backToCode();
              }
            }}
            disabled={!row}
            inputMode="decimal"
            placeholder={row ? "0,00" : "escolha o código primeiro"}
            aria-label={row ? `Valor em ${row.name}` : "Valor"}
            className={`${fieldCls} text-right text-base font-semibold ${row ? "border-primary-gold/60" : ""}`}
          />
        </label>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] leading-relaxed text-primary-gold/45">
        <span>
          Código <LuCornerDownLeft size={10} className="inline" /> valor <LuCornerDownLeft size={10} className="inline" /> e volta para o código
        </span>
        <span>&quot;-&quot; na frente tira</span>
        <span>Código vazio <LuCornerDownLeft size={10} className="inline" /> vai para o Repique</span>
      </p>
      <div aria-live="polite">
        {msg && <span className={`block text-xs ${msg.ok ? "text-[#7bd88f]" : "text-invalid-color"}`}>{msg.text}</span>}
      </div>
      {log.length > 0 && (
        <ul className="flex flex-col divide-y divide-primary-gold/[0.07] rounded-xl border border-primary-gold/10 text-xs">
          {log.map((item, i) => (
            <li key={item.key} className={`flex items-center gap-2 px-2.5 py-1.5 ${i === 0 ? "text-primary-gold/85" : "text-primary-gold/50"}`}>
              <span className="tabular-nums">
                {item.value.sign < 0 ? "−" : "+"}
                {brl(item.value.cents)}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <button
                type="button"
                onClick={() => undo(item)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer"
              >
                <LuUndo2 size={11} /> Desfazer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
