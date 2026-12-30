"use client";

/**
 * Pôr na conta, no fechamento: itens do cardápio (tocando na lista, por
 * categoria, ou buscando por código ou nome) e avulsos. Vários de uma vez: cada
 * toque soma na lista de baixo, com a quantidade; o botão põe todos na conta.
 * Só na conta: não vira pedido e não imprime no setor.
 * Teclado: digita ("3x chopp" já leva a quantidade), setas escolhem, Enter soma
 * o item; com a busca vazia, Enter põe na conta (Ctrl+Enter, de qualquer lugar).
 */
import { useMemo, useRef, useState } from "react";
import { LuMinus, LuPencil, LuPlus, LuReceiptText, LuSearch, LuX } from "react-icons/lu";
import { addToCart, cartTotal, menuCategories, parseAddTerm, searchMenu, setCartQty, type CartLine } from "@/pedidos/addCart";
import type { AddedLine } from "@/pedidos/bill";
import { MAX_AVULSO_CENTS } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../../lancar/bottomSheet";
import { LayerKeydown } from "../../lancar/layers";
import { inputClass, MoneyInput } from "../saleInputs";

export type MenuPick = { code: number; name: string; priceCents: number };

type Props = {
  menu: MenuPick[];
  codeCategory: Record<number, string>;
  /** Códigos que já estão na conta, do mais pedido ao menos ("mais um chopp"). */
  inBill: number[];
  comandas: { id: string; number: number }[];
  byName: string;
  /** Quantas linhas ainda cabem na conta. */
  room: number;
  onAdd: (lines: Omit<AddedLine, "id">[]) => void;
  onClose: () => void;
};

const IN_BILL = "\u0000conta";
const AVULSO = "\u0000avulso";
/** Sem busca nem categoria, a lista inteira pesaria no celular: mostra o começo. */
const MAX_SHOWN = 60;
const newKey = () => Math.random().toString(36).slice(2, 10);

