"use client";

/**
 * Um item na lista do Cardápio de vendas. Fechado, mostra o resumo (código,
 * preço, impressora); aberto, o editor (saleEditor.tsx) e os botões.
 * Teclado: Enter abre/salva, Esc desfaz o que não foi salvo (ou fecha).
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuChevronDown, LuEyeOff, LuPencil, LuPrinter, LuTrash2 } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { suggestMenuSale, type MenuSale, type SaleStatus } from "@/pedidos/catalog";
import { NO_PRINT, sectorLabel, type AddonList } from "@/pedidos/config";
import type { SaleItem } from "@/services/repositories/SaleCatalogRepository";
import SaleEditor from "./saleEditor";

export const STATUS_LOOK: Record<SaleStatus, { label: string; dot: string; text: string }> = {
  pronto: { label: "Pronto", dot: "bg-emerald-400", text: "text-emerald-300" },
  faltando: { label: "Faltando", dot: "bg-orange-300", text: "text-orange-300" },
  fora: { label: "Fora dos pedidos", dot: "bg-primary-gold/30", text: "text-primary-gold/60" },
  "nao-configurado": { label: "Não configurado", dot: "border border-primary-gold/40", text: "text-primary-gold/60" },
};

export function StatusTag({ status, dirty }: { status: SaleStatus; dirty: boolean }) {
  const look = STATUS_LOOK[status];
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${look.text}`}>
      <span className={`h-2 w-2 rounded-full ${look.dot}`} />
      {look.label}
      {dirty && <span className="rounded-full bg-sky-400/15 px-1.5 py-px text-[10px] text-sky-300">não salvo</span>}
    </span>
  );
}

type Props = {
  item: SaleItem;
  sale: MenuSale | null;
  dirty: boolean;
  saving: boolean;
  problems: string[];
  status: SaleStatus;
  categorySector: string | null;
  sectors: string[];
  usage: Map<number, string[]>;
  /** De onde sugerir código livre (ex.: depois dos códigos da categoria). */
  suggestFrom?: number;
  addonLists?: AddonList[];
  canEdit: boolean;
  onChange: (sale: MenuSale) => void;
  onSave: () => void;
  onDiscard: () => void;
  onRemove: () => void;
  /** Setas de posição na categoria (null = já está na ponta). */
  move?: { up: (() => void) | null; down: (() => void) | null };
};

/** Resumo de uma linha: "101 meia R$ 25,00 · 102 inteira R$ 40,00". */
function Summary({ sale, printsAt }: { sale: MenuSale; printsAt: string | null }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]">
      {sale.options.map((o) => (
        <span key={o.id} className="flex items-center gap-1 rounded-md border border-primary-gold/15 bg-primary-black/40 px-1.5 py-0.5 tabular-nums">
          <span className={`font-mono font-semibold ${o.code === null ? "text-orange-300" : "text-primary-gold"}`}>{o.code ?? "sem código"}</span>
          {o.label && <span className="text-primary-gold/70">{o.label}</span>}
          <span className={o.priceCents === null ? "text-orange-300" : "text-primary-gold/75"}>{o.priceCents === null ? "sem preço" : formatBRL(o.priceCents)}</span>
        </span>
      ))}
      <span className={`flex items-center gap-1 ${printsAt ? "text-primary-gold/65" : "text-orange-300"}`}>
        <LuPrinter size={11} /> {printsAt ? sectorLabel(printsAt) : "sem impressora"}
      </span>
      {sale.addons.length > 0 && <span className="text-primary-gold/60">· {sale.addons.length === 1 ? "1 extra" : `${sale.addons.length} extras`}</span>}
    </span>
  );
}

