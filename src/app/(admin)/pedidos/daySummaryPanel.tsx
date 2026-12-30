"use client";

/**
 * Números do dia (aba Contas): os números do topo e quatro quadros — formas de
 * pagamento, mais pedidos, descontos e cortesias, cancelamentos. Recolhe e
 * lembra a escolha neste computador.
 */
import { useEffect, useMemo, useState } from "react";
import { LuBan, LuChartColumn, LuChevronDown, LuCreditCard, LuGift, LuTrophy } from "react-icons/lu";
import type { Conta } from "@/pedidos/contas";
import { daySummary } from "@/pedidos/daySummary";
import { formatBRL } from "@/rental/money";

const OPEN_KEY = "contas-resumo-aberto";

function Tile({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 rounded-xl border px-3 py-2.5 ${strong ? "border-primary-gold/35 bg-primary-gold/[0.07]" : "border-primary-gold/12 bg-primary-black/30"}`}>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-primary-gold/65">{label}</span>
      <span className={`font-bold text-primary-gold tabular-nums ${strong ? "text-2xl" : "text-xl"}`}>{value}</span>
      {hint && <span className="text-[11px] text-primary-gold/60">{hint}</span>}
    </div>
  );
}

function Box({ title, icon, aside, children }: { title: string; icon: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-primary-gold">
        {icon}
        {title}
        {aside && <span className="ml-auto text-xs font-normal text-primary-gold/70 tabular-nums">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

const empty = (text: string) => <p className="py-2 text-xs text-primary-gold/60">{text}</p>;

export default function DaySummaryPanel({ contas, isToday }: { contas: Conta[]; isToday: boolean }) {
  const s = useMemo(() => daySummary(contas), [contas]);
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(localStorage.getItem(OPEN_KEY) !== "0"), []);
  const toggle = () =>
    setOpen((v) => {
      localStorage.setItem(OPEN_KEY, v ? "0" : "1");
      return !v;
    });

  const paid = s.payments.reduce((n, p) => n + p.cents, 0);
  const discountTotal = s.discounts.reduce((n, d) => n + d.cents, 0) + s.consumoCents;
  const canceledCount = s.canceledComandas.length + s.canceledItems.length;
  const topMax = Math.max(1, ...s.topItems.map((t) => t.qty));

  return (
    <section aria-label="Números do dia" className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex cursor-pointer items-center gap-2 text-left">
        <LuChartColumn size={16} className="text-primary-gold/60" aria-hidden />
        <span className="text-base font-semibold text-primary-gold">Números do dia</span>
        <span className="text-xs text-primary-gold/60">{isToday ? "até agora" : "dia fechado"}</span>
        {!open && <span className="ml-auto text-sm font-semibold text-primary-gold tabular-nums">{formatBRL(s.totalCents)}</span>}
        <LuChevronDown size={15} className={`shrink-0 text-primary-gold/60 transition-transform ${open ? "ml-auto rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile strong label="Total do dia" value={formatBRL(s.totalCents)} hint={`${s.contas} ${s.contas === 1 ? "conta" : "contas"}`} />
            <Tile label="Comandas" value={String(s.comandas)} hint={s.comandas !== s.contas ? "algumas juntas na mesma conta" : "uma por conta"} />
            <Tile label="Ticket médio" value={formatBRL(s.ticketCents)} hint="por comanda" />
            <Tile label="Serviço" value={formatBRL(s.serviceCents)} hint={s.totalCents ? `${Math.round((s.serviceCents / s.totalCents) * 100)}% do total` : "—"} />
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <Box title="Formas de pagamento" icon={<LuCreditCard size={14} className="text-primary-gold/70" aria-hidden />} aside={paid ? formatBRL(paid) : undefined}>
              {s.payments.length ? (
                <ul className="flex flex-col gap-2.5">
                  {s.payments.map((p) => {
                    const pct = paid ? Math.round((p.cents / paid) * 100) : 0;
                    return (
                      <li key={p.name} className="flex flex-col gap-1">
                        <div className="flex items-baseline gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate text-primary-gold/85">{p.name}</span>
                          <span className="text-[11px] text-primary-gold/60 tabular-nums">
                            {pct}% · {p.count}×
                          </span>
                          <span className="w-24 text-right font-semibold text-primary-gold tabular-nums">{formatBRL(p.cents)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-primary-gold/10" aria-hidden>
                          <div className="h-full rounded-full bg-primary-gold/70" style={{ width: `${Math.max(pct, 2)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                empty("Nenhum pagamento registrado.")
              )}
            </Box>

            <Box title="Mais pedidos" icon={<LuTrophy size={14} className="text-primary-gold/70" aria-hidden />}>
              {s.topItems.length ? (
                <ol className="flex flex-col gap-1.5">
                  {s.topItems.map((t, i) => (
                    <li key={t.label} className="flex items-center gap-2.5 text-sm">
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${i < 3 ? "bg-primary-gold/20 text-primary-gold" : "text-primary-gold/60"}`}>{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-primary-gold/85">{t.label}</span>
                        <span className="mt-0.5 block h-1 rounded-full bg-primary-gold/35" style={{ width: `${Math.max((t.qty / topMax) * 100, 4)}%` }} aria-hidden />
                      </span>
                      <span className="w-10 text-right font-semibold text-primary-gold tabular-nums">{t.qty.toLocaleString("pt-BR")}×</span>
                    </li>
                  ))}
                </ol>
              ) : (
                empty("Nenhum item vendido.")
              )}
            </Box>

            <Box title="Descontos e cortesias" icon={<LuGift size={14} className="text-sky-200/70" aria-hidden />} aside={discountTotal ? `− ${formatBRL(discountTotal)}` : undefined}>
              {s.discounts.length || s.consumoCents ? (
                <ul className="flex flex-col gap-2">
                  {s.discounts.map((d) => (
                    <li key={`${d.kind}:${d.reason}`} className="flex items-start gap-2 text-sm">
                      <span
                        className={`mt-0.5 shrink-0 rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wider ${d.kind === "cortesia" ? "bg-emerald-400/15 text-emerald-200" : "bg-sky-300/15 text-sky-200"}`}
                      >
                        {d.kind}
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-primary-gold/85">{d.reason}</span>
                        <span className="block text-[11px] text-primary-gold/60">
                          {d.count} {d.count === 1 ? "vez" : "vezes"}
                          {d.by.length > 0 && ` · por ${d.by.join(", ")}`}
                        </span>
                      </span>
                      <span className="font-semibold text-primary-gold/85 tabular-nums">− {formatBRL(d.cents)}</span>
                    </li>
                  ))}
                  {s.consumoCents > 0 && (
                    <li className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 shrink-0 rounded bg-primary-gold/10 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-primary-gold/60">regra</span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block text-primary-gold/85">Entrada por consumo</span>
                        <span className="block text-[11px] text-primary-gold/60">automático, das Regras</span>
                      </span>
                      <span className="font-semibold text-primary-gold/85 tabular-nums">− {formatBRL(s.consumoCents)}</span>
                    </li>
                  )}
                </ul>
              ) : (
                empty("Nenhum desconto ou cortesia.")
              )}
            </Box>

            <Box title="Cancelamentos" icon={<LuBan size={14} className="text-invalid-color/70" aria-hidden />} aside={canceledCount ? String(canceledCount) : undefined}>
              {canceledCount || s.reopened ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {s.canceledComandas.map((c) => (
                    <li key={c.numbers.join("+")} className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0 rounded bg-invalid-color/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-invalid-color">comanda</span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block text-primary-gold/85">
                          <span className="font-mono font-bold">{c.numbers.join(" + ")}</span> · {c.reason}
                        </span>
                        <span className="block text-[11px] text-primary-gold/60">por {c.byName || "—"}</span>
                      </span>
                      <span className="text-primary-gold/65 line-through tabular-nums">{formatBRL(c.cents)}</span>
                    </li>
                  ))}
                  {s.canceledItems.map((c, i) => (
                    <li key={`${c.label}-${i}`} className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0 rounded bg-orange-300/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-orange-200">item</span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-primary-gold/85">
                          {c.qty}x {c.label}
                        </span>
                        {c.reason && <span className="block text-[11px] text-primary-gold/60">{c.reason}</span>}
                      </span>
                      <span className="text-primary-gold/65 line-through tabular-nums">{formatBRL(c.cents)}</span>
                    </li>
                  ))}
                  {s.reopened > 0 && (
                    <li className="text-[11px] text-orange-200/80">
                      {s.reopened === 1 ? "1 conta reaberta" : `${s.reopened} contas reabertas`} (não somam no total).
                    </li>
                  )}
                </ul>
              ) : (
                empty("Nada cancelado.")
              )}
            </Box>
          </div>
        </>
      )}
    </section>
  );
}
