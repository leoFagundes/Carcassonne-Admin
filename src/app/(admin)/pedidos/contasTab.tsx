"use client";

/**
 * Aba "Contas" (Pedidos): as últimas contas fechadas, com o que foi cobrado,
 * descontos (quem deu e por quê), pagamentos e "Reimprimir".
 * Teclado: Tab percorre as contas; Enter abre/fecha.
 */
import { useEffect, useMemo, useState } from "react";
import { LuChevronDown, LuPrinter, LuReceiptText } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { businessDate } from "@/caixa/dates";
import { WORKDAY_TURN_HOUR } from "@/pedidos/closingRules";
import { findSector } from "@/pedidos/config";
import { billPrintRows, changeCents, type Conta } from "@/pedidos/contas";
import { formatBRL } from "@/rental/money";
import type { printConta, subscribeRecentContas } from "@/services/repositories/ContaRepository";

export type ContasServices = { subscribeRecentContas: typeof subscribeRecentContas; printConta: typeof printConta };

const when = (ms: number | null) =>
  ms === null ? "agora" : new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;
const ADJUST: Record<string, string> = { cortesia: "cortesia", cancelar: "cancelado", valor: "desconto", percentual: "desconto" };

function Detail({ conta, sectors, billSector, services }: { conta: Conta; sectors: string[]; billSector: string; services: ContasServices }) {
  const { addAlert } = useAlert();
  const [busy, setBusy] = useState(false);
  const sector = findSector(sectors, billSector) ?? sectors[0] ?? "Bar";
  const reprint = async () => {
    setBusy(true);
    try {
      const rows = billPrintRows(conta, { serviceOn: conta.options.service, shares: conta.split.shares.length ? conta.split.shares : undefined, payments: conta.payments });
      await services.printConta({ sector, numbers: conta.numbers, tables: conta.tables, rows, contaId: conta.id });
      addAlert(`Conta reenviada para a impressora (${sector}).`);
    } catch (e) {
      console.error("Erro ao reimprimir a conta:", e);
      addAlert("Não foi possível reimprimir.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-primary-gold/10 px-3.5 pb-3.5 pt-3 text-sm">
      <ul className="flex flex-col gap-1">
        {conta.rows.map((r) => (
          <li key={r.key} className="flex justify-between gap-3">
            <span className={`min-w-0 ${r.adjust === "cancelar" ? "text-primary-gold/40 line-through" : "text-primary-gold/85"}`}>
              {r.qty}x {r.label}
              {r.detail && <span className="text-primary-gold/45"> · {r.detail}</span>}
              {r.adjust && (
                <span className="text-sky-200/80">
                  {" "}
                  · {ADJUST[r.adjust]}
                  {r.adjust === "percentual" ? ` ${pct(r.adjustAmount)}` : ""}
                  {r.reason ? `: ${r.reason}` : ""}
                </span>
              )}
              {r.auto === "consumo" && <span className="text-emerald-300/80"> · desconto por consumo</span>}
              {r.type === "combo" && <span className="text-emerald-300/80"> · combo automático</span>}
            </span>
            <span className="shrink-0 tabular-nums text-primary-gold/70">{formatBRL(r.netCents)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-primary-gold/70">
        <span className="flex justify-between">
          Subtotal <span className="tabular-nums">{formatBRL(conta.subtotalCents)}</span>
        </span>
        {conta.contaAdjustments.map((c, i) => (
          <span key={i} className="flex justify-between text-sky-200/85">
            Desconto na conta{c.reason ? `: ${c.reason}` : ""} <span className="tabular-nums">−{formatBRL(c.cents)}</span>
          </span>
        ))}
        <span className="flex justify-between">
          Serviço {conta.options.service ? pct(conta.serviceBps) : "(retirado)"} <span className="tabular-nums">{formatBRL(conta.serviceCents)}</span>
        </span>
        <span className="flex justify-between font-semibold text-primary-gold">
          Total <span className="tabular-nums">{formatBRL(conta.totalCents)}</span>
        </span>
      </div>
      <ul className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-primary-gold/75">
        {conta.payments.length ? (
          conta.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-3">
              <span>
                {p.methodName}
                {p.person && <span className="text-primary-gold/45"> · {p.person}</span>}
                {changeCents(p) > 0 && <span className="text-primary-gold/45"> · troco {formatBRL(changeCents(p))}</span>}
              </span>
              <span className="tabular-nums">{formatBRL(p.amountCents)}</span>
            </li>
          ))
        ) : (
          <li className="text-primary-gold/50">Sem pagamento (conta zerada).</li>
        )}
      </ul>
      {conta.adjustments.length > 0 && (
        <p className="text-[11px] text-primary-gold/45">Ajustes por: {[...new Set(conta.adjustments.map((a) => a.byName).filter(Boolean))].join(", ") || "—"}</p>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={reprint}
          className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-40"
        >
          <LuPrinter size={13} /> Reimprimir
        </button>
      </div>
    </div>
  );
}

export default function ContasTab({ services, sectors, billSector }: { services: ContasServices; sectors: string[]; billSector: string }) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(
    () =>
      services.subscribeRecentContas(
        (list) => {
          setContas(list);
          setFailed(false);
        },
        (e) => {
          console.error("Erro ao ler as contas:", e);
          setFailed(true);
        },
      ),
    [services],
  );

  const today = businessDate(new Date(), WORKDAY_TURN_HOUR);
  const ofToday = useMemo(() => (contas ?? []).filter((c) => c.workday === today), [contas, today]);

  return (
    <div className="flex flex-col gap-3">
      <span className="flex items-center gap-2 text-sm text-primary-gold/80">
        <LuReceiptText size={15} className="text-primary-gold/60" />
        {contas === null ? (
          "Carregando…"
        ) : (
          <>
            Hoje: <strong className="text-primary-gold">{ofToday.length}</strong> {ofToday.length === 1 ? "conta" : "contas"} ·{" "}
            <strong className="text-primary-gold tabular-nums">{formatBRL(ofToday.reduce((s, c) => s + c.totalCents, 0))}</strong>
          </>
        )}
      </span>
      {failed && (
        <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">Não foi possível ler as contas. Confira a internet e se as regras do banco foram publicadas.</p>
      )}
      {contas !== null && !contas.length && (
        <div className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/50">Nenhuma conta fechada ainda. As contas aparecem aqui ao fechar pela aba Ao vivo.</div>
      )}
      <ul className="flex flex-col gap-2">
        {(contas ?? []).map((c) => {
          const expanded = openId === c.id;
          return (
            <li key={c.id} className={`overflow-hidden rounded-xl border ${expanded ? "border-primary-gold/35 bg-secondary-black/60" : "border-primary-gold/12 bg-secondary-black/40"}`}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpenId(expanded ? null : c.id)}
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-3 text-left transition-colors hover:bg-primary-gold/[0.04] sm:flex-nowrap"
              >
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="flex flex-wrap items-center gap-x-2 font-mono text-base font-bold text-primary-gold">
                    {c.numbers.join(" + ")}
                    {c.treino && <span className="font-sans text-[9px] font-bold uppercase tracking-widest text-sky-300/80">treino</span>}
                  </span>
                  <span className="truncate text-[11px] text-primary-gold/50">
                    {when(c.closedAt)} · mesa {c.tables.join(", ")} · {c.closedByName || "—"} · {[...new Set(c.payments.map((p) => p.methodName))].join(", ") || "sem pagamento"}
                  </span>
                </span>
                <span className="flex flex-col items-end leading-tight">
                  <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(c.totalCents)}</span>
                  {c.savingsCents > 0 && <span className="text-[10px] text-emerald-300/80 tabular-nums">−{formatBRL(c.savingsCents)} em descontos</span>}
                </span>
                <LuChevronDown size={15} className={`shrink-0 text-primary-gold/40 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && <Detail conta={c} sectors={sectors} billSector={billSector} services={services} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
