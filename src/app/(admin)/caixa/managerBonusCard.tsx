"use client";

import { useState } from "react";
import { LuMinus, LuPencil, LuPlus } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import CashRepository from "@/services/repositories/CashRepository";
import { bpsToPercentInput, formatPercent, parsePercent } from "@/caixa/amounts";
import { MANAGER_BONUS_BASES, managerBonus, type BonusGoalStatus, type BonusSource, type MonthSummary } from "@/caixa/calc";
import { MAX_MANAGERS } from "@/caixa/defaults";
import type { CashManagerBonus, ManagerBonusBase } from "@/caixa/types";
import { ConfirmDialog, Seg } from "../mapa/ui";
import { brl, StatCard } from "./cashShared";
import { CASH_TIPS } from "./cashTips";

const baseOf = (id: ManagerBonusBase) => MANAGER_BONUS_BASES.find((b) => b.id === id) ?? MANAGER_BONUS_BASES[0];
const managersLabel = (n: number) => `${n} ${n === 1 ? "gerente" : "gerentes"}`;

/** Situação da meta, em uma linha (só para regra que pede a meta). */
function goalLine(status: BonusGoalStatus, remaining: number, isCurrent: boolean): string | null {
  if (status === "batida") return "Meta batida: bônus garantido";
  if (status === "nao-batida") return isCurrent ? `Só se bater a meta · faltam ${brl(remaining)}` : "Meta não batida: sem bônus";
  if (status === "sem-meta") return isCurrent ? "Só com a meta batida: o mês ainda não tem meta" : "Mês sem meta: sem bônus";
  return null;
}

/** "1% da arrecadação ÷ 2 gerentes" */
export function bonusRuleLabel(rule: CashManagerBonus): string {
  const head = `${formatPercent(rule.bps)} ${baseOf(rule.base).of}${rule.requireGoal ? ", com a meta batida" : ""}`;
  return rule.managers > 1 ? `${head} ÷ ${managersLabel(rule.managers)}` : head;
}

/**
 * Bônus do gerente do mês: porcentagem de um número do mês (arrecadação,
 * líquido ou venda) dividida entre os gerentes. O lápis do próprio cartão muda
 * a regra geral, que vale em todos os meses, menos os travados (cada mês
 * travado guarda a regra de quando foi travado).
 */
