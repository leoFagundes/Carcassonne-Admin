"use client";

/**
 * A conta na tela: cada linha com o preço cheio riscado quando teve desconto,
 * combos automáticos (com o que foi pedido) e entradas; depois subtotal,
 * desconto na conta, serviço (liga/desliga) e total. Tocar numa linha abre o
 * ajuste (quem tem "Dar desconto e cortesia"). Combo dá para desfazer um a um;
 * o desconto por consumo mostra a regra, quanto falta e pode ser tirado.
 */
import { useEffect, useRef, useState } from "react";
import {
  LuPackage,
  LuPackagePlus,
  LuPercent,
  LuPlus,
  LuTicket,
  LuUndo2,
  LuX,
} from "react-icons/lu";
import {
  addedLineId,
  type Adjustment,
  type BillResult,
  type BillRow,
} from "@/pedidos/bill";
import {
  templateScope,
  type DiscountTemplate,
} from "@/pedidos/discountTemplates";
import { billChange, type BillChange } from "@/pedidos/billChange";
import { formatBRL } from "@/rental/money";
import { useShortcutLabel } from "../shortcuts";

/**
 * O total mudou (combo, desconto, serviço, pedido que chegou…): guarda a
 * diferença e o motivo por 5 s. Abrir a conta não conta como mudança.
 */
function useBillChange(bill: BillResult): (BillChange & { id: number }) | null {
  const prev = useRef<BillResult | null>(null);
  const [change, setChange] = useState<(BillChange & { id: number }) | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bill;
    const c = before && billChange(before, bill);
    if (c) setChange({ ...c, id: Date.now() });
  }, [bill]);
  useEffect(() => {
    if (!change) return;
    const t = setTimeout(() => setChange(null), 5000);
    return () => clearTimeout(t);
  }, [change]);
  return change;
}

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;

export function adjustText(a: Adjustment): string {
  if (a.mode === "cortesia") return "cortesia";
  if (a.mode === "cancelar") return "cancelado";
  if (a.mode === "percentual") return `−${pct(a.amount)}`;
  return `−${formatBRL(a.amount)}`;
}

function Switch({
  on,
  label,
  hint,
  onToggle,
  kbd,
}: {
  on: boolean;
  label: string;
  hint?: string;
  onToggle: () => void;
  kbd?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 text-left text-sm text-primary-gold/80 hover:text-primary-gold"
    >
      <span
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-primary-gold" : "bg-primary-gold/20"}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-primary-black transition-all ${on ? "left-[18px]" : "left-0.5"}`}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span>{label}</span>
        {hint && (
          <span className="text-[11px] text-primary-gold/60">{hint}</span>
        )}
      </span>
      {kbd && (
        <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 lg:inline">
          {kbd}
        </kbd>
      )}
    </button>
  );
}

