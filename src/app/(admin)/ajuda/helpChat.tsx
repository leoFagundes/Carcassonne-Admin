"use client";

/**
 * Aba "Taverneiro" da Ajuda: conversa com a IA (Gemini) que responde com base
 * nos guias. Só master e acesso total veem (o servidor confere de novo).
 * A conversa fica só na tela: sair da Ajuda ou "Nova conversa" apaga.
 */
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  LuArrowUp,
  LuBookOpen,
  LuExternalLink,
  LuRotateCcw,
  LuSparkles,
  LuTriangleAlert,
} from "react-icons/lu";
import { guideById } from "@/help";
import { CHAT_LIMITS, type ChatMessage } from "@/help/assistant";
import { rentalApi } from "@/services/rentalApi";
import { Rich } from "./rich";

/** Faturamento do projeto no Google Cloud (lá: Relatórios → serviço Vertex AI / Agent Platform). */
const COSTS_URL = `https://console.cloud.google.com/billing/linkedaccount?project=${encodeURIComponent(
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
)}`;

export type ChatEntry = {
  role: "user" | "model";
  text: string;
  guides?: string[];
  error?: boolean;
};

/** Resposta em texto simples: parágrafos, passos "1." e listas "- ", com **negrito**. */
function AnswerText({ text }: { text: string }) {
  const blocks: { kind: "p" | "ol" | "ul"; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    const ul = /^[-*•]\s+(.*)$/.exec(line);
    const kind = ol ? "ol" : ul ? "ul" : "p";
    const content = ol?.[1] ?? ul?.[1] ?? line;
    const last = blocks[blocks.length - 1];
    if (kind !== "p" && last?.kind === kind) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
  }
  return (
    <div className="flex flex-col gap-2.5 text-sm leading-relaxed text-primary-white/85">
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            <Rich text={b.lines[0]} />
          </p>
        ) : b.kind === "ol" ? (
          <ol key={i} className="flex flex-col gap-2">
            {b.lines.map((l, j) => (
              <li key={j} className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-gold text-[11px] font-bold text-primary-black">
                  {j + 1}
                </span>
                <span>
                  <Rich text={l} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i} className="flex flex-col gap-1.5">
            {b.lines.map((l, j) => (
              <li key={j} className="flex gap-2.5">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rotate-45 bg-primary-gold/60"
                  aria-hidden="true"
                />
                <span>
                  <Rich text={l} />
                </span>
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

/** O que vai para o servidor: sem erros, só as últimas mensagens, começando numa pergunta. */
function toConversation(entries: ChatEntry[]): ChatMessage[] {
  const list = entries
    .filter((e) => !e.error)
    .map(({ role, text }) => ({ role, text }));
  const recent = list.slice(-CHAT_LIMITS.maxMessages);
  while (recent.length && recent[0].role !== "user") recent.shift();
  return recent;
}

export default function HelpChat({
  entries,
  setEntries,
  onOpenGuide,
}: {
  entries: ChatEntry[];
  setEntries: Dispatch<SetStateAction<ChatEntry[]>>;
  onOpenGuide: (id: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (entries.length)
      endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [entries.length, busy]);

  // Caixa de texto cresce com o texto (até ~6 linhas)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const send = async (question: string, base: ChatEntry[] = entries) => {
    const text = question.trim();
    if (!text || busy) return;
    const next: ChatEntry[] = [...base, { role: "user", text }];
    setEntries(next);
    setDraft("");
    setBusy(true);
    const result = await rentalApi.askHelp(toConversation(next));
    setBusy(false);
    setEntries((current) => [
      ...current,
      result.ok
        ? {
            role: "model",
            text: result.data.answer,
            guides: result.data.guides,
          }
        : { role: "model", text: result.message, error: true },
    ]);
    inputRef.current?.focus();
  };

  /** Repete a última pergunta (depois de um erro). */
  const retry = () => {
    const lastUser = [...entries].reverse().findIndex((e) => e.role === "user");
    if (lastUser < 0) return;
    const index = entries.length - 1 - lastUser;
    void send(entries[index].text, entries.slice(0, index));
  };

  const tooLong = draft.trim().length > CHAT_LIMITS.maxChars;

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!tooLong) void send(draft);
      }}
      className="flex w-full flex-col gap-1"
    >
      <div className="flex items-end gap-2 rounded-2xl border border-primary-gold/30 bg-primary-black/80 p-2 pl-4 shadow-[0_16px_40px_-22px_rgba(230,197,107,0.45)] transition-colors focus-within:border-primary-gold/70">
        <textarea
          ref={inputRef}
          value={draft}
          rows={1}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (!tooLong) void send(draft);
            }
          }}
          placeholder="Pergunte ao Taverneiro…"
          aria-label="Pergunta para o Taverneiro"
          className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-primary-gold outline-none placeholder:text-primary-gold/35"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim() || tooLong}
          aria-label="Enviar pergunta"
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary-gold text-primary-black transition-all hover:brightness-105 disabled:cursor-default disabled:opacity-30"
        >
          <LuArrowUp size={18} />
        </button>
      </div>
      <div className="flex items-start justify-between gap-3 px-2 text-left text-[11px]">
        <p className="text-primary-gold/35">
          {tooLong
            ? `Pergunta longa demais (máximo de ${CHAT_LIMITS.maxChars} caracteres).`
            : "O Taverneiro é uma IA: responde com base nos guias da Ajuda e pode errar. Na dúvida, confira o guia indicado."}
        </p>
        {/* Discreto de propósito: custo da IA no Google Cloud (só master e acesso total chegam aqui) */}
        <a
          href={COSTS_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="Gastos da IA no Google Cloud (Faturamento → Relatórios, serviço Vertex AI)"
          className="flex shrink-0 items-center gap-1 text-primary-gold/20 transition-colors hover:text-primary-gold/70"
        >
          Gastos <LuExternalLink size={10} />
        </a>
      </div>
    </form>
  );

  if (!entries.length)
    return (
      <div className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-5 pt-6 text-center sm:pt-12">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-primary-gold/25 to-primary-gold/5 text-primary-gold ring-1 ring-primary-gold/20">
          <LuSparkles size={22} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-wide text-primary-gold sm:text-3xl">
            Pergunte ao Taverneiro
          </h1>
          <p className="text-sm text-primary-gold/50">
            O assistente do Carcassonne tira qualquer dúvida sobre o painel, do jeito que vier à cabeça.
          </p>
        </div>
        {composer}
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setEntries([])}
          disabled={busy}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 py-1.5 text-xs text-primary-gold/60 transition-colors hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-40"
        >
          <LuRotateCcw size={12} /> Nova conversa
        </button>
      </div>

      <ol className="flex flex-col gap-5" aria-live="polite">
        {entries.map((e, i) =>
          e.role === "user" ? (
            <li key={i} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-primary-gold/25 bg-primary-gold/10 px-4 py-2.5 text-sm leading-relaxed text-primary-gold">
                {e.text}
              </p>
            </li>
          ) : (
            <li key={i} className="flex gap-3">
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ${
                  e.error
                    ? "bg-orange-500/10 text-orange-300 ring-orange-400/25"
                    : "bg-primary-gold/10 text-primary-gold ring-primary-gold/20"
                }`}
              >
                {e.error ? (
                  <LuTriangleAlert size={14} />
                ) : (
                  <LuSparkles size={14} />
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-3 pt-0.5">
                {e.error ? (
                  <p className="text-sm leading-relaxed text-orange-100/90">
                    {e.text}
                  </p>
                ) : (
                  <AnswerText text={e.text} />
                )}
                {e.guides?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {e.guides.map((id) => {
                      const guide = guideById(id);
                      if (!guide) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onOpenGuide(id)}
                          className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-secondary-black/50 px-2.5 py-1.5 text-left text-xs text-primary-gold/75 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
                        >
                          <LuBookOpen size={12} className="shrink-0" />
                          <span className="truncate">{guide.title}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {e.error && i === entries.length - 1 && (
                  <button
                    type="button"
                    onClick={retry}
                    disabled={busy}
                    className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/25 px-2.5 py-1.5 text-xs text-primary-gold/70 hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-40"
                  >
                    <LuRotateCcw size={12} /> Tentar de novo
                  </button>
                )}
              </div>
            </li>
          ),
        )}
        {busy && (
          <li className="flex items-center gap-3" role="status">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-gold/10 text-primary-gold ring-1 ring-primary-gold/20">
              <LuSparkles size={14} className="animate-pulse" />
            </span>
            <span className="flex items-center gap-1" aria-label="O Taverneiro está pensando">
              {[0, 1, 2].map((d) => (
                <span
                  key={d}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary-gold/60"
                  style={{ animationDelay: `${d * 150}ms` }}
                />
              ))}
            </span>
          </li>
        )}
      </ol>
      <div ref={endRef} />

      <div className="sticky bottom-0 -mx-1 bg-gradient-to-t from-primary-black via-primary-black/95 to-transparent px-1 pb-2 pt-4">
        {composer}
      </div>
    </div>
  );
}
