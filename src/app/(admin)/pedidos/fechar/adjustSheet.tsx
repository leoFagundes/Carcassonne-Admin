"use client";

/**
 * Ajuste do gerente numa linha da conta, na entrada ou na conta toda:
 * desconto em R$ ou %, cortesia ou cancelar o item. Motivo obrigatório.
 * Teclado: setas trocam o tipo; Enter aplica; Esc sai.
 */
import { useState } from "react";
import { LuMinus, LuPlus } from "react-icons/lu";
import { amountToInput, bpsToPercentInput, parsePercent } from "@/caixa/amounts";
import type { AdjustMode, Adjustment } from "@/pedidos/bill";
import { formatBRL, parseBRL } from "@/rental/money";
import BottomSheet from "../../lancar/bottomSheet";

/** Motivos que mais aparecem: um toque escreve. */
const QUICK_REASONS = ["Aniversariante", "Erro de lançamento", "Demorou", "Cortesia da casa", "Cliente reclamou"];

const MODE_LABEL: Record<AdjustMode, string> = {
  valor: "Desconto em R$",
  percentual: "Desconto em %",
  cortesia: "Cortesia",
  cancelar: "Cancelar item",
};

type Props = {
  title: string;
  subtitle?: string;
  kind: "linha" | "entrada" | "conta";
  /** Valor de uma unidade (linha/entrada) ou da conta, para a prévia. */
  unitCents: number;
  /** Unidades que dá para ajustar (linha). */
  maxQty: number;
  existing: Adjustment | null;
  onApply: (a: { mode: AdjustMode; amount: number; qty: number; reason: string }) => void;
  onRemove?: () => void;
  onClose: () => void;
};

export default function AdjustSheet({ title, subtitle, kind, unitCents, maxQty, existing, onApply, onRemove, onClose }: Props) {
  const modes: AdjustMode[] = kind === "linha" ? ["valor", "percentual", "cortesia", "cancelar"] : ["valor", "percentual", "cortesia"];
  const [mode, setMode] = useState<AdjustMode>(existing?.mode ?? (kind === "conta" ? "percentual" : "cortesia"));
  const [qty, setQty] = useState(existing?.target.kind === "linha" ? Math.min(existing.target.qty, maxQty) : maxQty > 1 ? 1 : maxQty);
  const [value, setValue] = useState(existing ? (existing.mode === "percentual" ? bpsToPercentInput(existing.amount) : existing.mode === "valor" ? amountToInput(existing.amount) : "") : "");
  const [reason, setReason] = useState(existing?.reason ?? "");
  const [error, setError] = useState("");

  const base = kind === "linha" ? unitCents * qty : unitCents;
  const amount = mode === "valor" ? parseBRL(value) : mode === "percentual" ? parsePercent(value) : 0;
  const discount =
    mode === "cortesia" || mode === "cancelar" ? base : amount === null ? 0 : mode === "valor" ? Math.min(amount, base) : Math.round((base * Math.min(amount, 10000)) / 10000);

  const submit = () => {
    if ((mode === "valor" || mode === "percentual") && (!amount || amount <= 0)) return setError(mode === "valor" ? "Informe o valor do desconto." : "Informe a porcentagem.");
    if (!reason.trim()) return setError("Informe o motivo.");
    onApply({ mode, amount: amount ?? 0, qty, reason: reason.trim().slice(0, 80) });
  };

  return (
    <BottomSheet
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      autoFocus="[data-adjust-first]"
      footer={
        <div className="flex items-center gap-2">
          {existing && onRemove && (
            <button type="button" onClick={onRemove} className="h-12 cursor-pointer rounded-xl px-3 text-sm font-medium text-invalid-color/85 hover:bg-invalid-color/10">
              Tirar ajuste
            </button>
          )}
          <button
            type="submit"
            form="adjust-form"
            className="ml-auto h-12 flex-1 cursor-pointer rounded-xl bg-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105 sm:flex-none"
          >
            Aplicar · −{formatBRL(discount)} <span className="font-normal opacity-60">Enter</span>
          </button>
        </div>
      }
    >
      <form
        id="adjust-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-4"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">Tipo</legend>
          <div className="grid grid-cols-2 gap-2">
            {modes.map((m, i) => (
              <label
                key={m}
                className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-gold/60 ${
                  mode === m
                    ? m === "cancelar"
                      ? "border-invalid-color/60 bg-invalid-color/10 text-invalid-color"
                      : "border-primary-gold bg-primary-gold/15 text-primary-gold"
                    : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50"
                }`}
              >
                <input
                  type="radio"
                  name="adjust-mode"
                  value={m}
                  checked={mode === m}
                  data-adjust-first={(existing ? m === existing.mode : i === 0) || undefined}
                  onChange={() => {
                    setMode(m);
                    setError("");
                  }}
                  className="sr-only"
                />
                {MODE_LABEL[m]}
              </label>
            ))}
          </div>
        </fieldset>

        {kind === "linha" && maxQty > 1 && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-primary-gold/75">Quantas unidades</span>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Menos uma" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60">
                <LuMinus size={16} />
              </button>
              <span className="w-12 text-center text-lg font-bold text-primary-gold tabular-nums" aria-live="polite">
                {qty}
                <span className="text-xs font-normal text-primary-gold/45">/{maxQty}</span>
              </span>
              <button type="button" aria-label="Mais uma" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60">
                <LuPlus size={16} />
              </button>
            </div>
          </div>
        )}

        {(mode === "valor" || mode === "percentual") && (
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{mode === "valor" ? "Valor do desconto (R$)" : "Porcentagem"}</span>
            <input
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError("");
              }}
              inputMode="decimal"
              autoComplete="off"
              placeholder={mode === "valor" ? "Ex.: 10,00" : "Ex.: 10"}
              className="h-12 rounded-xl border border-primary-gold/25 bg-secondary-black/70 px-3 text-base text-primary-gold outline-none focus:border-primary-gold"
            />
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">Motivo</span>
          <input
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError("");
            }}
            maxLength={80}
            autoComplete="off"
            placeholder="Ex.: Aniversariante"
            className="h-12 rounded-xl border border-primary-gold/25 bg-secondary-black/70 px-3 text-base text-primary-gold outline-none focus:border-primary-gold"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setReason(r);
                setError("");
              }}
              className={`h-9 cursor-pointer rounded-full border px-3 text-xs transition-colors ${reason === r ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/50"}`}
            >
              {r}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="text-sm text-orange-300">
            {error}
          </p>
        )}
      </form>
    </BottomSheet>
  );
}