export default function AddToBill({ menu, codeCategory, inBill, comandas, byName, room, onAdd, onClose }: Props) {
  const categories = useMemo(() => menuCategories(menu, codeCategory), [menu, codeCategory]);
  const already = useMemo(() => inBill.flatMap((code) => menu.find((m) => m.code === code) ?? []), [menu, inBill]);
  const [tab, setTab] = useState<string>(() => (already.length ? IN_BILL : (categories[0] ?? "")));
  const [text, setText] = useState("");
  const [hi, setHi] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [comandaId, setComandaId] = useState(comandas[0]?.id ?? "");
  const [name, setName] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [askClose, setAskClose] = useState(false);
  // Celular: o campo do detalhe só aparece ao tocar no lápis (a lista precisa do espaço)
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const { qty, term } = parseAddTerm(text);
  const searching = term !== "";
  const found = useMemo(() => {
    if (term) return searchMenu(menu, term);
    if (tab === IN_BILL) return already;
    return categories.length ? menu.filter((m) => codeCategory[m.code] === tab) : menu;
  }, [menu, codeCategory, categories.length, already, tab, term]);
  const shown = found.slice(0, MAX_SHOWN);
  const total = cartTotal(cart);
  const count = cart.reduce((t, l) => t + l.qty, 0);
  const inCart = (code: number) => cart.reduce((t, l) => t + (l.code === code && l.comandaId === comandaId ? l.qty : 0), 0);
  const numberOf = (id: string) => comandas.find((c) => c.id === id)?.number ?? "";

  const put = (line: { code: number; name: string; unitCents: number }, n: number) => {
    const next = addToCart(cart, { ...line, comandaId, detail: "", qty: n, byName }, newKey);
    if (next.length > room) return setError(room > 0 ? `Cabem mais ${room} ${room === 1 ? "linha" : "linhas"} nesta conta.` : "A conta já está no limite de itens postos no fechamento.");
    setCart(next);
    setError("");
    setAskClose(false);
  };
  const putItem = (m: MenuPick, n = qty) => put({ code: m.code, name: m.name, unitCents: m.priceCents }, n);
  const putAvulso = () => {
    const n = name.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!n) return setError("Dê um nome ao avulso.");
    if (price === null || price <= 0 || price > MAX_AVULSO_CENTS) return setError("Informe o preço do avulso.");
    put({ code: 0, name: n, unitCents: price }, 1);
    setName("");
    setPrice(null);
    nameRef.current?.focus();
  };
  const submit = () => {
    // Avulso digitado e ainda não somado: não deixa para trás sem avisar
    if (tab === AVULSO && !searching && (name.trim() || price)) return setError("Falta tocar em Somar para o avulso entrar.");
    if (!cart.length) return setError("Escolha pelo menos um item.");
    onAdd(cart.map((l): Omit<AddedLine, "id"> => ({ comandaId: l.comandaId, code: l.code, name: l.name, detail: l.detail.trim(), qty: l.qty, unitCents: l.unitCents, byName: l.byName })));
    onClose();
  };
  const close = () => {
    if (cart.length && !askClose) {
      setAskClose(true);
      return false;
    }
    onClose();
  };
  const move = (step: number) => {
    if (!shown.length) return;
    const next = (hi + step + shown.length) % shown.length;
    setHi(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const pickTab = (t: string) => {
    setTab(t);
    setText("");
    setHi(0);
    setError("");
    if (t === AVULSO) requestAnimationFrame(() => nameRef.current?.focus());
  };

  const chip = (id: string, label: string) => {
    const on = !searching && tab === id;
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => pickTab(id)}
        className={`h-9 cursor-pointer whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors ${
          on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/25 text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold"
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <BottomSheet
      tall
      wide
      title="Pôr na conta"
      subtitle="Só na conta: não vira pedido e não imprime no setor."
      onClose={close}
      onBack={close}
      autoFocus="input"
      footer={
        <div className="flex flex-col gap-2">
          {cart.length > 0 && (
            <ul aria-label="Vai para a conta" className="flex max-h-32 flex-col gap-1.5 overflow-y-auto overscroll-contain sm:max-h-56">
              {cart.map((l) => (
                <li key={l.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-primary-gold/20 bg-primary-gold/[0.05] py-1 pl-1 pr-2">
                  <span className="flex shrink-0 items-center">
                    <button type="button" onClick={() => setCart((c) => setCartQty(c, l.key, l.qty - 1))} aria-label={l.qty === 1 ? `Tirar ${l.name}` : `Menos um ${l.name}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-primary-gold/80 hover:bg-primary-gold/15 hover:text-primary-gold">
                      {l.qty === 1 ? <LuX size={14} /> : <LuMinus size={14} />}
                    </button>
                    <span className="w-6 text-center text-sm font-bold text-primary-gold tabular-nums">{l.qty}</span>
                    <button type="button" onClick={() => setCart((c) => setCartQty(c, l.key, l.qty + 1))} aria-label={`Mais um ${l.name}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-primary-gold/80 hover:bg-primary-gold/15 hover:text-primary-gold">
                      <LuPlus size={14} />
                    </button>
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-tight text-primary-gold">
                    {l.name}
                    {comandas.length > 1 && <span className="ml-1.5 rounded bg-primary-gold/15 px-1 font-mono text-[11px]">{numberOf(l.comandaId)}</span>}
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-primary-gold tabular-nums">{formatBRL(l.qty * l.unitCents)}</span>
                  <button
                    type="button"
                    onClick={() => setDetailFor((k) => (k === l.key ? null : l.key))}
                    aria-label={`Escrever um detalhe em ${l.name}`}
                    aria-expanded={detailFor === l.key || !!l.detail}
                    className={`-mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-primary-gold/70 hover:text-primary-gold sm:hidden ${l.detail ? "hidden" : ""}`}
                  >
                    <LuPencil size={14} aria-hidden />
                  </button>
                  <input
                    value={l.detail}
                    onChange={(e) => {
                      const detail = e.target.value.slice(0, 60);
                      setCart((c) => c.map((x) => (x.key === l.key ? { ...x, detail } : x)));
                    }}
                    placeholder="Detalhe (opcional)"
                    aria-label={`Detalhe de ${l.name}`}
                    className={`${inputClass} h-9 w-full sm:w-44 ${detailFor === l.key || l.detail ? "" : "max-sm:hidden"}`}
                  />
                </li>
              ))}
            </ul>
          )}
          {(error || askClose) && (
            <p role="alert" className="text-center text-sm text-orange-200">
              {error || "Os itens escolhidos ainda não estão na conta. Fechar de novo descarta."}
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!cart.length && !error}
            className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105 disabled:cursor-default disabled:opacity-40"
          >
            <LuReceiptText size={17} aria-hidden /> {cart.length ? `Pôr ${count} ${count === 1 ? "item" : "itens"} na conta · ${formatBRL(total)}` : "Escolha os itens"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-1 sm:min-h-[22rem]">
        <LayerKeydown
          onKey={(e) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            submit();
          }}
        />
        {comandas.length > 1 && (
          <div role="radiogroup" aria-label="Na comanda" className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-primary-gold/70">Na comanda</span>
            {comandas.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={comandaId === c.id}
                onClick={() => setComandaId(c.id)}
                className={`h-9 cursor-pointer rounded-lg border px-3 font-mono text-sm font-bold transition-colors ${comandaId === c.id ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50"}`}
              >
                {c.number}
              </button>
            ))}
          </div>
        )}
        <div className="relative">
          <LuSearch size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-primary-gold/60" />
          <input
            ref={searchRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setHi(0);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                move(e.key === "ArrowDown" ? 1 : -1);
              } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                if (!searching) return cart.length ? submit() : undefined;
                if (!shown[hi]) return;
                putItem(shown[hi]);
                setText("");
                setHi(0);
              } else if (e.key === "Escape" && text) {
                e.preventDefault();
                e.stopPropagation();
                setText("");
              }
            }}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Código ou nome (3x chopp)"
            aria-label="Buscar item por código ou nome"
            role="combobox"
            aria-controls="add-to-bill-results"
            aria-expanded={shown.length > 0}
            className={`${inputClass} h-12 w-full pl-9 pr-10 text-base`}
          />
          {text && (
            <button
              type="button"
              onClick={() => {
                setText("");
                searchRef.current?.focus();
              }}
              aria-label="Limpar a busca"
              className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center text-primary-gold/60 hover:text-primary-gold"
            >
              <LuX size={15} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorias">
          {already.length > 0 && chip(IN_BILL, "Já na conta")}
          {categories.map((c) => chip(c, c))}
          {chip(AVULSO, "Avulso")}
        </div>

        {tab === AVULSO && !searching ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              putAvulso();
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => {
                setName(e.target.value.slice(0, 60));
                setError("");
              }}
              placeholder="Nome (ex.: Taxa de rolha)"
              aria-label="Nome do avulso"
              className={`${inputClass} h-11 min-w-0 flex-[1_1_12rem]`}
            />
            <MoneyInput value={price} onChange={setPrice} aria-label="Preço do avulso" className="h-11" />
            <button type="submit" className="flex h-11 flex-auto cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/50 px-4 text-sm font-semibold text-primary-gold hover:bg-primary-gold/10 sm:flex-none">
              <LuPlus size={15} aria-hidden /> Somar
            </button>
          </form>
        ) : shown.length ? (
          <>
            <ul ref={listRef} id="add-to-bill-results" aria-label="Itens do cardápio" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {shown.map((m, i) => {
                const n = inCart(m.code);
                const marked = searching && i === hi;
                return (
                  <li key={m.code}>
                    <button
                      type="button"
                      onClick={() => putItem(m)}
                      aria-label={`${m.name}, ${formatBRL(m.priceCents)}${n ? `, ${n} na lista` : ""}: somar`}
                      className={`flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-colors ${
                        marked ? "border-primary-gold bg-primary-gold/15" : n ? "border-primary-gold/50 bg-primary-gold/[0.07]" : "border-primary-gold/15 hover:border-primary-gold/50 hover:bg-primary-gold/[0.05]"
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="text-sm font-medium text-primary-gold">{m.name}</span>
                        <span className="text-[11px] text-primary-gold/65 tabular-nums">
                          <span className="font-mono">{m.code}</span> · {formatBRL(m.priceCents)}
                        </span>
                      </span>
                      <span aria-hidden className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold tabular-nums ${n ? "bg-primary-gold text-primary-black" : "border border-primary-gold/30 text-primary-gold/80"}`}>
                        {n ? `${n}x` : <LuPlus size={15} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {found.length > shown.length && <p className="text-xs text-primary-gold/65">Mostrando {shown.length} de {found.length}: a busca acha o resto.</p>}
          </>
        ) : (
          <p className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/75">
            {searching ? "Nada no cardápio com isso." : "Nenhum item nesta categoria."}
            {searching && (
              <button
                type="button"
                onClick={() => {
                  setName(term.slice(0, 60));
                  pickTab(AVULSO);
                }}
                className="h-9 cursor-pointer rounded-lg border border-primary-gold/35 px-3 text-xs font-semibold text-primary-gold hover:border-primary-gold"
              >
                Pôr “{term.slice(0, 24)}” como avulso
              </button>
            )}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
