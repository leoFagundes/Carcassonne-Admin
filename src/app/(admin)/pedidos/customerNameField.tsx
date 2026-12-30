"use client";

/**
 * Nome do cliente na comanda (opcional, Regras → Lançar → Nome do cliente):
 * um botão discreto que vira campo. Enter salva, Esc desiste, "Tirar" apaga.
 * Nunca é obrigatório: lançar e fechar funcionam igual sem nome.
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuPencil, LuUserRound, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { cleanCustomerName, MAX_CUSTOMER_NAME } from "@/pedidos/orders";

type Props = {
  name: string;
  /** Grava o nome ("" tira). Pode ser só local (comanda nova no Lançar). */
  onSave: (name: string) => Promise<unknown> | void;
  /** Texto pequeno ao lado, ex.: "vai junto no envio". */
  note?: string;
  disabled?: boolean;
};

export default function CustomerNameField({ name, onSave, note, disabled }: Props) {
  const { addAlert } = useAlert();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const save = (value: string) => {
    const clean = cleanCustomerName(value);
    close();
    if (clean === name) return;
    // Sem esperar o banco: sem internet, o nome fica no aparelho e sobe quando a conexão volta
    Promise.resolve(onSave(clean)).catch((e) => {
      console.error("Erro ao salvar o nome do cliente:", e);
      addAlert("Não deu para salvar o nome do cliente. Confira a internet e tente de novo.");
    });
  };

  if (!editing)
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <button
          ref={opener}
          type="button"
          disabled={disabled}
          onClick={() => (setText(name), setEditing(true))}
          title={name ? "Mudar o nome do cliente" : "Pôr o nome do cliente (opcional)"}
          className={`flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-left text-xs transition-colors disabled:cursor-default disabled:opacity-50 ${
            name ? "font-semibold text-primary-gold hover:bg-primary-gold/10" : "border border-dashed border-primary-gold/25 text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold"
          }`}
        >
          <LuUserRound size={13} aria-hidden className="shrink-0" />
          {name ? (
            <>
              <span className="truncate"><span className="font-normal text-primary-gold/75">Cliente:</span> {name}</span>
              <LuPencil size={11} aria-hidden className="shrink-0 text-primary-gold/55" />
            </>
          ) : (
            "Nome do cliente (opcional)"
          )}
        </button>
        {note && name && <span className="text-[11px] text-primary-gold/55">{note}</span>}
      </span>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(text);
      }}
      className="flex min-w-0 flex-wrap items-center gap-1.5"
    >
      <label className="flex h-9 min-w-0 flex-1 basis-44 items-center gap-1.5 rounded-lg border border-primary-gold/45 bg-primary-black/50 px-2 focus-within:border-primary-gold">
        <LuUserRound size={13} aria-hidden className="shrink-0 text-primary-gold/60" />
        <span className="sr-only">Nome do cliente</span>
        <input
          ref={input}
          value={text}
          maxLength={MAX_CUSTOMER_NAME}
          placeholder="Nome do cliente"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            close();
          }}
          className="min-w-0 flex-1 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/40"
        />
      </label>
      <button type="submit" title="Salvar (Enter)" className="flex h-9 cursor-pointer items-center gap-1 rounded-lg bg-primary-gold px-2.5 text-xs font-bold text-primary-black hover:brightness-105">
        <LuCheck size={13} aria-hidden /> Salvar
      </button>
      {name && (
        <button type="button" onClick={() => save("")} className="flex h-9 cursor-pointer items-center rounded-lg px-2 text-xs text-primary-gold/65 hover:text-invalid-color">
          Tirar
        </button>
      )}
      <button type="button" onClick={close} aria-label="Desistir (Esc)" title="Desistir (Esc)" className="flex h-9 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:text-primary-gold">
        <LuX size={14} />
      </button>
    </form>
  );
}
