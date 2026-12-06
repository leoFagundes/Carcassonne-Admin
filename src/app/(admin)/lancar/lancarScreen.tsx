"use client";

/**
 * Lançar pedidos (garçons), feito para o celular e completo no teclado:
 *   1. "1001,5" (comanda, mesa) → Enter
 *   2. Toca nos itens do cardápio (categorias) ou busca por nome/código.
 *      Item com acompanhamento ou extras abre os detalhes na hora; os outros
 *      entram direto (com "Desfazer" e "Detalhes").
 *   3. Confere a comanda (tocar num item muda ou tira) e Envia (Ctrl+Enter).
 * Cada item sai na impressora do seu setor.
 *
 * Nesta etapa é só TREINO: a impressão sai como TESTE e nada conta no Caixa.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuChevronUp, LuGraduationCap, LuPencil, LuReceiptText, LuSend, LuSmartphone, LuTrash2 } from "react-icons/lu";
import AdminNameEditor from "@/components/adminNameEditor";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_PEDIDOS_CONFIG, type PedidosConfig } from "@/pedidos/config";
import {
  addEntry,
  buildLaunchIndex,
  buildLaunchMenu,
  comandaKey,
  itemCount,
  lineFromEntry,
  lineProblem,
  MAX_ORDER_LINES,
  orderTotalCents,
  parseComandaInput,
  slotNeedsPick,
  type Comanda,
  type LaunchCombo,
  type LaunchEntry,
  type LaunchItem,
  type OrderLine,
} from "@/pedidos/orders";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { formatBRL } from "@/rental/money";
import AdminRepository from "@/services/repositories/AdminRepository";
import { TREINO, type launchOrder, type subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import type { loadSaleCatalog, subscribePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import BottomSheet from "./bottomSheet";
import ComandaLines from "./comandaLines";
import ComboPicker from "./comboPicker";
import LaunchedList from "./launchedList";
import LineEditor from "./lineEditor";
import MenuBrowser from "./menuBrowser";
import SentStatus, { type SentOrder } from "./sentStatus";

type Target = { number: number; table: number | null };
type Catalog = Awaited<ReturnType<typeof loadSaleCatalog>>;

/** O que a tela usa do banco (a página passa o de verdade). */
export type LancarServices = {
  loadSaleCatalog: typeof loadSaleCatalog;
  subscribePedidosConfig: typeof subscribePedidosConfig;
  subscribeOpenComanda: typeof subscribeOpenComanda;
  launchOrder: typeof launchOrder;
};

/** Mensagem do erro ao enviar, sem termos técnicos. */
function sendError(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const message = e instanceof Error ? e.message : "";
  if (message.startsWith("Comanda nova")) return message;
  if (code === "permission-denied") return "Sem permissão para lançar. Confira o perfil (Lançar pedidos) e se as regras do banco foram publicadas.";
  return "Não enviado. Confira a internet e tente de novo (nada foi gravado).";
}

/** Item que pede detalhes na hora de lançar (acompanhamento para escolher ou extras). */
const wantsDetails = (e: LaunchItem) => e.sides.length > 0 || e.addons.length > 0;

