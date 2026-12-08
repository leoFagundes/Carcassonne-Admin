"use client";

/**
 * Pôr na conta, no fechamento: item do cardápio (por código ou nome) ou avulso.
 * Só na conta: não vira pedido e não imprime no setor.
 * Teclado: digita o código/nome, setas escolhem, Enter vai para a quantidade, Enter põe na conta.
 */
import { useMemo, useRef, useState } from "react";
import { LuPlus } from "react-icons/lu";
import { MAX_QTY, matchesSearch, MAX_AVULSO_CENTS } from "@/pedidos/orders";
import type { AddedLine } from "@/pedidos/bill";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../../lancar/bottomSheet";
import { inputClass, MoneyInput } from "../saleInputs";

export type MenuPick = { code: number; name: string; priceCents: number };

type Props = {
  menu: MenuPick[];
  comandas: { id: string; number: number }[];
  byName: string;
  onAdd: (line: Omit<AddedLine, "id">) => void;
  onClose: () => void;
};

const MAX_RESULTS = 8;

export default function AddToBill({ menu, comandas, byName, onAdd, onClose }: Props) {
  const [mode, setMode] = useState<"cardapio" | "avulso">("cardapio");
  const [term, setTerm] = useState("");
  const [hi, setHi] = useState(0);
  const [picked, setPicked] = useState<MenuPick | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [detail, setDetail] = useState("");
  const [comandaId, setComandaId] = useState(comandas[0]?.id ?? "");
  const [error, setError] = useState("");
  const qtyRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const t = term.trim();
    if (!t) return [];
    const list = menu.filter((m) => matchesSearch(m.name, m.code, t));
    // Código exato primeiro
    return list.sort((a, b) => Number(String(b.code) === t) - Number(String(a.code) === t) || a.code - b.code).slice(0, MAX_RESULTS);
  }, [menu, term]);

  const choose = (m: MenuPick) => {
    setPicked(m);
    setError("");
    requestAnimationFrame(() => qtyRef.current?.select());
  };

  const unit = mode === "cardapio" ? (picked?.priceCents ?? null) : price;
  const total = unit === null ? null : unit * qty;

  const submit = () => {
    if (!comandaId) return setError("Escolha a comanda.");
    if (mode === "cardapio") {
      if (!picked) return setError("Escolha um item do cardápio.");
      onAdd({ comandaId, code: picked.code, name: picked.name, detail: detail.trim(), qty, unitCents: picked.priceCents, byName });
    } else {
      const n = name.trim().replace(/\s+/g, " ");
      if (!n) return setError("Dê um nome ao avulso.");
      if (price === null || price <= 0 || price > MAX_AVULSO_CENTS) return setError("Informe o preço do avulso.");
      onAdd({ comandaId, code: 0, name: n.slice(0, 60), detail: detail.trim(), qty, unitCents: price, byName });
    }
    onClose();
  };

  const enterSubmits = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  const tab = (m: typeof mode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => {
        setMode(m);
        setError("");
      }}
      className={`h-10 flex-1 cursor-pointer rounded-lg text-sm ${mode === m ? "bg-primary-gold/15 font-semibold text-primary-gold" : "text-primary-gold/55 hover:text-primary-gold"}`}
    >
      {label}
    </button>
  );

  return (
    <BottomSheet
      title="Pôr na conta"
      subtitle="Só na conta: não vira pedido e não imprime no setor."
      onClose={onClose}
      autoFocus="input"
      footer={
        <div className="flex flex-col gap-2">
          {error && <p className="text-center text-sm text-orange-200">{error}</p>}
          <button
            type="button"
            onClick={submit}
            className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105"
          >
            <LuPlus size={18} /> Pôr na conta{total !== null ? ` · ${formatBRL(total)}` : ""}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <div role="tablist" aria-label="O que pôr na conta" className="flex gap-1 rounded-xl border border-primary-gold/15 p-1">
          {tab("cardapio", "Do cardápio")}
          {tab("avulso", "Avulso")}
        </div>

        {mode === "cardapio" ? (
          <div className="flex flex-col gap-2">
            {picked ? (
              <div className="flex items-center gap-3 rounded-xl border border-primary-gold/40 bg-primary-gold/[0.06] px-3 py-2.5">
                <span className="font-mono text-xs text-primary-gold/55">{picked.code}</span>
                <span className="min-w-0 flex-1 text-sm font-medium text-primary-gold">{picked.name}</span>
                <span className="text-sm tabular-nums text-primary-gold/80">{formatBRL(picked.priceCents)}</span>
                <button type="button" onClick={() => setPicked(null)} className="cursor-pointer rounded-md px-2 py-1 text-xs text-primary-gold/60 hover:text-primary-gold">
                  trocar
                </button>
              </div>
            ) : (
              <>
                <input
                  value={term}
                  onChange={(e) => {
                    setTerm(e.target.value);
                    setHi(0);
                    setError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      if (results.length) setHi((h) => (e.key === "ArrowDown" ? (h + 1) % results.length : (h - 1 + results.length) % results.length));
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      if (results[hi]) choose(results[hi]);
                    }
                  }}
                  placeholder="Código ou nome do item"
                  aria-label="Código ou nome do item"
                  role="combobox"
                  aria-controls="add-to-bill-results"
                  aria-expanded={results.length > 0}
                  className={`${inputClass} h-12 w-full text-base`}
                />
                {term.trim() && !results.length && <p className="text-xs text-primary-gold/50">Nada no cardápio com isso. Para algo fora do cardápio, use Avulso.</p>}
                {results.length > 0 && (
                  <ul id="add-to-bill-results" role="listbox" aria-label="Itens do cardápio" className="flex flex-col gap-1">
                    {results.map((m, i) => (
                      <li key={m.code} role="option" aria-selected={i === hi}>
                        <button
                          type="button"
                          onClick={() => choose(m)}
                          className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === hi ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/80 hover:bg-primary-gold/10"}`}
                        >
                          <span className="w-12 shrink-0 font-mono text-xs text-primary-gold/55">{m.code}</span>
                          <span className="min-w-0 flex-1">{m.name}</span>
                          <span className="tabular-nums text-primary-gold/70">{formatBRL(m.priceCents)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value.slice(0, 60));
                setError("");
              }}
              onKeyDown={enterSubmits}
              placeholder="Nome (ex.: Taxa de rolha)"
              aria-label="Nome do avulso"
              className={`${inputClass} h-11 min-w-0 flex-1`}
            />
            <MoneyInput value={price} onChange={setPrice} onKeyDown={enterSubmits} aria-label="Preço do avulso" className="h-11" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-primary-gold/70">
            Qtd.
            <input
              ref={qtyRef}
              value={String(qty)}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/\D/g, "").slice(0, 2));
                setQty(Math.min(MAX_QTY, Math.max(1, n || 1)));
              }}
              onKeyDown={enterSubmits}
              inputMode="numeric"
              className={`${inputClass} h-11 w-16 text-center tabular-nums`}
            />
          </label>
          <input
            value={detail}
            onChange={(e) => setDetail(e.target.value.slice(0, 60))}
            onKeyDown={enterSubmits}
            placeholder="Detalhe (opcional)"
            aria-label="Detalhe"
            className={`${inputClass} h-11 min-w-0 flex-1`}
          />
        </div>

        {comandas.length > 1 && (
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="mb-1 text-xs text-primary-gold/55">Na comanda</legend>
            {comandas.map((c) => (
              <label key={c.id} className={`flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${comandaId === c.id ? "border-primary-gold/60 text-primary-gold" : "border-primary-gold/15 text-primary-gold/60"}`}>
                <input type="radio" name="add-comanda" checked={comandaId === c.id} onChange={() => setComandaId(c.id)} className="accent-[#e6c56b]" />
                <span className="font-mono">{c.number}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </BottomSheet>
  );
}
