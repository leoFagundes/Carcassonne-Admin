"use client";

/**
 * A conta na tela: cada linha com o preço cheio riscado quando teve desconto,
 * combos automáticos (com o que foi pedido) e entradas, juntas por comanda; depois
 * subtotal, desconto na conta e serviço (liga/desliga). O total fica no rodapé da
 * tela; descontos e combos, em menus. Tocar numa linha abre o
 * ajuste (quem tem "Dar desconto e cortesia"). Combo dá para desfazer um a um;
 * o desconto por consumo mostra a regra, quanto falta e pode ser tirado.
 */
import { useEffect, useRef, useState } from "react";
import {
  LuChevronDown,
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
import { Key, MenuAction, MenuCheck, QuietMenu } from "./quiet";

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

function Row({
  row,
  number,
  canAdjust,
  onAdjust,
  onUndoCombo,
  onRemoveAdded,
  onUndoShare,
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
  onUndoShare?: (row: BillRow) => void;
}) {
  const added = addedLineId(row.lineId) !== null;
  const canceled = row.adjustment?.mode === "cancelar";
  // Entrada que um combo lançado já cobre não tem o que ajustar (o ajuste é no combo)
  const clickable = canAdjust && row.type !== "combo" && row.auto !== "combo" && row.share?.dir !== "in";
  // Alguém de outra conta já pagou a parte: não dá mais para desfazer
  const canUndoShare = row.share?.dir === "out" && !row.share.to.some((t) => t.fixed) && !!onUndoShare;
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
          {row.type === "entrada" ? row.label.replace(/ \(\d+\)$/, "") : row.label}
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
        {row.share && <span className="text-xs text-sky-200/85">{row.share.note}</span>}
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
  const cls = `${flash ? "bill-row-flash " : ""}flex w-full items-start gap-3 px-3 py-2 text-left sm:px-4`;
  return (
    <li className="flex items-stretch">
      {clickable ? (
        <button
          type="button"
          onClick={() => onAdjust(row)}
          className={`${cls} cursor-pointer transition-colors hover:bg-primary-gold/[0.06]`}
          aria-label={`${row.qty}x ${row.label}: ajustar`}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {canUndoShare && (
        <button
          type="button"
          onClick={() => onUndoShare?.(row)}
          aria-label={`Desfazer a divisão de ${row.label} com a outra conta`}
          title="Desfazer a divisão com a outra conta"
          className="flex w-10 shrink-0 cursor-pointer items-center justify-center text-sky-200/70 hover:bg-sky-200/10 hover:text-sky-100"
        >
          <LuUndo2 size={15} />
        </button>
      )}
      {added && onRemoveAdded && (
        <button
          type="button"
          onClick={() => onRemoveAdded(row)}
          aria-label={`Tirar da conta: ${row.label}`}
          title="Tirar da conta"
          className="flex w-10 shrink-0 cursor-pointer items-center justify-center text-primary-gold/50 hover:bg-invalid-color/10 hover:text-invalid-color"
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
  /** Desfaz a divisão da linha com outra conta do grupo. */
  onUndoShare?: (row: BillRow) => void;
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
  onUndoShare,
  templates = [],
  onToggleTemplate,
}: Props) {
  const addKey = useShortcutLabel("fechar.adicionar");
  const serviceKey = useShortcutLabel("fechar.servico");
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
  // Mais de uma comanda: as linhas de cada uma juntas, com o número uma vez só
  const ownerOf = (r: BillRow) => r.comandaId ?? (r.parts.length && r.parts.every((p) => p.comandaId === r.parts[0].comandaId) ? r.parts[0].comandaId : null);
  const groups: { id: string | null; rows: BillRow[] }[] = [];
  for (const r of bill.rows) {
    const id = ownerOf(r);
    const g = groups.find((x) => x.id === id);
    if (g) g.rows.push(r);
    else groups.push({ id, rows: [r] });
  }
  groups.sort((a, b) => (a.id === null ? 1 : 0) - (b.id === null ? 1 : 0) || (numberOf(a.id) ?? 0) - (numberOf(b.id) ?? 0));
  const quiet = "flex h-10 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-primary-gold/15 px-2 text-[13px] sm:gap-1.5 sm:px-3 sm:text-sm text-primary-gold/80 transition-colors hover:border-primary-gold/45 hover:text-primary-gold";
  const appliedTemplates = templates.filter((x) => x.applied > 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-2xl border border-primary-gold/12 bg-secondary-black/40">
        {bill.rows.length ? (
          groups.map((g) => {
            const n = numberOf(g.id);
            return (
              <section key={g.id ?? "conta"} aria-label={n !== null ? `Comanda ${n}` : "Itens"} className="border-b border-primary-gold/10">
                {(n !== null || (g.id === null && groups.length > 1)) && (
                  <div role="heading" aria-level={3} className="px-3 pb-0.5 pt-3 font-mono text-xs font-bold text-primary-gold/65 sm:px-4">{n ?? "Da conta toda"}</div>
                )}
                <ul className="divide-y divide-primary-gold/[0.07] py-1">
                  {g.rows.map((r) => (
                    <Row key={r.key} row={r} number={null} canAdjust={canAdjust} onAdjust={onAdjust} onUndoCombo={onUndoCombo} onRemoveAdded={onRemoveAdded} onUndoShare={onUndoShare} flash={!!change?.rowKeys.includes(r.key)} />
                  ))}
                </ul>
              </section>
            );
          })
        ) : (
          <p className="px-4 py-6 text-center text-sm text-primary-gold/65">Nada lançado nesta conta.</p>
        )}
        <div className="flex flex-col gap-1.5 px-3 py-3 text-sm text-primary-gold/80 sm:px-4">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatBRL(bill.subtotalCents)}</span>
          </div>
          {bill.contaAdjustments.map(({ adjustment, cents }) => (
            <div key={adjustment.id} className="flex items-center justify-between gap-2 text-sky-200/90">
              <span className="min-w-0 truncate">
                Desconto na conta ({adjustText(adjustment)}) · {adjustment.reason}
              </span>
              <span className="flex shrink-0 items-center gap-1 tabular-nums">
                {canAdjust && (
                  <button type="button" onClick={() => onRemoveContaAdjustment(adjustment.id)} aria-label="Tirar o desconto na conta" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color">
                    <LuX size={14} />
                  </button>
                )}
                −{formatBRL(cents)}
              </span>
            </div>
          ))}
          <button type="button" role="switch" aria-checked={serviceOn} onClick={onToggleService} title="O cliente pode recusar" className="relative -mx-1 flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-1 text-left hover:text-primary-gold">
            Serviço {pct(bill.serviceBps)}
            <span aria-hidden className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${serviceOn ? "bg-primary-gold/80" : "bg-primary-gold/20"}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-primary-black transition-all ${serviceOn ? "left-[18px]" : "left-0.5"}`} />
            </span>
            <span className="ml-auto tabular-nums">{serviceOn ? formatBRL(bill.serviceCents) : "retirado"}</span>
            <Key>{serviceKey}</Key>
          </button>
          {bill.savingsCents > 0 && (
            <div className="flex justify-between text-emerald-300/85">
              <span>Economia (descontos e combos)</span>
              <span className="tabular-nums">{formatBRL(bill.savingsCents)}</span>
            </div>
          )}
          {change && (
            <p key={change.id} role="status" title={change.reasons.join(" · ")} className="bill-delta flex min-w-0 items-baseline justify-end gap-1.5 text-xs">
              <span className="sr-only">Total mudou: </span>
              {why && <span className="truncate text-primary-gold/75">{why}</span>}
              <span className={`shrink-0 rounded px-1.5 py-0.5 font-semibold tabular-nums ${change.deltaCents < 0 ? "bg-emerald-400/15 text-emerald-200" : "bg-amber-300/15 text-amber-100"}`}>{delta}</span>
            </p>
          )}
        </div>
      </div>

      {bill.warnings.filter((w) => !hidden.includes(w)).map((w) => (
        <p key={w} role="status" className="flex items-start gap-2 rounded-lg border border-orange-300/30 py-2 pl-3 pr-1.5 text-xs text-orange-200">
          <span className="min-w-0 flex-1 self-center">{w}</span>
          <button type="button" onClick={() => setHidden((h) => [...h, w])} aria-label="Fechar o aviso" title="Fechar o aviso" className="-my-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-orange-200/70 transition-colors hover:bg-orange-300/15 hover:text-orange-100">
            <LuX size={13} aria-hidden />
          </button>
        </p>
      ))}

      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {onAddToBill && (
          <button type="button" onClick={onAddToBill} title="Item esquecido ou avulso" className={`relative ${quiet}`}>
            <LuPlus size={14} aria-hidden /> Pôr na conta
            <Key>{addKey}</Key>
          </button>
        )}
        {(canAdjust || c.ruleOn) && (
          <QuietMenu
            label="Descontos"
            className={quiet}
            shortcut={canAdjust ? discountKey : consumoKey}
            button={
              <>
                <LuPercent size={14} aria-hidden /> Desconto {appliedTemplates.length > 0 && <span className="text-sky-200">· {appliedTemplates.map((x) => x.t.name).join(", ")}</span>}
                <LuChevronDown size={13} aria-hidden className="opacity-60" />
              </>
            }
          >
            {(close) => (
              <>
                {canAdjust && <MenuAction icon={<LuPercent size={15} />} label="Na conta toda" onClick={() => (close(), onContaDiscount())} />}
                {canAdjust && onToggleTemplate &&
                  templates.map(({ t, applied }) => (
                    <MenuAction key={t.id} icon={<span className="text-[11px] font-bold tabular-nums">{pct(t.bps)}</span>} label={t.name} hint={templateScope(t)} right={applied ? "tirar" : undefined} active={applied > 0} onClick={() => (close(), onToggleTemplate(t))} />
                  ))}
                {c.ruleOn && <MenuCheck on={consumoOn} label="Por consumo, na entrada" hint={consumoHint} onToggle={onToggleConsumo} />}
                {canAdjust && <p className="px-2.5 py-1.5 text-[11px] text-primary-gold/60">Desconto num item só: toque no item.</p>}
              </>
            )}
          </QuietMenu>
        )}
        {(hasCombos || onBuildCombo) && (
          <QuietMenu
            label="Combos"
            className={quiet}
            shortcut={buildKey}
            button={
              <>
                <LuPackage size={14} aria-hidden /> Combos
                {readyCombos.length > 0 && <span className="h-2 w-2 rounded-full bg-emerald-400" aria-label="tem combo para montar" />}
                <LuChevronDown size={13} aria-hidden className="opacity-60" />
              </>
            }
          >
            {(close) => (
              <>
                {onBuildCombo && (
                  <MenuAction icon={<LuPackagePlus size={15} />} label="Montar combo" hint={readyCombos.length ? `Dá para montar: ${readyCombos.slice(0, 2).join(", ")}${readyCombos.length > 2 ? ` e mais ${readyCombos.length - 2}` : ""}` : "Itens lançados separados que formam um combo"} onClick={() => (close(), onBuildCombo())} />
                )}
                {hasCombos && <MenuCheck on={combosOn} label="Combos automáticos" hint="Junta sozinho quando sai mais barato" onToggle={onToggleCombos} />}
                {combosOn && skippedCombos.map((x) => <MenuAction key={x.id} icon={<LuUndo2 size={14} />} label={x.name} hint="Desfeito nesta conta" right="voltar" onClick={() => (close(), onRestoreCombo(x.id))} />)}
              </>
            )}
          </QuietMenu>
        )}
      </div>
    </div>
  );
}
