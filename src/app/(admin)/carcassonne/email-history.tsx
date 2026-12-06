"use client";

import { useEffect, useMemo, useState } from "react";
import { LuCopy, LuInbox, LuMail, LuMonitor, LuSearch, LuSmartphone, LuTriangleAlert } from "react-icons/lu";
import Modal from "@/components/modal";
import FormCard from "@/components/formCard";
import { adminApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import type { EmailDetail, EmailHistoryItem } from "@/services/server/resendStats";

export const EMAIL_STATUS: Record<string, { label: string; tone: string }> = {
  delivered: { label: "Entregue", tone: "text-emerald-300 border-emerald-300/30" },
  opened: { label: "Aberto", tone: "text-emerald-300 border-emerald-300/30" },
  clicked: { label: "Com clique", tone: "text-emerald-300 border-emerald-300/30" },
  sent: { label: "Enviado", tone: "text-primary-gold border-primary-gold/30" },
  queued: { label: "Na fila", tone: "text-primary-gold/70 border-primary-gold/20" },
  scheduled: { label: "Agendado", tone: "text-primary-gold/70 border-primary-gold/20" },
  delivery_delayed: { label: "Atrasado", tone: "text-orange-300 border-orange-300/30" },
  bounced: { label: "Voltou (endereço inválido)", tone: "text-invalid-color border-invalid-color/40" },
  complained: { label: "Marcado como spam", tone: "text-invalid-color border-invalid-color/40" },
  failed: { label: "Falhou", tone: "text-invalid-color border-invalid-color/40" },
  canceled: { label: "Cancelado", tone: "text-primary-gold/50 border-primary-gold/20" },
};
const statusOf = (s: string) => EMAIL_STATUS[s] ?? { label: s, tone: "text-primary-gold/70 border-primary-gold/20" };
const PROBLEM = new Set(["bounced", "complained", "failed", "delivery_delayed"]);

/** Remetente → assunto do e-mail, para o filtro e a lista. */
export const SENDERS: Record<string, string> = {
  "reservas@carcassonnepub.com.br": "Reservas",
  "aluguel@carcassonnepub.com.br": "Aluguel",
  "conta@carcassonnepub.com.br": "Contas",
};

const PERIODS = [
  { key: "1", label: "24 horas", ms: 24 * 3600_000 },
  { key: "7", label: "7 dias", ms: 7 * 86400_000 },
  { key: "15", label: "15 dias", ms: 15 * 86400_000 },
  { key: "30", label: "30 dias", ms: 31 * 86400_000 },
] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];
type StatusFilter = "all" | "ok" | "problem";

const PAGE = 40;

const dateTime = (iso: string, withYear = false) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        ...(withYear ? { year: "numeric" } : {}),
        hour: "2-digit",
        minute: "2-digit",
        ...(withYear ? { second: "2-digit" } : {}),
      })
    : "—";

const pill = (active: boolean) =>
  `rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
    active
      ? "border-primary-gold bg-primary-gold text-primary-black"
      : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
  }`;

function StatusChip({ status }: { status: string }) {
  const s = statusOf(status);
  return <span className={`inline-flex shrink-0 rounded-full border px-2 py-px text-[10px] font-medium ${s.tone}`}>{s.label}</span>;
}

/**
 * Histórico dos e-mails enviados (Resend): últimas 24 horas por padrão, até
 * 30 dias (o que o Resend guarda), com busca e filtros. Tocar num e-mail abre
 * os detalhes e a prévia do que foi enviado.
 */