export default function SaleItemRow({ item, sale, dirty, saving, problems, status, categorySector, sectors, usage, suggestFrom, addonLists, canEdit, onChange, onSave, onDiscard, onRemove, move }: Props) {
  const box = useRef<HTMLFormElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const focusFirst = useRef(false);
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Com mudança não salva, fica aberto
  const expanded = !!sale && (open || dirty);

  // Acabou de abrir: o cursor vai para o primeiro código vazio (ou o primeiro)
  useEffect(() => {
    if (expanded && focusFirst.current) {
      focusFirst.current = false;
      const codes = [...(box.current?.querySelectorAll<HTMLInputElement>("[data-code]") ?? [])];
      (codes.find((c) => !c.value) ?? codes[0])?.focus();
    }
  }, [expanded]);
  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  const printsAt = sale?.sector && (sale.sector === NO_PRINT || sectors.includes(sale.sector)) ? sale.sector : categorySector;
  const openEditor = () => {
    focusFirst.current = true;
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setTimeout(() => opener.current?.focus(), 0);
  };

  const title = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
      <StatusTag status={status} dirty={dirty} />
      <span className="text-sm font-medium text-primary-gold/90">{item.name}</span>
      {item.subtype && <span className="text-[11px] text-primary-gold/60">{item.subtype}</span>}
      {!item.isVisible && (
        <span className="flex items-center gap-1 text-[10px] text-primary-gold/60" title="Escondido no cardápio do cliente">
          <LuEyeOff size={11} /> oculto no cardápio
        </span>
      )}
    </span>
  );

  // ── Não configurado ──
  // Oculto no cardápio do cliente: mais apagado na lista (volta ao normal ao passar o mouse ou com o foco)
  const faded = item.isVisible ? "" : "opacity-55 transition-opacity hover:opacity-100 focus-within:opacity-100";
  if (!sale) {
    return (
      <li className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary-gold/10 bg-primary-black/20 px-3.5 py-2.5 ${faded}`}>
        {title}
        <span className="ml-auto max-w-full truncate text-[11px] text-primary-gold/60" title={item.value}>
          Cardápio: {item.value || "sem preço"}
        </span>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              focusFirst.current = true;
              setOpen(true);
              onChange(suggestMenuSale(item));
            }}
            className="cursor-pointer rounded-lg border border-dashed border-primary-gold/30 px-3 py-1 text-xs text-primary-gold/70 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Configurar
          </button>
        )}
      </li>
    );
  }

  // ── Fechado: resumo ──
  if (!expanded) {
    return (
      <li className={`flex items-stretch rounded-xl border border-primary-gold/10 bg-primary-black/30 ${faded}`}>
        {move && (
          <span className="flex shrink-0 flex-col justify-center gap-0.5 border-r border-primary-gold/10 px-1">
            {(["up", "down"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={move[d] ?? undefined}
                disabled={!move[d]}
                aria-label={d === "up" ? `Subir ${item.name}` : `Descer ${item.name}`}
                title={d === "up" ? "Subir na categoria" : "Descer na categoria"}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold disabled:cursor-default disabled:opacity-20 disabled:hover:bg-transparent"
              >
                {d === "up" ? <LuArrowUp size={14} /> : <LuArrowDown size={14} />}
              </button>
            ))}
          </span>
        )}
        <button
          ref={opener}
          type="button"
          onClick={openEditor}
          aria-expanded={false}
          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-primary-gold/[0.04] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60"
        >
          <span className="flex w-full items-center gap-2">
            {title}
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-primary-gold/60">
              {canEdit ? <LuPencil size={11} /> : <LuChevronDown size={12} />} {canEdit ? "Editar" : "Ver"}
            </span>
          </span>
          <Summary sale={sale} printsAt={printsAt} />
          {sale.active && problems.length > 0 && <span className="text-[11px] text-orange-200/80">{problems[0]}{problems.length > 1 ? ` (e mais ${problems.length - 1})` : ""}</span>}
        </button>
      </li>
    );
  }

  // ── Aberto: editor ──
  return (
    <li className={`rounded-xl border px-3.5 py-3 ${dirty ? "border-sky-400/30 bg-sky-400/[0.03]" : "border-primary-gold/25 bg-primary-black/30"}`}>
      <form
        ref={box}
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!dirty || saving) return;
          // Salvou: fecha (se falhar, a mudança continua e o editor fica aberto)
          setOpen(false);
          onSave();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          if (dirty) onDiscard();
          else close();
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {title}
          <button type="button" onClick={close} disabled={dirty} className="ml-auto cursor-pointer text-[11px] text-primary-gold/60 hover:text-primary-gold disabled:hidden">
            Fechar <span className="hidden opacity-60 sm:inline">Esc</span>
          </button>
        </div>

        <SaleEditor
          addonLists={addonLists}
          itemName={item.name}
          menuPrice={item.value}
          sale={sale}
          onChange={onChange}
          sectors={sectors}
          categorySector={categorySector}
          usage={usage}
          problems={problems}
          suggestFrom={suggestFrom}
          disabled={!canEdit || saving}
        />

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-2.5">
            {dirty ? (
              <>
                <button
                  type="submit"
                  disabled={saving}
                  className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-50"
                >
                  {saving ? "Salvando…" : "Salvar"} <span className="font-normal opacity-60">Enter</span>
                </button>
                <button type="button" onClick={onDiscard} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/60 hover:text-primary-gold">
                  {item.sale ? "Desfazer" : "Cancelar"} <span className="hidden opacity-60 sm:inline">Esc</span>
                </button>
              </>
            ) : (
              <span className="text-[11px] text-primary-gold/60">Salvo. Qualquer mudança aparece aqui para salvar.</span>
            )}
            {item.sale && (
              <button
                type="button"
                onClick={() => (confirmRemove ? (setConfirmRemove(false), setOpen(false), onRemove()) : setConfirmRemove(true))}
                className={`ml-auto flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${confirmRemove ? "bg-invalid-color/15 text-invalid-color" : "text-primary-gold/60 hover:text-invalid-color"}`}
              >
                <LuTrash2 size={12} /> {confirmRemove ? "Confirmar: voltar a não configurado" : "Voltar a não configurado"}
              </button>
            )}
          </div>
        )}
      </form>
    </li>
  );
}