function Row({
  row,
  number,
  canAdjust,
  onAdjust,
  onUndoCombo,
  onRemoveAdded,
  flash = false,
}: {
  row: BillRow;
  number: number | null;
  /** O total acabou de mudar por causa desta linha. */
  flash?: boolean;
  canAdjust: boolean;
  onAdjust: (row: BillRow) => void;
  onUndoCombo: (row: BillRow) => void;
  onRemoveAdded?: (row: BillRow) => void;
}) {
  const added = addedLineId(row.lineId) !== null;
  const canceled = row.adjustment?.mode === "cancelar";
  // Entrada que um combo lançado já cobre não tem o que ajustar (o ajuste é no combo)
  const clickable = canAdjust && row.type !== "combo" && row.auto !== "combo";
  const body = (
    <>
      <span
        className={`mt-px w-8 shrink-0 text-right text-sm font-bold tabular-nums ${canceled ? "text-primary-gold/60" : "text-primary-gold"}`}
      >
        {row.qty}x
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
        <span
          className={`flex flex-wrap items-center gap-x-1.5 text-sm font-medium ${canceled ? "text-primary-gold/60 line-through" : "text-primary-gold/95"}`}
        >
          {row.type === "combo" && (
            <LuPackage size={14} className="text-emerald-300/80" aria-hidden />
          )}
          {row.type === "entrada" && (
            <LuTicket size={14} className="text-primary-gold/65" aria-hidden />
          )}
          {row.label}
          {number !== null && (
            <span className="rounded bg-primary-gold/10 px-1 font-mono text-[10px] font-normal text-primary-gold/70">
              {number}
            </span>
          )}
        </span>
        {row.detail && (
          <span className="text-xs text-primary-gold/65">{row.detail}</span>
        )}
        {row.type === "combo" && (
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-emerald-300/85">
            {row.manual ? "Combo montado no fechamento" : "Combo automático"} ·
            economia de {formatBRL(row.discountCents)}
            {row.comboId && (
              <button
                type="button"
                onClick={() => onUndoCombo(row)}
                aria-label={`Desfazer o combo ${row.label}: cobrar os itens separados`}
                className="flex cursor-pointer items-center gap-1 rounded-md border border-primary-gold/20 px-1.5 py-0.5 text-[11px] text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <LuUndo2 size={11} /> desfazer
              </button>
            )}
          </span>
        )}
        {row.auto === "consumo" && (
          <span className="text-xs text-emerald-300/85">
            Desconto por consumo · −{formatBRL(row.discountCents)}
          </span>
        )}
        {row.auto === "aniversariante" && (
          <span className="text-xs text-emerald-300/85">
            Aniversariante · a entrada sai pela regra
          </span>
        )}
        {row.adjustment && (
          <span
            className={`text-xs ${canceled ? "text-invalid-color/80" : "text-sky-200/85"}`}
          >
            {adjustText(row.adjustment)} · {row.adjustment.reason}
            {row.adjustment.byName ? ` · ${row.adjustment.byName}` : ""}
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end leading-tight tabular-nums">
        {row.discountCents > 0 && (
          <span className="text-[11px] text-primary-gold/60 line-through">
            {formatBRL(row.grossCents)}
          </span>
        )}
        <span
          className={`text-sm font-semibold ${canceled ? "text-primary-gold/60" : "text-primary-gold"}`}
        >
          {formatBRL(row.netCents)}
        </span>
      </span>
    </>
  );
  const cls = `${flash ? "bill-row-flash " : ""}flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left ${
    row.type === "combo"
      ? "border-emerald-400/20 bg-emerald-400/[0.04]"
      : row.adjustment
        ? "border-sky-300/25 bg-sky-300/[0.04]"
        : "border-primary-gold/12 bg-secondary-black/50"
  }`;
  return (
    <li className="flex items-stretch gap-1">
      {clickable ? (
        <button
          type="button"
          onClick={() => onAdjust(row)}
          className={`${cls} cursor-pointer transition-colors hover:border-primary-gold/40`}
          aria-label={`${row.qty}x ${row.label}: ajustar`}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {added && onRemoveAdded && (
        <button
          type="button"
          onClick={() => onRemoveAdded(row)}
          aria-label={`Tirar da conta: ${row.label}`}
          title="Tirar da conta"
          className="flex w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary-gold/12 text-primary-gold/60 hover:border-invalid-color/50 hover:text-invalid-color"
        >
          <LuX size={15} />
        </button>
      )}
    </li>
  );
}

type Props = {
  bill: BillResult;
  numberOf: (comandaId: string | null) => number | null;
  canAdjust: boolean;
  onAdjust: (row: BillRow) => void;
  serviceOn: boolean;
  onToggleService: () => void;
  combosOn: boolean;
  hasCombos: boolean;
  onToggleCombos: () => void;
  /** Combos desfeitos nesta conta (voltam com "Voltar"). */
  skippedCombos: { id: string; name: string }[];
  /** Desfaz o combo da linha (automático: não monta mais esse; na mão: tira). */
  onUndoCombo: (row: BillRow) => void;
  onRestoreCombo: (id: string) => void;
  /** Abre "Montar combo" (sem: não há combo cadastrado). */
  onBuildCombo?: () => void;
  /** Combos (que não juntam sozinhos) que dá para montar agora e saem mais baratos: aviso no botão. */
  readyCombos?: string[];
  consumoOn: boolean;
  onToggleConsumo: () => void;
  onContaDiscount: () => void;
  onRemoveContaAdjustment: (id: string) => void;
  /** Abre "Pôr na conta" (item do cardápio ou avulso, só na conta). */
  onAddToBill?: () => void;
  onRemoveAdded?: (row: BillRow) => void;
  /** Modelos de desconto ativos e quantos ajustes cada um pôs nesta conta. */
  templates?: { t: DiscountTemplate; applied: number }[];
  onToggleTemplate?: (t: DiscountTemplate) => void;
};

export default function BillLines({
  bill,
  numberOf,
  canAdjust,
  onAdjust,
  serviceOn,
  onToggleService,
  combosOn,
  hasCombos,
  onToggleCombos,
  skippedCombos,
  onUndoCombo,
  onRestoreCombo,
  onBuildCombo,
  readyCombos = [],
  consumoOn,
  onToggleConsumo,
  onContaDiscount,
  onRemoveContaAdjustment,
  onAddToBill,
  onRemoveAdded,
  templates = [],
  onToggleTemplate,
}: Props) {
  const addKey = useShortcutLabel("fechar.adicionar");
  const serviceKey = useShortcutLabel("fechar.servico");
  const combosKey = useShortcutLabel("fechar.combos");
  const consumoKey = useShortcutLabel("fechar.consumo");
  const buildKey = useShortcutLabel("fechar.montar");
  // Avisos fechados no X (voltam se a conta for aberta de novo)
  const [hidden, setHidden] = useState<string[]>([]);
  const c = bill.consumo;
  const consumoHint = !consumoOn
    ? "Tirado nesta conta"
    : [
        `A cada ${formatBRL(c.everyCents)} · consumo ${formatBRL(c.baseCents)}`,
        c.applied
          ? c.applied === 1
            ? "1 entrada com desconto"
            : `${c.applied} entradas com desconto`
          : "",
        c.missingCents !== null
          ? `faltam ${formatBRL(c.missingCents)} para mais um`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
  const discountKey = useShortcutLabel("fechar.desconto");
  const change = useBillChange(bill);
  const why = change ? [...change.reasons.slice(0, 2), ...(change.reasons.length > 2 ? [`e mais ${change.reasons.length - 2}`] : [])].join(" · ") : "";
  const delta = change ? `${change.deltaCents < 0 ? "−" : "+"}${formatBRL(Math.abs(change.deltaCents))}` : "";
  return (
    <div className="flex flex-col gap-3">
      {bill.rows.length ? (
        <ul className="flex flex-col gap-1.5" aria-label="Linhas da conta">
          {bill.rows.map((r) => (
            <Row
              key={r.key}
              row={r}
              number={r.type === "combo" ? null : numberOf(r.comandaId)}
              canAdjust={canAdjust}
              onAdjust={onAdjust}
              onUndoCombo={onUndoCombo}
              onRemoveAdded={onRemoveAdded}
              flash={!!change?.rowKeys.includes(r.key)}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/65">
          Nada lançado nesta conta.
        </p>
      )}
      {onAddToBill && (
        <button
          type="button"
          onClick={onAddToBill}
          className="flex h-10 w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-primary-gold/25 px-3 text-sm text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold"
        >
          <LuPlus size={14} /> Pôr na conta
          <span className="text-[11px] text-primary-gold/60">
            item esquecido ou avulso
          </span>
          <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 lg:inline">
            {addKey}
          </kbd>
        </button>
      )}

      {bill.warnings.filter((w) => !hidden.includes(w)).map((w) => (
        <p
          key={w}
          role="status"
          className="flex items-start gap-2 rounded-lg border border-orange-300/30 py-2 pl-3 pr-1.5 text-xs text-orange-200"
        >
          <span className="min-w-0 flex-1 self-center">{w}</span>
          <button
            type="button"
            onClick={() => setHidden((h) => [...h, w])}
            aria-label="Fechar o aviso"
            title="Fechar o aviso"
            className="-my-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-orange-200/70 transition-colors hover:bg-orange-300/15 hover:text-orange-100"
          >
            <LuX size={13} aria-hidden />
          </button>
        </p>
      ))}

      <div className="flex flex-col gap-1 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3">
        <div className="flex justify-between text-sm text-primary-gold/75">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatBRL(bill.subtotalCents)}</span>
        </div>
        {bill.contaAdjustments.map(({ adjustment, cents }) => (
          <div
            key={adjustment.id}
            className="flex items-center justify-between gap-2 text-sm text-sky-200/90"
          >
            <span className="min-w-0 truncate">
              Desconto na conta ({adjustText(adjustment)}) · {adjustment.reason}
            </span>
            <span className="flex shrink-0 items-center gap-1 tabular-nums">
              −{formatBRL(cents)}
              {canAdjust && (
                <button
                  type="button"
                  onClick={() => onRemoveContaAdjustment(adjustment.id)}
                  aria-label="Tirar o desconto na conta"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
                >
                  <LuX size={14} />
                </button>
              )}
            </span>
          </div>
        ))}
        <div className="flex justify-between text-sm text-primary-gold/75">
          <span>
            Serviço {pct(bill.serviceBps)}
            {!serviceOn && (
              <span className="text-orange-200/80"> (retirado)</span>
            )}
          </span>
          <span className="tabular-nums">{formatBRL(bill.serviceCents)}</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-2 border-t border-primary-gold/10 pt-2">
          <span className="text-base font-semibold text-primary-gold">
            Total
          </span>
          {/* O que acabou de mudar o total (some sozinho); na mesma linha, para nada pular */}
          {change && (
            <span key={`d${change.id}`} role="status" title={change.reasons.join(" · ")} className="bill-delta flex min-w-0 flex-1 items-baseline justify-end gap-1.5 text-xs">
              <span className="sr-only">Total mudou: </span>
              <span className={`shrink-0 rounded px-1.5 py-0.5 font-semibold tabular-nums ${change.deltaCents < 0 ? "bg-emerald-400/15 text-emerald-200" : "bg-amber-300/15 text-amber-100"}`}>{delta}</span>
              {why && <span className="truncate text-primary-gold/75">{why}</span>}
            </span>
          )}
          <span key={`t${change?.id ?? 0}`} className={`${change ? "bill-total-flash " : ""}inline-block shrink-0 text-2xl font-bold text-primary-gold tabular-nums`}>
            {formatBRL(bill.totalCents)}
          </span>
        </div>
        {bill.savingsCents > 0 && (
          <span className="text-right text-xs text-emerald-300/85">
            Descontos e combos: −{formatBRL(bill.savingsCents)}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-0.5 rounded-2xl border border-primary-gold/10 px-2 py-1.5">
        <Switch
          on={serviceOn}
          label={`Taxa de serviço (${pct(bill.serviceBps)})`}
          hint="O cliente pode recusar"
          onToggle={onToggleService}
          kbd={serviceKey}
        />
        {hasCombos && (
          <Switch
            on={combosOn}
            label="Combos automáticos"
            hint="Junta sozinho quando sai mais barato"
            onToggle={onToggleCombos}
            kbd={combosKey}
          />
        )}
        {hasCombos && combosOn && skippedCombos.length > 0 && (
          <ul
            className="flex flex-col gap-1 pb-1 pl-[3.25rem]"
            aria-label="Combos desfeitos"
          >
            {skippedCombos.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 text-xs text-orange-200/85"
              >
                <span className="min-w-0 truncate">Desfeito: {s.name}</span>
                <button
                  type="button"
                  onClick={() => onRestoreCombo(s.id)}
                  aria-label={`Voltar o combo ${s.name}`}
                  className="shrink-0 cursor-pointer rounded-md border border-primary-gold/20 px-2 py-0.5 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold"
                >
                  voltar
                </button>
              </li>
            ))}
          </ul>
        )}
        {c.ruleOn && (
          <Switch
            on={consumoOn}
            label="Desconto por consumo (na entrada)"
            hint={consumoHint}
            onToggle={onToggleConsumo}
            kbd={consumoKey}
          />
        )}
        {onBuildCombo && (
          <button
            type="button"
            onClick={onBuildCombo}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 text-left text-sm text-primary-gold/80 hover:text-primary-gold"
          >
            <span
              className={`relative flex h-6 w-10 shrink-0 items-center justify-center rounded-full border ${
                readyCombos.length ? "border-emerald-400 bg-emerald-400/20 text-emerald-200" : "border-emerald-400/35 text-emerald-300/85"
              }`}
            >
              <LuPackagePlus size={13} />
              {readyCombos.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-secondary-black" aria-hidden />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span>Montar combo</span>
              {readyCombos.length ? (
                <span className="truncate text-[11px] font-semibold text-emerald-300">
                  Dá para montar: {readyCombos.slice(0, 2).join(", ")}
                  {readyCombos.length > 2 && ` e mais ${readyCombos.length - 2}`}
                </span>
              ) : (
                <span className="text-[11px] text-primary-gold/60">
                  Itens lançados separados que formam um combo
                </span>
              )}
            </span>
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 lg:inline">
              {buildKey}
            </kbd>
          </button>
        )}

        {canAdjust && (
          <button
            type="button"
            onClick={onContaDiscount}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 text-left text-sm text-primary-gold/80 hover:text-primary-gold"
          >
            <span className="flex h-6 w-10 shrink-0 items-center justify-center rounded-full border border-primary-gold/25 text-primary-gold/70">
              <LuPercent size={13} />
            </span>
            <span className="flex-1">Desconto na conta toda</span>
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 lg:inline">
              {discountKey}
            </kbd>
          </button>
        )}
        {canAdjust && onToggleTemplate && templates.length > 0 && (
          <div
            className="flex flex-col gap-1 border-t border-primary-gold/10 pt-2"
            role="group"
            aria-label="Modelos de desconto"
          >
            <span className="px-1 text-[11px] uppercase tracking-widest text-primary-gold/60">
              Modelos de desconto
            </span>
            {templates.map(({ t, applied }) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={applied > 0}
                onClick={() => onToggleTemplate(t)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border px-2 py-1.5 text-left text-sm ${applied ? "border-sky-300/40 bg-sky-300/[0.06] text-sky-100" : "border-transparent text-primary-gold/80 hover:text-primary-gold"}`}
              >
                <span className="flex h-6 w-12 shrink-0 items-center justify-center rounded-full border border-sky-300/35 text-[11px] font-semibold tabular-nums text-sky-200/90">
                  {pct(t.bps)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span>{t.name}</span>
                  <span className="text-[11px] text-primary-gold/60">
                    {templateScope(t)}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-primary-gold/70">
                  {applied
                    ? t.categories.length || t.codes.length
                      ? `${applied} ${applied === 1 ? "item" : "itens"} · tirar`
                      : "na conta · tirar"
                    : "aplicar"}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
