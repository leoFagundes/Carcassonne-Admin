"use client";

/** Campos do cardápio de vendas: código (só números) e preço (R$). */
import { useEffect, useState, type InputHTMLAttributes } from "react";
import { amountToInput } from "@/caixa/amounts";
import { parseBRL } from "@/rental/money";
import { MAX_CODE } from "@/pedidos/catalog";

type Base = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">;

export const inputClass =
  "rounded-lg border border-primary-gold/20 bg-primary-black/60 px-2.5 py-1.5 text-sm text-primary-gold placeholder:text-primary-gold/25 focus:border-primary-gold/70 focus:outline-none disabled:opacity-60";

/** Código de lançamento: só números, até 5 dígitos. Vazio = null. */
export function CodeInput({ value, onChange, invalid, className = "", ...rest }: Base & { value: number | null; onChange: (v: number | null) => void; invalid?: boolean }) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value === null ? "" : String(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 5);
        const n = digits ? Number(digits) : null;
        onChange(n !== null && n >= 1 && n <= MAX_CODE ? n : null);
      }}
      className={`${inputClass} w-20 text-center font-mono tabular-nums ${invalid ? "border-invalid-color/70 text-invalid-color" : ""} ${className}`}
    />
  );
}

/** Preço em reais ("15,00"); guarda centavos. Texto inválido fica vermelho e conta como sem preço. */
export function MoneyInput({ value, onChange, className = "", ...rest }: Base & { value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : amountToInput(value) || "0,00");
  // Valor trocado de fora (sugestão, desfazer): atualiza o texto
  useEffect(() => {
    const parsed = text.trim() ? parseBRL(text) : null;
    if (parsed !== value) setText(value === null ? "" : amountToInput(value) || "0,00");
  }, [value]);
  const parsed = text.trim() ? parseBRL(text) : null;
  const invalid = !!text.trim() && parsed === null;
  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-primary-gold/40">R$</span>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim() ? parseBRL(e.target.value) : null;
          onChange(v);
        }}
        onBlur={(e) => {
          if (parsed !== null) setText(amountToInput(parsed) || "0,00");
          rest.onBlur?.(e);
        }}
        className={`${inputClass} w-28 pl-8 text-right tabular-nums ${invalid ? "border-invalid-color/70 text-invalid-color" : ""}`}
      />
    </div>
  );
}
