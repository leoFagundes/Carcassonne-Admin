"use client";

/**
 * Campo para trocar o nome de um admin (menu lateral e Usuários).
 * Enter salva, Esc cancela. Vazio apaga o nome (volta a mostrar o e-mail).
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuX } from "react-icons/lu";
import { cleanAdminName, MAX_ADMIN_NAME } from "@/utils/adminName";

type Props = {
  initial: string;
  /** Rótulo para leitor de tela ("Nome de fulano@…"). */
  label: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
  compact?: boolean;
};

export default function AdminNameEditor({ initial, label, onSave, onClose, compact }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  async function save() {
    if (saving) return;
    const clean = cleanAdminName(value);
    if (clean === cleanAdminName(initial)) return onClose();
    setSaving(true);
    setError("");
    try {
      await onSave(clean);
      onClose();
    } catch (e) {
      console.error("Erro ao salvar o nome:", e);
      setError("Não deu para salvar. Tente de novo.");
      setSaving(false);
    }
  }

  return (
    <form
      className="flex w-full min-w-0 flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-1">
        <input
          ref={input}
          aria-label={label}
          value={value}
          maxLength={MAX_ADMIN_NAME}
          disabled={saving}
          placeholder="Nome (ex.: Ana)"
          autoComplete="off"
          onChange={(e) => setValue(e.target.value)}
          className={`min-w-0 flex-1 rounded-lg border border-primary-gold/40 bg-primary-black/70 px-2 text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold disabled:opacity-60 ${
            compact ? "h-8 text-[13px]" : "h-9 text-sm"
          }`}
        />
        <button
          type="submit"
          disabled={saving}
          aria-label="Salvar o nome"
          title="Salvar (Enter)"
          className={`flex shrink-0 items-center justify-center rounded-lg bg-primary-gold text-primary-black transition hover:brightness-105 disabled:opacity-50 ${compact ? "h-8 w-8" : "h-9 w-9"}`}
        >
          <LuCheck size={15} strokeWidth={3} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancelar"
          title="Cancelar (Esc)"
          className={`flex shrink-0 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/60 transition-colors hover:text-primary-gold ${compact ? "h-8 w-8" : "h-9 w-9"}`}
        >
          <LuX size={15} />
        </button>
      </div>
      {error && <span className="text-[11px] text-invalid-color">{error}</span>}
    </form>
  );
}
