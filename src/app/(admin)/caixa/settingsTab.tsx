"use client";

import { useState } from "react";
import {
  LuArrowDown,
  LuArrowUp,
  LuCalendarDays,
  LuCreditCard,
  LuPercent,
  LuPlus,
  LuSave,
  LuUsers,
  LuX,
} from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePubInfo } from "@/contexts/siteConfigProvider";
import CashRepository from "@/services/repositories/CashRepository";
import {
  amountToInput,
  bpsToPercentInput,
  parseAmountExpr,
  parsePercent,
} from "@/caixa/amounts";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/caixa/dates";
import { MAX_NAME, newCashId } from "@/caixa/defaults";
import { CASH_KINDS, type CashKind, type CashSettings } from "@/caixa/types";
import { SettingsSection } from "../aluguel-admin/settingsBlocks";
import { Btn } from "../mapa/ui";
import { InfoTip, Notice, useCashSettings } from "./cashShared";

// Configuração do caixa num rascunho: nada muda no banco até "Salvar".

type MethodDraft = {
  id: string;
  name: string;
  code: string;
  kind: CashKind;
  fee: string;
  active: boolean;
};
type StaffDraft = {
  id: string;
  name: string;
  active: boolean;
  weekdays: number[];
  shares: string;
};
type PartDraft = { id: string; name: string; pct: string };
type Draft = {
  methods: MethodDraft[];
  staff: StaffDraft[];
  participations: PartDraft[];
  defaultGoal: string;
  weekStartsOn: number;
  dayTurnHour: number;
};

const sharesText = (n: number) => String(n).replace(".", ",");

function toDraft(s: CashSettings): Draft {
  return {
    methods: s.methods.map((m) => ({
      id: m.id,
      name: m.name,
      code: m.code === undefined ? "" : String(m.code),
      kind: m.kind,
      fee: bpsToPercentInput(m.feeBps),
      active: m.active,
    })),
    staff: s.staff.map((p) => ({
      id: p.id,
      name: p.name,
      active: p.active,
      weekdays: p.weekdays,
      shares: sharesText(p.shares),
    })),
    participations: s.participations.map((p) => ({
      id: p.id,
      name: p.name,
      pct: bpsToPercentInput(p.bps),
    })),
    defaultGoal: amountToInput(s.defaultGoal),
    weekStartsOn: s.weekStartsOn,
    dayTurnHour: s.dayTurnHour,
  };
}

const parseShares = (t: string): number | null => {
  const clean = t.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 && n <= 10 ? n : null;
};

/** Rascunho → configuração, ou a lista do que corrigir. */
function fromDraft(d: Draft): {
  settings: CashSettings | null;
  errors: string[];
} {
  const errors: string[] = [];
  const codes = new Map<number, string>();
  const methods = d.methods.map((m, order) => {
    const name = m.name.trim();
    if (!name) errors.push("Toda forma de pagamento precisa de nome.");
    let code: number | undefined;
    if (m.code.trim()) {
      code = /^\d{1,4}$/.test(m.code.trim()) ? Number(m.code.trim()) : NaN;
      if (!Number.isInteger(code) || code! < 1)
        errors.push(
          `Código inválido em "${name || "sem nome"}": use um número de 1 a 9999.`,
        );
      else if (codes.has(code!))
        errors.push(
          `Código ${code} repetido em "${codes.get(code!)}" e "${name}".`,
        );
      else codes.set(code!, name);
    }
    const feeBps = parsePercent(m.fee);
    if (feeBps === null)
      errors.push(`Taxa inválida em "${name || "sem nome"}": use de 0 a 100%.`);
    return {
      id: m.id,
      name,
      ...(code !== undefined && Number.isInteger(code) ? { code } : {}),
      kind: m.kind,
      feeBps: feeBps ?? 0,
      active: m.active,
      order,
    };
  });
  if (!methods.some((m) => m.active))
    errors.push("Pelo menos uma forma de pagamento precisa estar ativa.");
  const staff = d.staff.map((p) => {
    const name = p.name.trim();
    if (!name) errors.push("Toda pessoa da equipe precisa de nome.");
    const shares = parseShares(p.shares);
    if (shares === null)
      errors.push(
        `Partes inválidas em "${name || "sem nome"}": use um número como 1 ou 1,5.`,
      );
    return {
      id: p.id,
      name,
      active: p.active,
      weekdays: [...p.weekdays].sort(),
      shares: shares ?? 1,
    };
  });
  const participations = d.participations.map((p) => {
    const name = p.name.trim();
    if (!name) errors.push("Toda porcentagem precisa de nome.");
    const bps = parsePercent(p.pct);
    if (bps === null)
      errors.push(`Porcentagem inválida em "${name || "sem nome"}".`);
    return { id: p.id, name, bps: bps ?? 0 };
  });
  const defaultGoal = parseAmountExpr(d.defaultGoal);
  if (defaultGoal === null) errors.push("Meta padrão inválida.");
  const unique = [...new Set(errors)];
  return {
    errors: unique,
    settings: unique.length
      ? null
      : {
          methods,
          staff,
          participations,
          defaultGoal: defaultGoal ?? 0,
          weekStartsOn: d.weekStartsOn,
          dayTurnHour: d.dayTurnHour,
        },
  };
}

