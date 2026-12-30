"use client";

/**
 * Editor dos dados de venda de UM item do cardápio, sem lista, sem salvar e
 * sem banco: recebe o item e devolve o que mudou (onChange). Assim pode ser
 * usado na lista do Cardápio de vendas, num passo a passo, numa janela ou
 * dentro do formulário do Cardápio, sem reescrever nada.
 *
 * Três perguntas, na ordem em que se pensa:
 *   1. Qual o código e o preço? (e se tem tamanhos/sabores)
 *   2. Em qual impressora sai?
 *   3. Tem extras cobrados à parte?
 * Ao lado, a prévia de como aparece na hora de lançar o pedido.
 */
import { LuCheck, LuCircleAlert, LuPlus, LuPrinter, LuX } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { MAX_ADDONS, MAX_OPTIONS, newSaleId, nextFreeCode, offersHalf, salePreview, usedCodes, withActive, type MenuSale, type SaleAddon, type SaleOption } from "@/pedidos/catalog";
import { NO_PRINT, sectorLabel, type AddonList } from "@/pedidos/config";
import AddonListSelect from "./addonListSelect";
import { CodeInput, inputClass, MoneyInput } from "./saleInputs";

export type SaleEditorProps = {
  /** Nome do item no cardápio (vai na comanda). */
  itemName: string;
  /** Preço como está escrito no cardápio, só para conferir. */
  menuPrice?: string;
  sale: MenuSale;
  onChange: (sale: MenuSale) => void;
  sectors: string[];
  /** Setor da categoria do item (null se a categoria não tem). */
  categorySector: string | null;
  /** Códigos em uso no cardápio todo (para avisar repetido e sugerir o próximo livre). */
  usage: Map<number, string[]>;
  /** O que ainda falta (menuSaleProblems). */
  problems: string[];
  /** De onde começar a procurar código livre (ex.: os códigos da mesma categoria). */
  suggestFrom?: number;
  /** Listas de opções dos extras (ex.: Molhos). */
  addonLists?: AddonList[];
  disabled?: boolean;
};

const blankOption = (): SaleOption => ({ id: newSaleId(), label: "", code: null, priceCents: null });

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-gold/15 text-[10px] font-semibold text-primary-gold">{n}</span>
        <h4 className="text-xs font-semibold text-primary-gold/85">{title}</h4>
        {hint && <span className="text-[11px] text-primary-gold/60">{hint}</span>}
      </div>
      <div className="sm:pl-7">{children}</div>
    </section>
  );
}

