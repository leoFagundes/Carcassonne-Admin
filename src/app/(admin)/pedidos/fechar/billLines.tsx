"use client";

/**
 * A conta na tela: cada linha com o preço cheio riscado quando teve desconto,
 * combos automáticos (com o que foi pedido) e entradas; depois subtotal,
 * desconto na conta, serviço (liga/desliga) e total. Tocar numa linha abre o
 * ajuste (quem tem "Dar desconto e cortesia").
 */
import { LuPackage, LuPercent, LuTicket, LuX } from "react-icons/lu";
import type { Adjustment, BillResult, BillRow } from "@/pedidos/bill";
import { formatBRL } from "@/rental/money";
import { useShortcutLabel } from "../shortcuts";

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;

export function adjustText(a: Adjustment): string {
  if (a.mode === "cortesia") return "cortesia";
  if (a.mode === "cancelar") return "cancelado";
  if (a.mode === "percentual") return `−${pct(a.amount)}`;
  return `−${formatBRL(a.amount)}`;
}

function Switch({ on, label, hint, onToggle, kbd }: { on: boolean; label: string; hint?: string; onToggle: () => void; kbd?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 text-left text-sm text-primary-gold/80 hover:text-primary-gold"
    >
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-primary-gold" : "bg-primary-gold/20"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-primary-black transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span>{label}</span>
        {hint && <span className="text-[11px] text-primary-gold/45">{hint}</span>}
      </span>
      {kbd && <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{kbd}</kbd>}
    </button>
  );
}

function Row({ row, number, canAdjust, onAdjust }: { row: BillRow; number: number | null; canAdjust: boolean; onAdjust: (row: BillRow) => void }) {
  const canceled = row.adjustment?.mode === "cancelar";
  const clickable = canAdjust && row.type !== "combo";
  const body = (
    <>
      <span className={`mt-px w-8 shrink-0 text-right text-sm font-bold tabular-nums ${canceled ? "text-primary-gold/35" : "text-primary-gold"}`}>{row.qty}x</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
        <span className={`flex flex-wrap items-center gap-x-1.5 text-sm font-medium ${canceled ? "text-primary-gold/40 line-through" : "text-primary-gold/95"}`}>
          {row.type === "combo" && <LuPackage size={14} className="text-emerald-300/80" aria-hidden />}
          {row.type === "entrada" && <LuTicket size={14} className="text-primary-gold/50" aria-hidden />}
          {row.label}
          {number !== null && <span className="rounded bg-primary-gold/10 px-1 font-mono text-[10px] font-normal text-primary-gold/55">{number}</span>}
        </span>
        {row.detail && <span className="text-xs text-primary-gold/50">{row.detail}</span>}
        {row.type === "combo" && <span className="text-xs text-emerald-300/85">Combo automático · economia de {formatBRL(row.discountCents)}</span>}
        {row.auto === "consumo" && <span className="text-xs text-emerald-300/85">Desconto por consumo · −{formatBRL(row.discountCents)}</span>}
        {row.adjustment && (
          <span className={`text-xs ${canceled ? "text-invalid-color/80" : "text-sky-200/85"}`}>
            {adjustText(row.adjustment)} · {row.adjustment.reason}
            {row.adjustment.byName ? ` · ${row.adjustment.byName}` : ""}
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end leading-tight tabular-nums">
        {row.discountCents > 0 && <span className="text-[11px] text-primary-gold/40 line-through">{formatBRL(row.grossCents)}</span>}
        <span className={`text-sm font-semibold ${canceled ? "text-primary-gold/40" : "text-primary-gold"}`}>{formatBRL(row.netCents)}</span>
      </span>
    </>
  );
  const cls = `flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left ${
    row.type === "combo" ? "border-emerald-400/20 bg-emerald-400/[0.04]" : row.adjustment ? "border-sky-300/25 bg-sky-300/[0.04]" : "border-primary-gold/12 bg-secondary-black/50"
  }`;
  return (
    <li>
      {clickable ? (
        <button type="button" onClick={() => onAdjust(row)} className={`${cls} cursor-pointer transition-colors hover:border-primary-gold/40`} aria-label={`${row.qty}x ${row.label}: ajustar`}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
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
  onContaDiscount: () => void;
  onRemoveContaAdjustment: (id: string) => void;
};

export default function BillLines({ bill, numberOf, canAdjust, onAdjust, serviceOn, onToggleService, combosOn, hasCombos, onToggleCombos, onContaDiscount, onRemoveContaAdjustment }: Props) {
  const serviceKey = useShortcutLabel("fechar.servico");
  const combosKey = useShortcutLabel("fechar.combos");
  const discountKey = useShortcutLabel("fechar.desconto");
  return (
    <div className="flex flex-col gap-3">
      {bill.rows.length ? (
        <ul className="flex flex-col gap-1.5" aria-label="Linhas da conta">
          {bill.rows.map((r) => (
            <Row key={r.key} row={r} number={r.type === "combo" ? null : numberOf(r.comandaId)} canAdjust={canAdjust} onAdjust={onAdjust} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/50">Nada lançado nesta conta.</p>
      )}

      {bill.warnings.map((w) => (
        <p key={w} className="rounded-lg border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
          {w}
        </p>
      ))}

      <div className="flex flex-col gap-1 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3">
        <div className="flex justify-between text-sm text-primary-gold/75">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatBRL(bill.subtotalCents)}</span>
        </div>
        {bill.contaAdjustments.map(({ adjustment, cents }) => (
          <div key={adjustment.id} className="flex items-center justify-between gap-2 text-sm text-sky-200/90">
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
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/45 hover:bg-invalid-color/10 hover:text-invalid-color"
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
            {!serviceOn && <span className="text-orange-200/80"> (retirado)</span>}
          </span>
          <span className="tabular-nums">{formatBRL(bill.serviceCents)}</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between border-t border-primary-gold/10 pt-2">
          <span className="text-base font-semibold text-primary-gold">Total</span>
          <span className="text-2xl font-bold text-primary-gold tabular-nums">{formatBRL(bill.totalCents)}</span>
        </div>
        {bill.savingsCents > 0 && <span className="text-right text-xs text-emerald-300/85">Descontos e combos: −{formatBRL(bill.savingsCents)}</span>}
      </div>

      <div className="flex flex-col gap-0.5 rounded-2xl border border-primary-gold/10 px-2 py-1.5">
        <Switch on={serviceOn} label={`Taxa de serviço (${pct(bill.serviceBps)})`} hint="O cliente pode recusar" onToggle={onToggleService} kbd={serviceKey} />
        {hasCombos && <Switch on={combosOn} label="Combos automáticos" hint="Junta sozinho quando sai mais barato" onToggle={onToggleCombos} kbd={combosKey} />}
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
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{discountKey}</kbd>
          </button>
        )}
      </div>
    </div>
  );
}