export default function SettingsTab() {
  const settings = useCashSettings();
  if (settings.loading)
    return (
      <p className="py-10 text-center text-sm text-primary-gold/50">
        Carregando…
      </p>
    );
  if (settings.error)
    return (
      <Notice tone="error">
        Não foi possível carregar a configuração do caixa.
      </Notice>
    );
  // Recomeça o rascunho quando a configuração salva muda
  return (
    <SettingsForm key={JSON.stringify(settings.data)} saved={settings.data} />
  );
}

const inputCls =
  "w-full min-w-0 rounded-lg border border-primary-gold/20 bg-primary-black/70 px-2 py-1.5 text-sm text-primary-gold outline-none transition-colors placeholder:text-primary-gold/25 focus:border-primary-gold/60";

function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={on ? "Ativa" : "Desativada"}
      onClick={() => onChange(!on)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${on ? "bg-primary-gold" : "bg-primary-gold/20"}`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-primary-black transition-all ${on ? "left-[18px]" : "left-0.5"}`}
      />
    </button>
  );
}

function SettingsForm({ saved }: { saved: CashSettings }) {
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const savedIds = new Set([
    ...saved.methods.map((m) => m.id),
    ...saved.staff.map((p) => p.id),
  ]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));
  const { settings, errors } = fromDraft(draft);

  const setMethod = (i: number, patch: Partial<MethodDraft>) =>
    setDraft((d) => ({
      ...d,
      methods: d.methods.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    }));
  const moveMethod = (i: number, delta: number) =>
    setDraft((d) => {
      const list = [...d.methods];
      const j = i + delta;
      if (j < 0 || j >= list.length) return d;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...d, methods: list };
    });
  const setStaff = (i: number, patch: Partial<StaffDraft>) =>
    setDraft((d) => ({
      ...d,
      staff: d.staff.map((p, j) => (j === i ? { ...p, ...patch } : p)),
    }));
  const setPart = (i: number, patch: Partial<PartDraft>) =>
    setDraft((d) => ({
      ...d,
      participations: d.participations.map((p, j) =>
        j === i ? { ...p, ...patch } : p,
      ),
    }));

  const save = async () => {
    setShowErrors(true);
    if (!settings) return;
    setBusy(true);
    try {
      await CashRepository.saveSettings(settings);
      addAlert("Configuração do caixa salva.", { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert(
        "Não foi possível salvar a configuração.",
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  };

  const nextCode =
    Math.max(
      0,
      ...draft.methods.map((m) => Number(m.code) || 0).filter((c) => c < 100),
    ) + 1;
  const weekOrder = [0, 1, 2, 3, 4, 5, 6];
  // Dias da semana em que o pub não abre (horário de funcionamento em Configurações → Geral).
  // Sem nenhum horário preenchido, não marca nada: horário vazio = não informado.
  const { hours } = usePubInfo();
  const closedWeekdays = new Set(hours.some(Boolean) ? weekOrder.filter((wd) => !hours[wd]) : []);

  return (
    <div className="flex flex-col gap-5">
      <SettingsSection
        icon={<LuCreditCard size={18} />}
        title="Formas de pagamento"
        summary="Campos do fechamento do dia, com código, tipo e taxa da maquininha."
        info={
          <>
            A taxa de cada forma é usada no cálculo do &quot;Líquido depois das
            taxas&quot;. Alterar uma taxa afeta somente os próximos fechamentos;
            os dias já fechados mantêm a taxa da época. A ordem da lista é a
            ordem dos campos no fechamento e dos botões de pagamento em
            Pedidos → Fechar conta. Formas desativadas saem do
            fechamento e continuam nos meses anteriores.
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="hidden grid-cols-[3.5rem_4.5rem_minmax(0,1fr)_8rem_5.5rem_2.5rem_1.75rem] gap-2 px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-primary-gold/45 md:grid">
            <span>Ordem</span>
            <span>Código</span>
            <span>Nome</span>
            <span>Tipo</span>
            <span>Taxa %</span>
            <span>Ativa</span>
            <span />
          </div>
          {draft.methods.map((m, i) => (
            <div
              key={m.id}
              className={`grid grid-cols-[3.5rem_minmax(0,1fr)_4.5rem_2.5rem] items-center gap-2 rounded-xl border border-primary-gold/10 p-2 md:grid-cols-[3.5rem_4.5rem_minmax(0,1fr)_8rem_5.5rem_2.5rem_1.75rem] md:border-0 md:p-0 ${m.active ? "" : "opacity-55"}`}
            >
              <span className="flex gap-0.5">
                <button
                  type="button"
                  onClick={() => moveMethod(i, -1)}
                  disabled={i === 0}
                  aria-label="Subir"
                  className="rounded p-1 text-primary-gold/50 hover:text-primary-gold disabled:opacity-20 cursor-pointer"
                >
                  <LuArrowUp size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => moveMethod(i, 1)}
                  disabled={i === draft.methods.length - 1}
                  aria-label="Descer"
                  className="rounded p-1 text-primary-gold/50 hover:text-primary-gold disabled:opacity-20 cursor-pointer"
                >
                  <LuArrowDown size={13} />
                </button>
              </span>
              <input
                value={m.code}
                onChange={(e) => setMethod(i, { code: e.target.value })}
                inputMode="numeric"
                placeholder="—"
                aria-label="Código"
                className={`${inputCls} max-md:order-2 text-center tabular-nums`}
              />
              <input
                value={m.name}
                maxLength={MAX_NAME}
                onChange={(e) => setMethod(i, { name: e.target.value })}
                placeholder="Nome"
                aria-label="Nome da forma"
                className={`${inputCls} max-md:order-1`}
              />
              <select
                value={m.kind}
                onChange={(e) =>
                  setMethod(i, { kind: e.target.value as CashKind })
                }
                aria-label="Tipo"
                className={`${inputCls} max-md:order-4 max-md:col-start-2`}
              >
                {CASH_KINDS.map((k) => (
                  <option key={k.id} value={k.id} className="bg-primary-black">
                    {k.label}
                  </option>
                ))}
              </select>
              <span className="relative flex items-center max-md:order-5">
                <input
                  value={m.fee}
                  onChange={(e) => setMethod(i, { fee: e.target.value })}
                  inputMode="decimal"
                  aria-label="Taxa em %"
                  className={`${inputCls} pr-6 text-right tabular-nums`}
                />
                <span className="pointer-events-none absolute right-2 text-[11px] text-primary-gold/40">
                  %
                </span>
              </span>
              <span className="flex max-md:order-3">
                <Switch
                  on={m.active}
                  onChange={(active) => setMethod(i, { active })}
                  label={`${m.name || "Forma"} ativa`}
                />
              </span>
              {savedIds.has(m.id) ? (
                <span className="max-md:hidden" />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      methods: d.methods.filter((_, j) => j !== i),
                    }))
                  }
                  aria-label="Remover"
                  className="max-md:order-6 justify-self-center p-1 text-primary-gold/40 hover:text-invalid-color cursor-pointer"
                >
                  <LuX size={14} />
                </button>
              )}
            </div>
          ))}
          <Btn
            className="self-start"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                methods: [
                  ...d.methods,
                  {
                    id: newCashId("forma"),
                    name: "",
                    code: String(nextCode),
                    kind: "outro",
                    fee: "0",
                    active: true,
                  },
                ],
              }))
            }
          >
            <LuPlus size={13} /> Nova forma
          </Btn>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<LuUsers size={18} />}
        title="Equipe do repique"
        summary="Pessoas que dividem o repique e os dias da semana de cada uma."
        info={
          <>
            O repique de cada dia é dividido entre a equipe daquele dia,
            proporcionalmente às partes (1 = parte normal; 1,5 = uma vez e
            meia). Os dias marcados aqui definem a equipe sugerida no
            fechamento, que pode ser ajustada em cada dia. Pessoas desativadas
            saem do fechamento e continuam nos meses anteriores. Freelancers
            não entram aqui: são pagos à parte.
          </>
        }
      >
        <div className="flex flex-col gap-2.5">
          {draft.staff.length === 0 && (
            <p className="text-xs text-primary-gold/45">
              Ninguém cadastrado ainda.
            </p>
          )}
          {draft.staff.map((p, i) => (
            <div
              key={p.id}
              className={`flex flex-col gap-2 rounded-xl border border-primary-gold/10 p-2.5 ${p.active ? "" : "opacity-55"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={p.name}
                  maxLength={MAX_NAME}
                  onChange={(e) => setStaff(i, { name: e.target.value })}
                  placeholder="Nome"
                  aria-label="Nome"
                  className={`${inputCls} max-w-[220px] flex-1`}
                />
                <label className="flex items-center gap-1.5 text-[11px] text-primary-gold/55">
                  Partes
                  <InfoTip text="Quanto do repique a pessoa recebe. 1 = parte normal; 1,5 = uma vez e meia o que os outros recebem; 0,5 = metade." />
                  <input
                    value={p.shares}
                    onChange={(e) => setStaff(i, { shares: e.target.value })}
                    inputMode="decimal"
                    aria-label="Partes no repique"
                    className={`${inputCls} w-16 text-center tabular-nums`}
                  />
                </label>
                <span className="ml-auto flex items-center gap-2 text-[11px] text-primary-gold/55">
                  {p.active ? "Ativo" : "Desativado"}
                  <Switch
                    on={p.active}
                    onChange={(active) => setStaff(i, { active })}
                    label={`${p.name || "Pessoa"} ativa`}
                  />
                  {!savedIds.has(p.id) && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          staff: d.staff.filter((_, j) => j !== i),
                        }))
                      }
                      aria-label="Remover"
                      className="p-1 text-primary-gold/40 hover:text-invalid-color cursor-pointer"
                    >
                      <LuX size={14} />
                    </button>
                  )}
                </span>
              </div>
              <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label={`Dias de ${p.name || "trabalho"}`}
              >
                {weekOrder.map((wd) => {
                  const on = p.weekdays.includes(wd);
                  const closed = closedWeekdays.has(wd);
                  return (
                    <button
                      key={wd}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      title={closed ? `${WEEKDAY_LONG[wd]}: o pub não abre neste dia` : WEEKDAY_LONG[wd]}
                      aria-label={closed ? `${WEEKDAY_LONG[wd]} (pub fechado)` : WEEKDAY_LONG[wd]}
                      onClick={() =>
                        setStaff(i, {
                          weekdays: on
                            ? p.weekdays.filter((x) => x !== wd)
                            : [...p.weekdays, wd],
                        })
                      }
                      className={`min-w-[42px] rounded-full border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        on && closed
                          ? "border-invalid-color bg-primary-gold text-primary-black ring-2 ring-invalid-color/60"
                          : on
                            ? "border-primary-gold bg-primary-gold text-primary-black"
                            : closed
                              ? "border-dashed border-invalid-color/70 text-invalid-color/70 hover:border-invalid-color"
                              : "border-primary-gold/20 text-primary-gold/50 hover:border-primary-gold/50"
                      }`}
                    >
                      {WEEKDAY_SHORT[wd]}
                    </button>
                  );
                })}
              </div>
              {p.active && p.weekdays.some((wd) => closedWeekdays.has(wd)) && (
                <span className="text-[11px] text-invalid-color/90">
                  Marcada em dia em que o pub não abre (
                  {p.weekdays
                    .filter((wd) => closedWeekdays.has(wd))
                    .map((wd) => WEEKDAY_LONG[wd])
                    .join(", ")}
                  ).
                </span>
              )}
              {p.weekdays.length === 0 && p.active && (
                <span className="text-[11px] text-primary-gold/45">
                  Sem dias definidos: não aparece marcada automaticamente no
                  fechamento.
                </span>
              )}
            </div>
          ))}
          {closedWeekdays.size > 0 && (
            <p className="flex items-center gap-1.5 text-[11px] text-primary-gold/45">
              <span className="inline-block h-3 w-5 shrink-0 rounded-full border border-dashed border-invalid-color/70" />
              Borda vermelha: dia em que o pub não abre ({[...closedWeekdays].map((wd) => WEEKDAY_LONG[wd]).join(", ")}), pelo horário de
              funcionamento em Configurações → Geral.
            </p>
          )}
          <Btn
            className="self-start"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                staff: [
                  ...d.staff,
                  {
                    id: newCashId("pessoa"),
                    name: "",
                    active: true,
                    weekdays: [0, 3, 4, 5, 6],
                    shares: "1",
                  },
                ],
              }))
            }
          >
            <LuPlus size={13} /> Adicionar pessoa
          </Btn>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<LuPercent size={18} />}
        title="Meta e porcentagens"
        summary="A meta é de cada mês e fica na aba Mês. Aqui, porcentagens opcionais sobre a venda."
        info={
          <>
            Cada mês tem a sua meta, definida na aba Mês. Um mês ainda sem meta
            mostra a do mês anterior até ser confirmada. As porcentagens são
            calculadas sobre a venda do mês (arrecadação menos repique).
          </>
        }
      >
        <p className="text-xs leading-relaxed text-primary-gold/60">
          A meta de venda é definida mês a mês, na aba <strong className="text-primary-gold/85">Mês</strong>, no painel da meta.
        </p>
        {(parseAmountExpr(draft.defaultGoal) ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ff9a3c]/30 bg-[#ff9a3c]/[0.06] px-3 py-2 text-xs text-[#ffbd80]">
            <span>
              Meta padrão antiga: R$ {draft.defaultGoal}. Só vale para mês sem meta própria e sem meta no mês anterior.
            </span>
            <Btn onClick={() => setDraft((d) => ({ ...d, defaultGoal: "" }))}>Apagar (salvar em seguida)</Btn>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/55">
            Porcentagens sobre a venda (opcional)
          </span>
          <p className="text-[11px] leading-relaxed text-primary-gold/45">
            Para calcular uma comissão ou um bônus combinado, ex.: &ldquo;Bônus do gerente&rdquo;, 1%. O valor aparece na aba Mês. Sem nenhuma cadastrada, nada aparece.
          </p>
          {draft.participations.map((p, i) => (
            <div key={p.id} className="flex items-center gap-2">
              <input
                value={p.name}
                maxLength={MAX_NAME}
                onChange={(e) => setPart(i, { name: e.target.value })}
                placeholder="Ex.: Bônus do gerente"
                aria-label="Nome da porcentagem"
                className={`${inputCls} max-w-[220px]`}
              />
              <span className="relative flex w-24 items-center">
                <input
                  value={p.pct}
                  onChange={(e) => setPart(i, { pct: e.target.value })}
                  inputMode="decimal"
                  aria-label="Porcentagem da venda"
                  className={`${inputCls} pr-6 text-right tabular-nums`}
                />
                <span className="pointer-events-none absolute right-2 text-[11px] text-primary-gold/40">
                  %
                </span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    participations: d.participations.filter((_, j) => j !== i),
                  }))
                }
                aria-label="Remover"
                className="p-1 text-primary-gold/40 hover:text-invalid-color cursor-pointer"
              >
                <LuX size={14} />
              </button>
            </div>
          ))}
          <Btn
            className="self-start"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                participations: [
                  ...d.participations,
                  { id: newCashId("part"), name: "", pct: "1" },
                ],
              }))
            }
          >
            <LuPlus size={13} /> Nova porcentagem
          </Btn>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<LuCalendarDays size={18} />}
        title="Semana e virada do dia"
        summary="Início da semana nos totais semanais e horário em que o fechamento passa a contar para o dia seguinte."
      >
        <div className="grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/55">
              A semana começa
            </span>
            <select
              value={draft.weekStartsOn}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  weekStartsOn: Number(e.target.value),
                }))
              }
              className={inputCls}
            >
              {weekOrder.map((wd) => (
                <option key={wd} value={wd} className="bg-primary-black">
                  {WEEKDAY_LONG[wd]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/55">
              Virada do dia
            </span>
            <select
              value={draft.dayTurnHour}
              onChange={(e) =>
                setDraft((d) => ({ ...d, dayTurnHour: Number(e.target.value) }))
              }
              className={inputCls}
            >
              {Array.from({ length: 13 }, (_, h) => (
                <option key={h} value={h} className="bg-primary-black">
                  {h === 0
                    ? "Meia-noite (sem virada)"
                    : `${String(h).padStart(2, "0")}:00`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-[11px] leading-relaxed text-primary-gold/45">
          Com virada às 06:00, um fechamento feito à 01:30 de domingo conta
          para sábado. Vale também para Pedidos (comandas, contas e
          fechamento da noite).
        </p>
      </SettingsSection>

      <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-2xl border border-primary-gold/30 bg-primary-black/95 p-3.5 backdrop-blur">
        {showErrors && errors.length > 0 && (
          <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs text-invalid-color">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-[11px] text-primary-gold/45">
            {dirty
              ? "Alterações não salvas. Dias já fechados não são alterados."
              : "Tudo salvo."}
          </span>
          {dirty && (
            <Btn
              tone="ghost"
              onClick={() => {
                setDraft(toDraft(saved));
                setShowErrors(false);
              }}
              disabled={busy}
            >
              Descartar
            </Btn>
          )}
          <Btn
            tone="primary"
            onClick={save}
            disabled={!dirty || busy}
            className="px-4 py-2 text-sm"
          >
            <LuSave size={14} /> {busy ? "Salvando…" : "Salvar configurações"}
          </Btn>
        </div>
      </div>
    </div>
  );
}
