"use client";

/**
 * Selo "Impressão" no topo de Pedidos e Lançar: verde (ok), laranja (setor sem
 * impressora, com problema ou pausado) ou vermelho (programa desligado).
 * Tocar no selo, ou o atalho (Alt+I, dá para trocar), abre o detalhe: cada setor e cada computador.
 * Esc fecha. Sem permissão para ler os computadores, o selo não aparece.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuPrinter } from "react-icons/lu";
import { isAgentOnline, type PrintAgentInfo } from "@/pedidos/printJobs";
import { printStatus, type PrintStatus, type SectorState } from "@/pedidos/printStatus";
import type { subscribeAgents } from "@/services/repositories/PrintJobRepository";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type PrintStatusServices = { subscribeAgents: typeof subscribeAgents };

/** Situação da impressão ao vivo (null: carregando ou sem permissão). */
export function usePrintStatus(subscribe: typeof subscribeAgents, sectors: string[]): { status: PrintStatus | null; agents: PrintAgentInfo[] } {
  const [agents, setAgents] = useState<PrintAgentInfo[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(
    () =>
      subscribe(setAgents, (e) => {
        console.warn("Selo da impressão sem acesso aos computadores:", e.message);
        setAgents(null);
      }),
    [subscribe],
  );
  // O "ligado" depende da hora do último sinal: confere de novo a cada 30 s
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, []);
  const status = useMemo(() => (agents ? printStatus(agents, sectors, now) : null), [agents, sectors, now]);
  return { status, agents: agents ?? [] };
}

const TONE = {
  ok: "border-emerald-400/35 bg-emerald-400/[0.08] text-emerald-200",
  warn: "border-orange-300/40 bg-orange-300/[0.09] text-orange-200",
  bad: "border-invalid-color/45 bg-invalid-color/[0.1] text-invalid-color",
} as const;
const DOT = { ok: "bg-emerald-400", warn: "bg-orange-300", bad: "bg-invalid-color" } as const;
const SECTOR: Record<SectorState, { dot: string; text: string }> = {
  ok: { dot: "bg-emerald-400", text: "imprimindo" },
  problema: { dot: "bg-orange-300", text: "com problema" },
  pausado: { dot: "bg-orange-300", text: "pausada no computador" },
  sem: { dot: "bg-invalid-color", text: "sem impressora ligada" },
};

const ago = (ms: number | null, now: number) => {
  if (ms === null) return "nunca";
  const min = Math.floor((now - ms) / 60_000);
  return min < 1 ? "agora" : min < 60 ? `há ${min} min` : `há ${Math.floor(min / 60)} h`;
};

export default function PrintStatusPill({ status, agents }: { status: PrintStatus | null; agents: PrintAgentInfo[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const shortcut = useShortcutLabel("geral.impressao");
  useShortcut("geral.impressao", () => {
    setOpen((o) => !o);
    button.current?.focus();
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  if (!status) return null;
  const now = Date.now();
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="print-status-detail"
        onClick={() => setOpen((o) => !o)}
        title={`Situação da impressão (${shortcut})`}
        className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${TONE[status.tone]}`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[status.tone]} ${status.tone === "ok" ? "" : "animate-pulse"}`} />
        <LuPrinter size={13} className="shrink-0 opacity-80" />
        {status.short ? (
          <>
            <span className="max-w-[11rem] truncate sm:hidden">{status.short}</span>
            <span className="hidden max-w-[14rem] truncate sm:inline">{status.label}</span>
          </>
        ) : (
          <span className="max-w-[14rem] truncate">{status.label}</span>
        )}
      </button>
      {open && (
        <div
          id="print-status-detail"
          role="dialog"
          aria-label="Situação da impressão"
          className="absolute left-1/2 top-10 z-40 flex w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col gap-3 rounded-xl border border-primary-gold/25 bg-secondary-black p-3.5 text-left shadow-2xl shadow-black/60"
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary-gold/45">Setores</span>
            {status.sectors.length === 0 && <span className="text-xs text-primary-gold/50">Nenhum setor cadastrado.</span>}
            {status.sectors.map((s) => (
              <div key={s.sector} className="flex items-start gap-2 text-sm">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SECTOR[s.state].dot}`} />
                <span className="min-w-0 flex-1 leading-tight">
                  <strong className="text-primary-gold">{s.sector}</strong> <span className="text-primary-gold/60">{SECTOR[s.state].text}</span>
                  {(s.printer || s.error) && (
                    <span className="block text-[11px] text-primary-gold/45">
                      {[s.printer && `${s.printer} · ${s.computer}`, s.error].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 border-t border-primary-gold/10 pt-2.5">
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary-gold/45">Computadores com o programa</span>
            {agents.length === 0 && <span className="text-xs text-primary-gold/50">Nenhum computador conectou ainda. O programa é instalado pela aba Impressão.</span>}
            {agents.map((a) => {
              const online = isAgentOnline(a, now);
              return (
                <div key={a.id} className="flex items-center gap-2 text-xs">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${online ? (a.paused ? "bg-orange-300" : "bg-emerald-400") : "bg-primary-gold/25"}`} />
                  <span className="min-w-0 flex-1 truncate text-primary-gold/85">
                    {a.computer} <span className="text-primary-gold/45">· versão {a.version || "?"}</span>
                  </span>
                  <span className="shrink-0 text-primary-gold/50">{online ? (a.paused ? "pausado" : "ligado") : `desligado (${ago(a.lastSeen, now)})`}</span>
                </div>
              );
            })}
          </div>
          {status.tone !== "ok" && (
            <p className="text-[11px] leading-relaxed text-primary-gold/55">
              Os pedidos não se perdem: ficam na fila e saem quando a impressora ou o programa voltar. Confira no computador do pub o cabo, a energia, o papel e se o
              programa está aberto.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