export default function ManagerBonusCard({
  monthName,
  summary,
  rule,
  source,
  canEdit,
  isCurrent,
}: {
  monthName: string;
  summary: Pick<MonthSummary, "total" | "net" | "sales" | "goal">;
  rule: CashManagerBonus;
  source: BonusSource;
  canEdit: boolean;
  isCurrent: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const result = managerBonus(summary, rule);
  const waiting = result.status === "nao-batida" || result.status === "sem-meta";
  // No mês em andamento, mostra quanto será se a meta for batida; mês encerrado sem a meta: nada
  const shown = waiting && !isCurrent ? 0 : result.each;
  const goal = goalLine(result.status, Math.max(0, summary.goal - summary.sales), isCurrent);

  return (
    <>
      <StatCard
        label="Bônus do gerente"
        tone={waiting ? "warn" : "default"}
        value={
          <>
            {brl(shown)}
            {rule.managers > 1 && shown > 0 && <span className="ml-1 text-xs font-normal text-primary-gold/50">cada</span>}
          </>
        }
        hint={
          <>
            {rule.managers > 1 ? `${bonusRuleLabel(rule)} · total de ${brl(result.total)}` : bonusRuleLabel(rule)}
            {source === "travado" && <span className="block">Regra guardada ao travar o mês</span>}
            {goal && <span className={`block ${result.status === "batida" ? "text-[#7bd88f]/80" : "text-[#ffbd80]/90"}`}>{goal}</span>}
          </>
        }
        info={CASH_TIPS.bonusGerente}
      >
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={source === "travado"}
            title={source === "travado" ? "Mês travado: o bônus fica com a regra de quando foi travado. Destrave o mês para seguir a regra geral." : undefined}
            className="mt-1 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2 py-1 text-[11px] font-semibold text-primary-gold/70 transition-colors hover:border-primary-gold/55 hover:text-primary-gold disabled:pointer-events-none disabled:opacity-35"
          >
            <LuPencil size={11} /> Editar regra
          </button>
        )}
      </StatCard>
      {editing && (
        <BonusDialog
          monthName={monthName}
          summary={summary}
          rule={rule}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function BonusDialog({
  monthName,
  summary,
  rule,
  onClose,
}: {
  monthName: string;
  summary: Pick<MonthSummary, "total" | "net" | "sales" | "goal">;
  rule: CashManagerBonus;
  onClose: () => void;
}) {
  const { addAlert } = useAlert();
  const [pct, setPct] = useState(bpsToPercentInput(rule.bps));
  const [base, setBase] = useState<ManagerBonusBase>(rule.base);
  const [managers, setManagers] = useState(rule.managers);
  const [requireGoal, setRequireGoal] = useState(rule.requireGoal);
  const [saving, setSaving] = useState(false);
  const bps = parsePercent(pct);
  const draft: CashManagerBonus | null = bps === null ? null : { bps, base, managers, requireGoal };
  const preview = draft ? managerBonus(summary, draft) : null;

  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await CashRepository.saveManagerBonus(draft);
      addAlert(`Bônus do gerente: ${bonusRuleLabel(draft)}.`, { tone: "success" });
      onClose();
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível salvar o bônus do gerente.", { tone: "error" });
      setSaving(false);
    }
  };

  const stepBtn =
    "flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:pointer-events-none disabled:opacity-30";
  const fieldLabel = "text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/50";

  return (
    <ConfirmDialog open title="Bônus do gerente" onClose={onClose} actions={[{ label: saving ? "Salvando…" : "Salvar", tone: "primary", onClick: () => void save() }]}>
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className={fieldLabel}>Porcentagem</span>
          <span className="relative flex w-32 items-center">
            <input
              autoFocus
              value={pct}
              onChange={(e) => setPct(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => e.key === "Enter" && void save()}
              inputMode="decimal"
              placeholder="1"
              aria-invalid={bps === null}
              className={`w-full rounded-lg border bg-primary-black/70 py-1.5 pl-2.5 pr-7 text-sm tabular-nums text-primary-gold outline-none ${bps === null ? "border-invalid-color/70" : "border-primary-gold/30 focus:border-primary-gold/70"}`}
            />
            <span className="pointer-events-none absolute right-2.5 text-[11px] text-primary-gold/40">%</span>
          </span>
          {bps === null && <span className="text-[11px] text-invalid-color">Use um número de 0 a 100, com até duas casas (ex.: 1 ou 1,5).</span>}
        </label>

        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Calculado sobre</span>
          <div>
            <Seg value={base} onChange={setBase} label="Calculado sobre" options={MANAGER_BONUS_BASES.map((b) => ({ id: b.id, label: b.label }))} />
          </div>
          <span className="text-[11px] text-primary-gold/50">
            {baseOf(base).hint} Em {monthName}: {brl(managerBonus(summary, { bps: 0, base, managers: 1, requireGoal: false }).base)}.
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Dividido entre</span>
          <div className="flex items-center gap-2">
            <button type="button" className={stepBtn} onClick={() => setManagers((n) => Math.max(1, n - 1))} disabled={managers <= 1} aria-label="Um gerente a menos">
              <LuMinus size={14} />
            </button>
            <span className="min-w-[6.5rem] text-center text-sm font-semibold text-primary-gold" aria-live="polite">
              {managersLabel(managers)}
            </span>
            <button
              type="button"
              className={stepBtn}
              onClick={() => setManagers((n) => Math.min(MAX_MANAGERS, n + 1))}
              disabled={managers >= MAX_MANAGERS}
              aria-label="Um gerente a mais"
            >
              <LuPlus size={14} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Quando é pago</span>
          <div>
            <Seg
              value={requireGoal ? "meta" : "sempre"}
              onChange={(v) => setRequireGoal(v === "meta")}
              label="Quando é pago"
              options={[
                { id: "sempre", label: "Sempre" },
                { id: "meta", label: "Só batendo a meta" },
              ]}
            />
          </div>
          <span className="text-[11px] text-primary-gold/50">
            {!requireGoal
              ? "Pago batendo ou não a meta de venda."
              : summary.goal > 0
                ? `Pago só se a venda do mês chegar à meta. Meta de ${monthName}: ${brl(summary.goal)}, ${summary.sales >= summary.goal ? "já batida" : `faltam ${brl(summary.goal - summary.sales)}`}.`
                : `Pago só se a venda do mês chegar à meta. ${monthName[0].toUpperCase()}${monthName.slice(1)} ainda não tem meta.`}
          </span>
        </div>

        {preview && draft && (
          <div className="flex flex-col gap-0.5 rounded-xl border border-primary-gold/15 bg-primary-gold/[0.05] px-3 py-2.5">
            <span className={fieldLabel}>Em {monthName}</span>
            <span className="text-sm tabular-nums text-primary-gold">
              {formatPercent(draft.bps)} de {brl(preview.base)} = <strong>{brl(preview.total)}</strong>
              {draft.managers > 1 && (
                <>
                  {" "}
                  ÷ {draft.managers} = <strong>{brl(preview.each)}</strong> cada
                </>
              )}
            </span>
            {(preview.status === "nao-batida" || preview.status === "sem-meta") && (
              <span className="text-[11px] text-[#ffbd80]/90">Só é pago se a meta for batida.</span>
            )}
          </div>
        )}

        <p className="text-[11px] leading-snug text-primary-gold/45">
          Regra geral: vale para todos os meses, menos os travados. Cada mês travado guarda a regra de quando foi travado.
        </p>
      </div>
    </ConfirmDialog>
  );
}
