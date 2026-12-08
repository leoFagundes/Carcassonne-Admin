"use client";

/**
 * Item avulso (fora do cardápio: nome, preço e impressora digitados na hora) e
 * observação como item (sai no papel como "OBS: …", fora da conta).
 * Serve para pôr um novo e para mudar um que já está na comanda.
 */
import { useState } from "react";
import { LuCheck, LuMinus, LuPlus, LuTrash2 } from "react-icons/lu";
import { NO_PRINT } from "@/pedidos/config";
import { ALL_SECTORS, avulsoLine, MAX_AVULSO_CENTS, obsLine, type LineTag, type OrderLine } from "@/pedidos/orders";
import { formatBRL, parseBRL } from "@/rental/money";
import BottomSheet from "./bottomSheet";

const MAX_QTY = 99;

type Props = {
  tag: LineTag;
  /** Linha que já está na comanda (null = nova). */
  line: OrderLine | null;
  sectors: string[];
  onSave: (line: OrderLine) => void;
  onRemove?: () => void;
  onClose: () => void;
};

const centsText = (c: number) => (c / 100).toFixed(2).replace(".", ",");

function Chips({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`h-10 cursor-pointer rounded-full border px-3.5 text-sm transition-colors ${
              on ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/25 text-primary-gold/80 hover:border-primary-gold/60"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const fieldLabel = "text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55";
const inputClass = "h-12 w-full rounded-xl border border-primary-gold/25 bg-primary-black/60 px-3 text-base text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold";

export default function FreeLineSheet({ tag, line, sectors, onSave, onRemove, onClose }: Props) {
  const isObs = tag === "obs";
  const [name, setName] = useState(line?.name ?? "");
  const [price, setPrice] = useState(line ? centsText(line.unitCents) : "");
  const [qty, setQty] = useState(line?.qty ?? 1);
  const [sector, setSector] = useState(line?.sector ?? (isObs ? ALL_SECTORS : NO_PRINT));
  const [error, setError] = useState("");

  const cents = parseBRL(price);
  const sectorOptions = isObs
    ? [{ value: ALL_SECTORS, label: "Todos do pedido" }, ...sectors.map((s) => ({ value: s, label: s }))]
    : [...sectors.map((s) => ({ value: s, label: s })), { value: NO_PRINT, label: "Não imprimir" }];
  // Setor que sumiu da lista: volta para o padrão
  const chosen = sectorOptions.some((o) => o.value === sector) ? sector : sectorOptions[0].value;

  function save() {
    if (!name.trim()) return setError(isObs ? "Escreva a observação." : "Escreva o nome do item.");
    if (isObs) return onSave({ ...obsLine(name, chosen), ...(line ? { key: line.key } : {}) });
    if (cents === null) return setError("Preço inválido (ex.: 12,50).");
    if (cents > MAX_AVULSO_CENTS) return setError(`No máximo ${formatBRL(MAX_AVULSO_CENTS)} por item avulso.`);
    onSave({ ...avulsoLine({ name, priceCents: cents, qty, sector: chosen }), ...(line ? { key: line.key } : {}) });
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      save();
    }
  };

  return (
    <BottomSheet
      title={isObs ? (line ? "Observação" : "Nova observação") : line ? "Item avulso" : "Novo item avulso"}
      subtitle={isObs ? "Sai no papel do setor como OBS. Não entra na conta." : "Fora do cardápio: fica marcado como avulso na comanda e na conta."}
      onClose={onClose}
      autoFocus="[data-free-name]"
      footer={
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="rounded-lg bg-invalid-color/10 px-3 py-1.5 text-xs text-invalid-color">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={line && onRemove ? onRemove : onClose}
              className="flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/15 px-3.5 text-sm text-primary-gold/60 transition-colors hover:border-invalid-color/40 hover:text-invalid-color"
            >
              <LuTrash2 size={16} /> {line ? "Tirar" : "Desistir"}
            </button>
            <button
              type="button"
              onClick={save}
              className="ml-auto flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105"
            >
              <LuCheck size={18} strokeWidth={3} /> {line ? "Pronto" : "Pôr na comanda"}
              {!isObs && cents !== null && <span className="tabular-nums">· {formatBRL(cents * qty)}</span>}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        <label className="flex flex-col gap-1.5">
          <span className={fieldLabel}>{isObs ? "Observação" : "Nome"}</span>
          {isObs ? (
            <textarea
              data-free-name
              value={name}
              onChange={(e) => (setName(e.target.value), setError(""))}
              onKeyDown={onEnter}
              maxLength={120}
              rows={2}
              placeholder="ex.: cliente alérgico a amendoim"
              className={`${inputClass} h-auto py-2.5`}
            />
          ) : (
            <input data-free-name value={name} onChange={(e) => (setName(e.target.value), setError(""))} onKeyDown={onEnter} maxLength={120} autoComplete="off" placeholder="ex.: Taxa da rolha" className={inputClass} />
          )}
        </label>

        {!isObs && (
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex w-36 flex-col gap-1.5">
              <span className={fieldLabel}>Preço (cada)</span>
              <input value={price} onChange={(e) => (setPrice(e.target.value), setError(""))} onKeyDown={onEnter} inputMode="decimal" autoComplete="off" placeholder="0,00" className={`${inputClass} tabular-nums`} />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Quantidade</span>
              <div className="flex items-center rounded-xl border border-primary-gold/25">
                <button type="button" aria-label="Menos um" disabled={qty <= 1} onClick={() => setQty(qty - 1)} className="flex h-12 w-12 cursor-pointer items-center justify-center text-primary-gold/80 hover:text-primary-gold disabled:opacity-30">
                  <LuMinus size={18} />
                </button>
                <span className="w-10 text-center text-xl font-bold text-primary-gold tabular-nums" aria-live="polite">
                  {qty}
                </span>
                <button type="button" aria-label="Mais um" disabled={qty >= MAX_QTY} onClick={() => setQty(qty + 1)} className="flex h-12 w-12 cursor-pointer items-center justify-center text-primary-gold/80 hover:text-primary-gold disabled:opacity-30">
                  <LuPlus size={18} />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>{isObs ? "Vai para" : "Impressora"}</span>
          <Chips label={isObs ? "Vai para" : "Impressora"} options={sectorOptions} value={chosen} onChange={setSector} />
          {isObs && chosen === ALL_SECTORS && <span className="text-[11px] text-primary-gold/45">Sai em cada setor que recebe item deste envio.</span>}
        </div>
      </div>
    </BottomSheet>
  );
}