export default function EmailHistory({ history, oldestDay, generatedAt }: { history: EmailHistoryItem[]; oldestDay: string | null; generatedAt: number }) {
  const [period, setPeriod] = useState<PeriodKey>("1");
  const [sender, setSender] = useState<string>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const since = generatedAt - PERIODS.find((p) => p.key === period)!.ms;
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return history.filter((e) => {
      if (Date.parse(e.at) < since) return false;
      if (sender !== "all" && (sender === "other" ? !!SENDERS[e.from] : e.from !== sender)) return false;
      if (status === "problem" && !PROBLEM.has(e.status)) return false;
      if (status === "ok" && PROBLEM.has(e.status)) return false;
      if (words.length) {
        const hay = `${e.to} ${e.subject} ${e.cc ?? ""} ${e.bcc ?? ""}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [history, generatedAt, period, sender, status, query]);

  // Mudou o filtro: volta para o começo da lista
  useEffect(() => setShown(PAGE), [period, sender, status, query]);

  const problems = list.filter((e) => PROBLEM.has(e.status)).length;
  const senders = [...new Set(history.map((e) => e.from))];
  const hasOther = senders.some((s) => !SENDERS[s]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" className={pill(period === p.key)} onClick={() => setPeriod(p.key)}>
            {p.key === "1" ? "Últimas 24 horas" : `Últimos ${p.label}`}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex h-9 min-w-0 items-center gap-2 sm:flex-1 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-3 focus-within:border-primary-gold/60">
          <LuSearch size={14} className="shrink-0 text-primary-gold/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por destinatário ou assunto"
            className="min-w-0 flex-1 bg-transparent text-xs text-primary-gold placeholder:text-primary-gold/30 outline-none"
          />
        </label>
        <div className="flex gap-2">
          <select
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            aria-label="Filtrar por tipo"
            className="h-9 flex-1 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2 text-xs text-primary-gold outline-none sm:flex-none"
          >
            <option value="all">Todos os tipos</option>
            {Object.entries(SENDERS).map(([address, label]) => (
              <option key={address} value={address}>
                {label}
              </option>
            ))}
            {hasOther && <option value="other">Outros</option>}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            aria-label="Filtrar por situação"
            className="h-9 flex-1 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2 text-xs text-primary-gold outline-none sm:flex-none"
          >
            <option value="all">Todas as situações</option>
            <option value="ok">Sem problema</option>
            <option value="problem">Com problema</option>
          </select>
        </div>
      </div>

      <p className="text-[11px] text-primary-gold/45">
        {list.length === 0
          ? "Nenhum e-mail com esses filtros."
          : `${list.length.toLocaleString("pt-BR")} ${list.length === 1 ? "e-mail" : "e-mails"}${problems ? ` · ${problems} com problema` : ""}`}
        {period === "30" && oldestDay && (
          <> · o Resend guarda cerca de 30 dias (o mais antigo é de {oldestDay.split("-").reverse().join("/")})</>
        )}
      </p>

      {list.length > 0 && (
        <ul className="flex flex-col divide-y divide-primary-gold/10 overflow-hidden rounded-xl border border-primary-gold/10">
          {list.slice(0, shown).map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setOpenId(e.id)}
                className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-3 py-2.5 text-left transition-colors hover:bg-primary-gold/[0.04] cursor-pointer sm:grid-cols-[92px_1fr_auto] sm:items-center"
              >
                <span className="col-span-2 text-[11px] tabular-nums text-primary-gold/45 sm:col-span-1">
                  {dateTime(e.at)}
                  <span className="sm:hidden"> · {SENDERS[e.from] ?? e.from}</span>
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-xs font-medium text-primary-gold/90">{e.subject || "(sem assunto)"}</span>
                  <span className="truncate text-[11px] text-primary-gold/50">
                    <span className="hidden sm:inline">{SENDERS[e.from] ?? e.from} → </span>
                    {e.to}
                    {e.bcc ? ` · cópia oculta: ${e.bcc}` : ""}
                  </span>
                </span>
                <span className="self-center">
                  <StatusChip status={e.status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="self-center rounded-lg border border-primary-gold/20 px-4 py-1.5 text-[11px] text-primary-gold/65 hover:border-primary-gold/50 hover:text-primary-gold cursor-pointer"
        >
          Mostrar mais ({(list.length - shown).toLocaleString("pt-BR")} restantes)
        </button>
      )}

      <Modal isOpen={openId !== null} onClose={() => setOpenId(null)} noPadding isFixed patternCloseButton={false}>
        {openId && <EmailDetailCard key={openId} id={openId} onClose={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}

function Field({ label, value, copy }: { label: string; value?: string; copy?: boolean }) {
  const { addAlert } = useAlert();
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5 border-t border-primary-gold/10 py-2 first:border-t-0 sm:flex-row sm:items-baseline sm:gap-3">
      <span className="shrink-0 text-[11px] text-primary-gold/45 sm:w-36">{label}</span>
      <span className="min-w-0 flex-1 break-words text-xs text-primary-gold/90">{value}</span>
      {copy && (
        <button
          type="button"
          aria-label={`Copiar ${label}`}
          onClick={() =>
            navigator.clipboard
              .writeText(value)
              .then(() => addAlert("Copiado."))
              .catch(() => addAlert("Não foi possível copiar."))
          }
          className="hidden shrink-0 text-primary-gold/40 hover:text-primary-gold cursor-pointer sm:block"
        >
          <LuCopy size={12} />
        </button>
      )}
    </div>
  );
}

/** Detalhe de um e-mail: tudo o que o Resend guarda e a prévia do que foi enviado. */
function EmailDetailCard({ id, onClose }: { id: string; onClose: () => void }) {
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"preview" | "text">("preview");
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");

  useEffect(() => {
    let alive = true;
    adminApi.emailDetail(id).then((r) => {
      if (!alive) return;
      if (r.ok) setDetail(r.data);
      else setError(r.message);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <FormCard
      title={detail?.subject || "E-mail enviado"}
      subtitle={detail ? `${SENDERS[detail.from] ?? detail.from} · ${dateTime(detail.at)}` : "Carregando..."}
      icon={<LuMail size={20} />}
      onClose={onClose}
      maxWidth="sm:max-w-[760px]"
      hideFooter
    >
      {error ? (
        <p className="flex items-start gap-2 rounded-lg border border-orange-400/40 bg-orange-500/10 px-3 py-2.5 text-xs text-orange-200">
          <LuTriangleAlert size={14} className="mt-0.5 shrink-0" /> {error}
        </p>
      ) : !detail ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="h-4 animate-pulse rounded bg-primary-gold/10" style={{ width: `${90 - i * 12}%` }} />
          ))}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <StatusChip status={detail.status} />
            {PROBLEM.has(detail.status) && (
              <span className="text-[11px] text-orange-200/80">
                {detail.status === "bounced"
                  ? "O endereço não existe ou recusou: confira o e-mail do cliente."
                  : detail.status === "complained"
                    ? "A pessoa marcou como spam."
                    : detail.status === "delivery_delayed"
                      ? "O servidor de quem recebe está demorando; o Resend tenta de novo."
                      : "O envio falhou."}
              </span>
            )}
          </div>
          <div className="flex flex-col rounded-xl border border-primary-gold/10 bg-primary-black/25 px-3">
            <Field label="Assunto" value={detail.subject} />
            <Field label="De" value={detail.fromName ? `${detail.fromName} <${detail.from}>` : detail.from} />
            <Field label="Para" value={detail.to} copy />
            <Field label="Cópia" value={detail.cc} />
            <Field label="Cópia oculta" value={detail.bcc} />
            <Field label="Responder para" value={detail.replyTo} />
            <Field label="Enviado em" value={dateTime(detail.at, true)} />
            <Field label="Agendado para" value={detail.scheduledAt ? dateTime(detail.scheduledAt, true) : undefined} />
            <Field label="ID no Resend" value={detail.id} copy />
            <Field label="Message-ID" value={detail.messageId} copy />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={pill(view === "preview")} onClick={() => setView("preview")}>
              Prévia
            </button>
            <button type="button" className={pill(view === "text")} onClick={() => setView("text")} disabled={!detail.text}>
              Texto puro
            </button>
            {view === "preview" && detail.html && (
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  aria-label="Ver como no computador"
                  onClick={() => setWidth("desktop")}
                  className={`rounded-lg border p-1.5 cursor-pointer ${width === "desktop" ? "border-primary-gold/60 text-primary-gold" : "border-primary-gold/15 text-primary-gold/45"}`}
                >
                  <LuMonitor size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Ver como no celular"
                  onClick={() => setWidth("mobile")}
                  className={`rounded-lg border p-1.5 cursor-pointer ${width === "mobile" ? "border-primary-gold/60 text-primary-gold" : "border-primary-gold/15 text-primary-gold/45"}`}
                >
                  <LuSmartphone size={14} />
                </button>
              </span>
            )}
          </div>

          {view === "preview" ? (
            detail.html ? (
              <div className="flex justify-center overflow-hidden rounded-xl border border-primary-gold/15 bg-[#f4f1ea]">
                {/* Sem scripts nem formulários: só mostra o HTML que foi enviado */}
                <iframe
                  title="Prévia do e-mail enviado"
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={detail.html.replace(/<head([^>]*)>/i, '<head$1><base target="_blank">')}
                  className="h-[560px] bg-white transition-[width] duration-300"
                  style={{ width: width === "mobile" ? 375 : "100%" }}
                />
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-lg border border-primary-gold/15 px-3 py-4 text-xs text-primary-gold/50">
                <LuInbox size={14} /> O Resend não guardou o conteúdo deste e-mail.
              </p>
            )
          ) : (
            <pre className="max-h-[560px] overflow-auto whitespace-pre-wrap rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3 text-[11px] leading-relaxed text-primary-gold/80">
              {detail.text}
            </pre>
          )}
        </>
      )}
    </FormCard>
  );
}