export default function SaleEditor({ itemName, menuPrice, sale, onChange, sectors, categorySector, usage, problems, suggestFrom = 1, addonLists = [], disabled }: SaleEditorProps) {
  const update = (patch: Partial<MenuSale>) => onChange({ ...sale, ...patch });
  const setOption = (i: number, patch: Partial<SaleOption>) => update({ options: sale.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const setAddon = (i: number, patch: Partial<SaleAddon>) => update({ addons: sale.addons.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const multi = sale.options.length > 1;
  // Sem a chave quando desmarca (o banco não aceita campo vazio)
  const toggleHalf = (i: number, on: boolean) =>
    update({
      options: sale.options.map((o, j) => {
        if (j !== i) return o;
        const { half: _half, ...rest } = o;
        void _half;
        return on ? { ...rest, half: true as const } : rest;
      }),
    });
  const repeated = (code: number | null) => code !== null && (usage.get(code)?.length ?? 0) > 1;
  /** Próximo código livre, sem repetir os já digitados neste item. */
  const freeCode = () => nextFreeCode([...usedCodes(usage), ...sale.options.map((o) => o.code).filter((c): c is number => c !== null)], suggestFrom);

  const sectorMissing = !!sale.sector && sale.sector !== NO_PRINT && !sectors.includes(sale.sector);
  const printsAt = sale.sector && !sectorMissing ? sale.sector : categorySector;

  const codeField = (o: SaleOption, i: number) => (
    <span className="flex items-center gap-1.5">
      <CodeInput data-code="" value={o.code} onChange={(code) => setOption(i, { code })} invalid={repeated(o.code)} aria-label={`Código${multi ? ` (${o.label || "opção"})` : ""}`} />
      {o.code === null && !disabled && (
        <button
          type="button"
          onClick={() => {
            const c = freeCode();
            if (c !== null) setOption(i, { code: c });
          }}
          className="cursor-pointer whitespace-nowrap text-[11px] text-primary-gold/65 underline-offset-2 hover:text-primary-gold hover:underline"
          title="Preenche com o menor código ainda não usado"
        >
          usar {freeCode() ?? "—"}
        </button>
      )}
    </span>
  );

  return (
    <fieldset disabled={disabled} className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <Step n={1} title="Código e preço" hint={menuPrice ? `no cardápio: ${menuPrice}` : undefined}>
          {!multi ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-[11px] text-primary-gold/65">
                  Código para lançar
                  {codeField(sale.options[0], 0)}
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-primary-gold/65">
                  Preço
                  <MoneyInput value={sale.options[0].priceCents} onChange={(priceCents) => setOption(0, { priceCents })} aria-label="Preço" />
                </label>
              </div>
              <button
                type="button"
                onClick={() => update({ options: [{ ...sale.options[0], label: sale.options[0].label || "" }, blankOption()] })}
                className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/65 hover:text-primary-gold"
              >
                <LuPlus size={12} /> Tem tamanhos ou sabores com preço diferente? Separar em opções
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(4.5rem,1fr)_auto_6rem_1.75rem] gap-1.5 text-[10px] sm:grid-cols-[minmax(4.5rem,1fr)_auto_7rem_1.75rem] sm:gap-2 uppercase tracking-wide text-primary-gold/60">
                <span>Opção</span>
                <span>Código</span>
                <span className="text-right">Preço</span>
                <span />
              </div>
              {sale.options.map((o, i) => (
                <div key={o.id} className="grid grid-cols-[minmax(4.5rem,1fr)_auto_6rem_1.75rem] items-center gap-1.5 sm:grid-cols-[minmax(4.5rem,1fr)_auto_7rem_1.75rem] sm:gap-2">
                  <input
                    value={o.label}
                    onChange={(e) => setOption(i, { label: e.target.value.slice(0, 40) })}
                    placeholder="Ex.: 500 ml, Broto"
                    aria-label="Nome da opção"
                    className={`${inputClass} min-w-0 ${!o.label ? "border-orange-300/40" : ""}`}
                  />
                  {codeField(o, i)}
                  <MoneyInput value={o.priceCents} onChange={(priceCents) => setOption(i, { priceCents })} aria-label={`Preço (${o.label || "opção"})`} />
                  <button
                    type="button"
                    onClick={() => update({ options: sale.options.filter((_, j) => j !== i) })}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
                    aria-label={`Tirar a opção ${o.label}`}
                  >
                    <LuX size={14} />
                  </button>
                </div>
              ))}
              {sale.options.length < MAX_OPTIONS && (
                <button
                  type="button"
                  onClick={() => update({ options: [...sale.options, blankOption()] })}
                  className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/65 hover:text-primary-gold"
                >
                  <LuPlus size={12} /> outra opção
                </button>
              )}
            </div>
          )}
          {offersHalf(itemName) && <HalfPicker options={sale.options} onToggle={toggleHalf} />}
        </Step>

        <Step n={2} title="Sai em qual impressora?">
          <div role="radiogroup" aria-label="Impressora do item" className="flex flex-wrap gap-1.5">
            {[
              { value: null as string | null, label: categorySector ? `${categorySector === NO_PRINT ? "Não imprimir" : categorySector} (da categoria)` : "Da categoria (sem setor)" },
              ...sectors.filter((s) => s !== categorySector).map((s) => ({ value: s as string | null, label: s })),
              ...(categorySector === NO_PRINT ? [] : [{ value: NO_PRINT as string | null, label: "Não imprimir" }]),
            ].map(
              (opt) => {
                const on = (sale.sector ?? null) === opt.value || (opt.value === null && sectorMissing);
                return (
                  <button
                    key={opt.label}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => update({ sector: opt.value })}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      on ? "border-primary-gold bg-primary-gold/15 font-semibold text-primary-gold" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/45"
                    } ${opt.value === null && !categorySector ? "border-dashed" : ""}`}
                  >
                    {opt.label}
                  </button>
                );
              },
            )}
          </div>
          {sectorMissing && <p className="mt-1 text-[11px] text-orange-200/80">O setor {sale.sector} não existe mais; escolha outro.</p>}
          {printsAt === NO_PRINT && <p className="mt-1 text-[11px] text-primary-gold/65">Entra na comanda e na conta; só não sai no papel (o garçom pega).</p>}
        </Step>

        <Step n={3} title="Extras cobrados à parte" hint="opcional">
          <div className="flex flex-col gap-1.5">
            {sale.addons.map((a, i) => (
              <div key={a.id} className={`flex items-center gap-2 ${addonLists.length ? "flex-wrap" : ""}`}>
                <span className="text-xs text-primary-gold/60">+</span>
                <input
                  value={a.label}
                  onChange={(e) => setAddon(i, { label: e.target.value.slice(0, 40) })}
                  placeholder="Ex.: Bacon"
                  aria-label="Nome do extra"
                  className={`${inputClass} min-w-0 flex-1 ${addonLists.length ? "basis-32" : ""}`}
                />
                <AddonListSelect addon={a} lists={addonLists} onChange={(next) => update({ addons: sale.addons.map((x, j) => (j === i ? next : x)) })} />
                <MoneyInput value={a.priceCents} onChange={(priceCents) => setAddon(i, { priceCents })} aria-label={`Preço do extra ${a.label}`} />
                <button
                  type="button"
                  onClick={() => update({ addons: sale.addons.filter((_, j) => j !== i) })}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
                  aria-label={`Tirar o extra ${a.label}`}
                >
                  <LuX size={14} />
                </button>
              </div>
            ))}
            {sale.addons.length < MAX_ADDONS && (
              <button
                type="button"
                onClick={() => update({ addons: [...sale.addons, { id: newSaleId(), label: "", priceCents: null }] })}
                className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/65 hover:text-primary-gold"
              >
                <LuPlus size={12} /> {sale.addons.length ? "outro extra" : "adicionar um extra (ex.: + bacon R$ 5,00)"}
              </button>
            )}
          </div>
        </Step>
      </div>

      <SalePreviewCard itemName={itemName} sale={sale} printsAt={printsAt} problems={problems} onToggleActive={(active) => onChange(withActive(sale, active))} disabled={disabled} />
    </fieldset>
  );
}

/** Pizza: quais opções podem ser meio a meio (cada uma divide com a mesma opção das outras pizzas marcadas). */
function HalfPicker({ options, onToggle }: { options: SaleOption[]; onToggle: (i: number, on: boolean) => void }) {
  const multi = options.length > 1;
  return (
    <div className="mt-3 flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-gold/[0.03] px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xs font-semibold text-primary-gold/85">Meio a meio</span>
        <span className="text-[11px] text-primary-gold/60">
          {multi ? "divide com a mesma opção das outras pizzas marcadas" : "divide com as outras pizzas marcadas"}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o, i) => {
          const on = !!o.half;
          const label = multi ? o.label || "opção sem nome" : "Pode ser meio a meio";
          return (
            <button
              key={o.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-label={multi ? `${label}: pode ser meio a meio` : label}
              onClick={() => onToggle(i, !on)}
              className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors ${
                on ? "border-primary-gold/70 bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/45 hover:text-primary-gold/85"
              }`}
            >
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/40"}`}>
                {on && <LuCheck size={11} strokeWidth={3} />}
              </span>
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Prévia em forma de comanda: o que aparece ao lançar, onde imprime e o que falta. */
export function SalePreviewCard({
  itemName,
  sale,
  printsAt,
  problems,
  onToggleActive,
  disabled,
}: {
  itemName: string;
  sale: MenuSale;
  printsAt: string | null;
  problems: string[];
  onToggleActive?: (active: boolean) => void;
  disabled?: boolean;
}) {
  const lines = salePreview(itemName, sale);
  return (
    <aside className="flex flex-col gap-2.5 self-start rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3">
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Na hora do pedido</span>
      <div className={`flex flex-col gap-1 rounded-lg bg-[#f4efe2] px-3 py-2 font-mono text-[11px] text-[#2a241a] ${sale.active ? "" : "opacity-40"}`}>
        {lines.map((l) => (
          <div key={l.id} className="flex gap-2">
            <span className="w-10 shrink-0 font-semibold">{l.code ?? "???"}</span>
            <span className="min-w-0 flex-1 truncate">{l.name || itemName}</span>
            {offersHalf(itemName) && sale.options.find((o) => o.id === l.id)?.half && (
              <span className="shrink-0 font-semibold" title="Pode ser meio a meio">
                ½
              </span>
            )}
            <span className="shrink-0">{l.priceCents === null ? "R$ ?" : formatBRL(l.priceCents)}</span>
          </div>
        ))}
        {sale.addons.map((a) => (
          <div key={a.id} className="flex gap-2 text-[#2a241a]/70">
            <span className="w-10 shrink-0" />
            <span className="min-w-0 flex-1 truncate">+ {a.label || "extra"}</span>
            <span className="shrink-0">{a.priceCents === null ? "R$ ?" : formatBRL(a.priceCents)}</span>
          </div>
        ))}
        <div className="mt-1 flex items-center gap-1 border-t border-dashed border-[#2a241a]/25 pt-1 text-[10px] uppercase">
          <LuPrinter size={11} /> {printsAt ? sectorLabel(printsAt) : "sem impressora"}
        </div>
      </div>
      {sale.active ? (
        problems.length ? (
          <ul className="flex flex-col gap-1 text-[11px] text-orange-200/85">
            {problems.map((p) => (
              <li key={p} className="flex gap-1.5">
                <LuCircleAlert size={12} className="mt-px shrink-0" /> {p}
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
            <LuCheck size={13} /> Pronto para lançar
          </p>
        )
      ) : (
        <p className="text-[11px] text-primary-gold/65">Fora dos pedidos: não aparece na hora de lançar.</p>
      )}
      {onToggleActive && (
        <label className="flex cursor-pointer items-center gap-2 border-t border-primary-gold/10 pt-2 text-[11px] text-primary-gold/65">
          <input type="checkbox" checked={sale.active} disabled={disabled} onChange={(e) => onToggleActive(e.target.checked)} className="h-3.5 w-3.5 accent-[#e6c56b]" />
          Aparece na hora de lançar
        </label>
      )}
    </aside>
  );
}