export default function LancarScreen({ services }: { services: LancarServices }) {
  const { loadSaleCatalog, subscribePedidosConfig, subscribeOpenComanda, launchOrder } = services;
  const { addAlert } = useAlert();
  const { uid, me, can } = usePermissions();

  // ── Cardápio de vendas e setores ──
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [config, setConfig] = useState<PedidosConfig>(DEFAULT_PEDIDOS_CONFIG);
  const index = useMemo(() => (catalog ? buildLaunchIndex(catalog, config) : new Map<number, LaunchEntry>()), [catalog, config]);
  const menu = useMemo(() => (catalog ? buildLaunchMenu(catalog, index, catalog.categories) : { categories: [], combos: [] }), [catalog, index]);

  const loadCatalog = useCallback(() => {
    setCatalogFailed(false);
    loadSaleCatalog()
      .then(setCatalog)
      .catch((e) => {
        console.error("Erro ao ler o cardápio de vendas:", e);
        setCatalogFailed(true);
      });
  }, [loadSaleCatalog]);
  useEffect(loadCatalog, [loadCatalog]);
  // Voltou para a tela (celular desbloqueado, outra aba): preços e itens novos
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && loadCatalog();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadCatalog]);
  useEffect(
    () =>
      subscribePedidosConfig(setConfig, (e) => {
        console.error("Erro ao ler os setores:", e);
      }),
    [subscribePedidosConfig],
  );

  // ── Comanda ──
  const comandaInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [comandaText, setComandaText] = useState("");
  const [comandaError, setComandaError] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  // Trocando a comanda/mesa (o campo volta a aparecer, os itens ficam)
  const [editingTarget, setEditingTarget] = useState(true);
  // undefined = carregando; null = comanda nova
  const [open, setOpen] = useState<Comanda | null | undefined>(undefined);
  const [showLaunched, setShowLaunched] = useState(false);

  useEffect(() => {
    if (!target) return;
    setOpen(undefined);
    return subscribeOpenComanda(comandaKey(target.number, TREINO), setOpen, (e) => {
      console.error("Erro ao ler a comanda:", e);
      setOpen(null);
      setComandaError("Não deu para ler a comanda. Confira a internet.");
    });
  }, [target?.number, subscribeOpenComanda]); // trocar só a mesa não relê a comanda

  // ── Itens ──
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [editing, setEditing] = useState<{ key: string; justAdded: boolean } | null>(null);
  const [picker, setPicker] = useState<LaunchCombo | null>(null);
  const [showComanda, setShowComanda] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: string; before: OrderLine[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [sent, setSent] = useState<SentOrder | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [askName, setAskName] = useState(false);

  const total = orderTotalCents(lines);
  const count = itemCount(lines);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of lines) m.set(l.code, (m.get(l.code) ?? 0) + l.qty);
    return m;
  }, [lines]);
  const editingLine = editing ? lines.find((l) => l.key === editing.key) ?? null : null;

  const later = (fn: () => void) => setTimeout(fn, 0);
  useEffect(() => {
    comandaInput.current?.focus();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  function submitComanda() {
    const parsed = parseComandaInput(comandaText);
    if (!parsed) {
      setComandaError("Digite a comanda e a mesa, ex.: 1001,5 (ou só 1001 se ela já estiver aberta).");
      return;
    }
    setComandaError("");
    setSendErr("");
    if (parsed.number !== target?.number) setShowLaunched(false);
    setTarget(parsed);
    setEditingTarget(false);
    setComandaText(parsed.table === null ? String(parsed.number) : `${parsed.number},${parsed.table}`);
    later(() => searchInput.current?.focus({ preventScroll: true }));
  }

  function editTarget() {
    setEditingTarget(true);
    later(() => {
      comandaInput.current?.focus();
      comandaInput.current?.select();
    });
  }

  function resetAll() {
    setTarget(null);
    setOpen(undefined);
    setLines([]);
    setEditing(null);
    setPicker(null);
    setShowComanda(false);
    setToast(null);
    setSendErr("");
    setComandaText("");
    setShowLaunched(false);
    setConfirmClear(false);
    setEditingTarget(true);
    later(() => comandaInput.current?.focus());
  }

  function tooMany(entry: LaunchEntry) {
    const merges = entry.kind === "item" && !wantsDetails(entry) && lines.some((l) => l.code === entry.code && l.side === null && !l.notes && !l.addons.length);
    if (lines.length >= MAX_ORDER_LINES && !merges) {
      addAlert(`No máximo ${MAX_ORDER_LINES} itens diferentes por envio. Envie estes e continue.`);
      return true;
    }
    return false;
  }

  function addItem(entry: LaunchItem) {
    if (tooMany(entry)) return;
    setSendErr("");
    if (wantsDetails(entry)) {
      // Entra já e abre os detalhes (acompanhamento, extras, observação)
      const line = lineFromEntry(entry);
      setLines((ls) => [...ls, line]);
      setEditing({ key: line.key, justAdded: true });
      return;
    }
    const before = lines;
    const next = addEntry(lines, entry);
    const changed = next.find((l) => l.code === entry.code && l.side === null && !l.notes && !l.addons.length) ?? next[next.length - 1];
    setLines(next);
    setToast({ text: `+1 ${entry.name}`, key: changed.key, before });
  }

  function addCombo(entry: LaunchCombo, picks?: Record<string, number>) {
    if (tooMany(entry)) return;
    setSendErr("");
    if (!picks && entry.slots.some(slotNeedsPick)) return setPicker(entry);
    const before = lines;
    const next = addEntry(lines, entry, picks);
    const line = next[next.length - 1];
    setLines(next);
    setToast({ text: `+1 ${entry.name}`, key: line.key, before });
  }

  function submitSearch(term: string, single: LaunchItem | LaunchCombo | null): string | null {
    if (single) {
      if (single.kind === "item") addItem(single);
      else addCombo(single);
      return null;
    }
    if (/^\d+$/.test(term)) return `Código ${term} não existe ou está fora dos pedidos.`;
    return "Mais de um item encontrado: toque no certo (ou digite o código).";
  }

  async function send() {
    if (sending || !target || !lines.length || !uid) return;
    const bad = lines.find((l) => lineProblem(l, index));
    if (bad) {
      setSendErr(`${bad.name}: ${lineProblem(bad, index)}`);
      setEditing({ key: bad.key, justAdded: false });
      return;
    }
    if (!me.name) {
      setAskName(true);
      return;
    }
    if (open === null && target.table === null) {
      setSendErr("Comanda nova: informe a mesa (ex.: 1001,5).");
      setShowComanda(false);
      editTarget();
      return;
    }
    setSending(true);
    setSendErr("");
    try {
      const result = await launchOrder({ number: target.number, table: target.table, lines, waiterName: me.name, sectorOrder: config.sectors });
      setSent({ number: target.number, table: result.table, totalCents: total, printJobIds: result.printJobIds });
      resetAll();
    } catch (e) {
      console.error("Erro ao lançar o pedido:", e);
      setSendErr(sendError(e));
    } finally {
      setSending(false);
    }
  }

  // Ctrl+Enter envia de qualquer lugar da tela
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        sendRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tableNote = (() => {
    if (!target) return null;
    if (open === undefined) return <span className="text-primary-gold/45">procurando…</span>;
    if (open === null)
      return target.table === null ? (
        <span className="font-semibold text-orange-300">nova · falta a mesa</span>
      ) : (
        <span className="text-primary-gold/80">
          nova · mesa <strong>{target.table}</strong>
        </span>
      );
    const table = target.table ?? open.table;
    return (
      <span className="text-primary-gold/80">
        mesa <strong>{table}</strong>
        {target.table !== null && target.table !== open.table && <span className="text-sky-300"> (era {open.table})</span>}
        <span className="text-primary-gold/50"> · já tem {formatBRL(open.totalCents)}</span>
      </span>
    );
  })();

  const comandaList = (
    <div className="flex flex-col gap-3">
      <ComandaLines lines={lines} index={index} onEdit={(key) => setEditing({ key, justAdded: false })} />
      {lines.length > 0 && (
        <button
          type="button"
          onClick={() => (confirmClear ? (resetLines(), setConfirmClear(false)) : setConfirmClear(true))}
          className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 self-start rounded-lg px-3 text-xs transition-colors ${
            confirmClear ? "bg-invalid-color/15 text-invalid-color" : "text-primary-gold/40 hover:text-invalid-color"
          }`}
        >
          <LuTrash2 size={13} /> {confirmClear ? `Confirmar: limpar os ${count} itens` : "Limpar a comanda"}
        </button>
      )}
    </div>
  );
  function resetLines() {
    setLines([]);
    setEditing(null);
    setToast(null);
  }

  const sendButton = (full?: boolean) => (
    <button
      type="button"
      onClick={send}
      disabled={sending || !lines.length}
      className={`flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50 ${full ? "w-full" : ""}`}
    >
      <LuSend size={17} /> {sending ? "Enviando…" : full ? `Enviar · ${formatBRL(total)}` : "Enviar"}
      <span className="hidden text-xs font-normal opacity-60 lg:inline">Ctrl+Enter</span>
    </button>
  );

  return (
    <section className="flex h-full w-full flex-col overflow-y-auto px-3 pt-2 sm:px-6">
      <div className="admin-top flex flex-col gap-2 pb-3">
        <div className="flex w-full items-center justify-center gap-2">
          <LuSmartphone size={26} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-2xl font-semibold text-primary-gold sm:text-3xl">Lançar pedidos</h1>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 pb-4">
        {(editingTarget || !target) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-400/30 bg-sky-400/[0.07] px-3.5 py-2.5 text-[13px] leading-relaxed text-sky-100/90">
            <LuGraduationCap size={17} className="mt-0.5 shrink-0 text-sky-300" />
            <span>
              <strong className="text-sky-200">Treino.</strong> Sai na impressora marcado como TESTE e não conta em nada. Os pedidos de verdade continuam no Catedral.
            </span>
          </div>
        )}

        {sent && <SentStatus sent={sent} onClose={() => setSent(null)} />}

        {catalogFailed && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
            Não deu para ler o cardápio de vendas.
            <button type="button" onClick={loadCatalog} className="cursor-pointer underline">
              Tentar de novo
            </button>
          </div>
        )}

        {/* 1. Comanda e mesa */}
        {editingTarget || !target ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitComanda();
            }}
            className="mx-auto flex w-full max-w-xl flex-col gap-1.5"
          >
            <label htmlFor="lancar-comanda" className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
              Comanda,mesa
            </label>
            <div className="flex gap-2">
              <input
                id="lancar-comanda"
                ref={comandaInput}
                value={comandaText}
                onChange={(e) => {
                  setComandaText(e.target.value);
                  setComandaError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && target) {
                    e.preventDefault();
                    setEditingTarget(false);
                    later(() => searchInput.current?.focus());
                  }
                }}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="go"
                placeholder="1001,5"
                disabled={sending}
                className="h-14 min-w-0 flex-1 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 font-mono text-2xl font-semibold tracking-wide text-primary-gold outline-none placeholder:text-primary-gold/25 focus:border-primary-gold"
              />
              <button
                type="submit"
                disabled={sending}
                className="h-14 shrink-0 cursor-pointer rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
              >
                OK
              </button>
            </div>
            {comandaError ? (
              <span className="text-xs text-orange-300">{comandaError}</span>
            ) : (
              <span className="text-xs text-primary-gold/40">Comanda nova precisa da mesa. Depois, só a comanda já usa a última mesa.</span>
            )}
            {catalog && index.size === 0 && (
              <div className="mt-2 rounded-xl border border-dashed border-primary-gold/25 px-3 py-2.5 text-xs leading-relaxed text-primary-gold/60">
                Nenhum item pronto para lançar. Os itens aparecem aqui quando ganham código, preço e impressora no cardápio de vendas
                {can("pedidos.cardapio") && (
                  <>
                    {" "}
                    (
                    <Link href="/pedidos?aba=vendas" className="text-primary-gold underline">
                      abrir Pedidos
                    </Link>
                    )
                  </>
                )}
                .
              </div>
            )}
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/60 px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-primary-gold">{target.number}</span>
                  <span className="rounded bg-sky-400/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-widest text-sky-300">treino</span>
                </span>
                <span className="truncate text-xs">{tableNote}</span>
              </span>
              {open && open.orderCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLaunched((v) => !v)}
                  aria-expanded={showLaunched}
                  className="flex h-10 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs text-primary-gold/60 hover:text-primary-gold"
                >
                  <LuReceiptText size={14} /> Lançado <LuChevronDown size={13} className={`transition-transform ${showLaunched ? "rotate-180" : ""}`} />
                </button>
              )}
              <button
                type="button"
                onClick={editTarget}
                className="flex h-10 cursor-pointer items-center gap-1 rounded-lg border border-primary-gold/20 px-3 text-xs font-semibold text-primary-gold/75 hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <LuPencil size={12} /> Trocar
              </button>
            </div>
            {showLaunched && open && <LaunchedList comandaId={open.id} />}
          </div>
        )}

        {/* 2. Cardápio + comanda (lado a lado no computador) */}
        {target && !editingTarget && (
          <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <MenuBrowser
              ref={searchInput}
              menu={menu}
              counts={counts}
              onAddItem={addItem}
              onAddCombo={(c) => addCombo(c)}
              onSubmitSearch={submitSearch}
              onEscape={editTarget}
              disabled={sending}
            />
            <aside className="hidden lg:block">
              <div className="sticky top-2 flex max-h-[calc(100dvh-1rem)] flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-widest text-primary-gold/70">Comanda {target.number}</h2>
                  <span className="text-xs text-primary-gold/50">
                    {count} {count === 1 ? "item" : "itens"}
                  </span>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">{comandaList}</div>
                {sendErr && <p className="rounded-lg border border-invalid-color/30 bg-invalid-color/10 px-3 py-2 text-xs text-invalid-color">{sendErr}</p>}
                {sendButton(true)}
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Celular: a comanda fica no pé, sempre à mão */}
      {target && !editingTarget && (
        <div className="sticky bottom-0 z-30 -mx-3 mt-auto border-t border-primary-gold/15 bg-secondary-black/95 px-3 pt-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
          {toast && (
            <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-primary-gold/10 px-3 py-2 text-[13px] text-primary-gold/90">
              <span className="min-w-0 flex-1 truncate">✓ {toast.text}</span>
              <button type="button" onClick={() => (setEditing({ key: toast.key, justAdded: false }), setToast(null))} className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-xs font-semibold text-primary-gold underline-offset-2 hover:underline">
                Detalhes
              </button>
              <button type="button" onClick={() => (setLines(toast.before), setToast(null))} className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-xs text-primary-gold/60 hover:text-primary-gold">
                Desfazer
              </button>
            </div>
          )}
          {sendErr && !showComanda && <p className="mb-2 rounded-lg bg-invalid-color/10 px-3 py-1.5 text-xs text-invalid-color">{sendErr}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowComanda(true)}
              disabled={!lines.length}
              className="flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-primary-gold/25 px-3 text-left disabled:cursor-default disabled:opacity-60"
            >
              <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-primary-gold/15 px-1.5 text-sm font-bold text-primary-gold tabular-nums">{count}</span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="text-[11px] text-primary-gold/55">{lines.length ? "Ver comanda" : "Comanda vazia"}</span>
                <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(total)}</span>
              </span>
              {lines.length > 0 && <LuChevronUp size={16} className="ml-auto shrink-0 text-primary-gold/45" />}
            </button>
            {sendButton()}
          </div>
        </div>
      )}

      {/* Toast no computador */}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-2 rounded-xl border border-primary-gold/25 bg-[#17130f] px-4 py-2.5 text-sm text-primary-gold/90 shadow-lg lg:flex">
          ✓ {toast.text}
          <button type="button" onClick={() => (setEditing({ key: toast.key, justAdded: false }), setToast(null))} className="cursor-pointer px-1 text-xs font-semibold text-primary-gold hover:underline">
            Detalhes
          </button>
          <button type="button" onClick={() => (setLines(toast.before), setToast(null))} className="cursor-pointer px-1 text-xs text-primary-gold/60 hover:text-primary-gold">
            Desfazer
          </button>
        </div>
      )}

      {/* ── Gavetas ── */}
      {showComanda && target && !editingLine && (
        <BottomSheet
          tall
          title={`Comanda ${target.number}`}
          subtitle={
            <>
              {tableNote} · {count} {count === 1 ? "item" : "itens"}
            </>
          }
          onClose={() => setShowComanda(false)}
          footer={
            <div className="flex flex-col gap-2">
              {sendErr && <p className="rounded-lg bg-invalid-color/10 px-3 py-1.5 text-xs text-invalid-color">{sendErr}</p>}
              {sendButton(true)}
            </div>
          }
        >
          {comandaList}
        </BottomSheet>
      )}

      {editingLine && (
        <LineEditor
          line={editingLine}
          index={index}
          justAdded={editing?.justAdded}
          onChange={(l) => setLines((ls) => ls.map((x) => (x.key === l.key ? l : x)))}
          onRemove={() => {
            setLines((ls) => ls.filter((x) => x.key !== editingLine.key));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {picker && (
        <BottomSheet title={picker.name} subtitle={`Código ${picker.code} · ${formatBRL(picker.priceCents)}`} onClose={() => setPicker(null)} autoFocus="[data-combo-picker]">
          <ComboPicker
            combo={picker}
            onConfirm={(picks) => {
              const combo = picker;
              setPicker(null);
              addCombo(combo, picks);
            }}
            onCancel={() => setPicker(null)}
          />
        </BottomSheet>
      )}

      {askName && uid && (
        <BottomSheet title="Nome na comanda" subtitle="Sai impresso como o garçom que lançou. Dá para trocar depois no menu lateral." onClose={() => setAskName(false)} autoFocus="input">
          <AdminNameEditor
            initial=""
            label="Nome na comanda"
            onSave={async (name) => {
              await AdminRepository.setName(uid, name);
              addAlert(`Nome salvo: ${name}. Agora é só enviar.`);
            }}
            onClose={() => setAskName(false)}
          />
        </BottomSheet>
      )}
    </section>
  );
}
