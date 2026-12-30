"use client";

/**
 * Lista curta de opções: etiquetas com "x" e um campo para acrescentar (Enter
 * ou vírgula; Backspace vazio tira a última). `clean` tira vazias e repetidas.
 */
import { useId, useState } from "react";
import { LuX } from "react-icons/lu";

type Props = {
  choices: string[];
  onChange: (choices: string[]) => void;
  clean: (raw: string[]) => string[];
  max: number;
  disabled?: boolean;
  /** Para o leitor de tela: "Acrescentar opção em …". */
  owner: string;
  placeholder: string;
  /** Nomes sugeridos ao digitar. */
  suggestions?: string[];
  children?: React.ReactNode;
};

export default function ChoicesInput({ choices, onChange, clean, max, disabled, owner, placeholder, suggestions, children }: Props) {
  const [text, setText] = useState("");
  const listId = useId();
  const add = () => {
    // Colar "Alho, Barbecue" acrescenta os dois
    const next = clean([...choices, ...text.split(",")]);
    if (next.length !== choices.length) onChange(next);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-primary-gold/65">Opções:</span>
      {choices.map((c) => (
        <span key={c} className="flex items-center gap-0.5 rounded-full border border-primary-gold/25 py-0.5 pl-2.5 pr-1 text-xs text-primary-gold/85">
          {c}
          {!disabled && (
            <button type="button" onClick={() => onChange(choices.filter((x) => x !== c))} aria-label={`Tirar a opção ${c}`} className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-primary-gold/60 hover:text-invalid-color">
              <LuX size={11} />
            </button>
          )}
        </span>
      ))}
      {!disabled && choices.length < max && (
        <input
          value={text}
          list={suggestions?.length ? listId : undefined}
          onChange={(e) => setText(e.target.value.slice(0, 400))}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              e.stopPropagation();
              add();
            } else if (e.key === "Backspace" && !text && choices.length) {
              onChange(choices.slice(0, -1));
            }
          }}
          onBlur={() => text.trim() && add()}
          placeholder={choices.length ? "outra opção" : placeholder}
          aria-label={`Acrescentar opção em ${owner}`}
          className="h-7 w-36 rounded-full border border-dashed border-primary-gold/25 bg-transparent px-2.5 text-base text-primary-gold outline-none placeholder:text-primary-gold/45 focus:border-primary-gold sm:text-xs"
        />
      )}
      {!!suggestions?.length && (
        <datalist id={listId}>
          {suggestions.filter((s) => !choices.some((c) => c.toLowerCase() === s.toLowerCase())).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {children}
    </div>
  );
}
