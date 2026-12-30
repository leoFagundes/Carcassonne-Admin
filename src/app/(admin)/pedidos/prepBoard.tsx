"use client";

/**
 * Tela de preparo (Ao vivo → Preparo): os envios do dia como comandas, para um
 * tablet no bar ou na cozinha. Cor pelo tempo (verde, amarelo, vermelho, minutos
 * em Regras), filtro por setor, mais antigos ou mais novos primeiro, tela cheia.
 * Pronto, prioridade e itens riscados valem em todos os aparelhos (documento do
 * dia em `preparo/`), sem fechar nem mudar a comanda; "Desfazer" e a lista de
 * Prontos trazem de volta. Conta fechada sai da fila sozinha. Pelas Regras: totais do que falta, tamanho da letra
 * e som de pedido novo. O aparelho guarda só o setor, a ordem e se a tela
 * estava aberta. Esc sai.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowDownUp, LuArrowRight, LuBan, LuCheck, LuChefHat, LuFlag, LuHistory, LuMaximize, LuMinimize, LuTriangleAlert, LuUndo2, LuVolume2, LuVolumeX, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import BottomSheet from "../lancar/bottomSheet";
import { LayerContext, useLayerKeys, useNewLayer } from "../lancar/layers";
import { useAlert } from "@/contexts/alertProvider";
import { PREP_FONTS, type ClosingRules } from "@/pedidos/closingRules";
import { idleLabel } from "@/pedidos/idle";
import type { ComandaOrder } from "@/pedidos/orders";
import {
  avgPrepMinutes,
  cardProgress,
  itemKey,
  prepCards,
  prepLevel,
  prepTotals,
  sortCards,
  tableQueue,
  type CheckedMap,
  type PrepCard,
  type PrepLevel,
  type PrepOrder,
  type PrepState,
} from "@/pedidos/preparo";
import { workdayDate } from "@/pedidos/workday";
import type { subscribeOpenComandas, subscribeOrdersSince } from "@/services/repositories/ComandaRepository";
import type { setPrepMarks, subscribePrepState } from "@/services/repositories/PreparoRepository";
import LoadingSkeleton from "./loadingSkeleton";
import { playPrepSound, readMutedHere, unlockPrepSound, watchPrepSound, writeMutedHere } from "./prepSound";

const SECTOR_KEY = "preparo-setor";
const ORDER_KEY = "preparo-ordem";
/** Até quanto tempo depois de enviado o cartão fica marcado "Novo". */
const NEW_MS = 60_000;
/** Quanto tempo o cartão fica marcado "Alterado" depois de um cancelamento. */
const ALTERED_MS = 10 * 60_000;
/** Pedido novo com até essa idade toca o som (cartão antigo que volta não toca). */
const SOUND_MAX_AGE_MS = 2 * 60_000;
const EMPTY: PrepState = { done: {}, priority: {}, checked: {}, canceled: {} };

const LOOK: Record<PrepLevel, { border: string; line: string; chip: string; dot: string; label: string }> = {
  ok: { border: "border-primary-gold/10", line: "bg-emerald-400/50", chip: "bg-emerald-400/10 text-emerald-200/90", dot: "bg-emerald-400", label: "no tempo" },
  atencao: { border: "border-amber-300/25", line: "bg-amber-300/70", chip: "bg-amber-300/10 text-amber-100", dot: "bg-amber-300", label: "atenção" },
  atrasado: { border: "border-red-400/35", line: "bg-red-400/80", chip: "bg-red-400/15 text-red-100", dot: "bg-red-400", label: "atrasado" },
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const elapsed = (ms: number, now: number) => {
  const min = Math.max(0, Math.floor((now - ms) / 60_000));
  return min < 1 ? "agora" : idleLabel(min);
};

/** O que a tela usa do banco (a página passa o de verdade). */
export type PrepServices = {
  subscribeOrdersSince: typeof subscribeOrdersSince;
  /** Mesa de agora de cada comanda (comanda que mudou de mesa depois do envio). */
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribePrepState: typeof subscribePrepState;
  setPrepMarks: typeof setPrepMarks;
};

type Props = {
  sectors: string[];
  rule: ClosingRules["preparo"];
  services: PrepServices;
  onClose: () => void;
};

export default function PrepBoard({ sectors, rule, services, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const layer = useNewLayer();
  const [showDone, setShowDone] = useState(false);
  useLayerKeys(layer, box, () => (showDone ? setShowDone(false) : onClose()));
  useBackToClose(true, onClose, { esc: false });
  const { addAlert } = useAlert();

  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [online, setOnline] = useState(true);
  const [failed, setFailed] = useState(false);
  const [shared, setShared] = useState<PrepState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [sector, setSectorState] = useState<string | null>(null);
  const [order, setOrderState] = useState<PrepOrder>("antigos");
  const [undo, setUndo] = useState<{ keys: string[]; label: string; prio?: { id: string; at: number } } | null>(null);
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  /** Silenciado só neste aparelho (a regra continua valendo nos outros). */
  const [mutedHere, setMutedHere] = useState(false);
  useEffect(() => setMutedHere(readMutedHere("preparo")), []);
  const mutedRef = useRef(false);
  mutedRef.current = mutedHere;
  const toggleMute = () => {
    const next = !mutedHere;
    setMutedHere(next);
    writeMutedHere("preparo", next);
    if (!next) void unlockPrepSound().then(() => playPrepSound(rule.sound));
  };

  // Preferências deste aparelho (os prontos agora são de todos: limpa os antigos guardados aqui)
  useEffect(() => {
    const saved = localStorage.getItem(SECTOR_KEY);
    if (saved) setSectorState(saved);
    if (localStorage.getItem(ORDER_KEY) === "novos") setOrderState("novos");
    for (const k of ["preparo-prontos", "preparo-prioridade", "preparo-itens"]) localStorage.removeItem(k);
  }, []);
  const setSector = (s: string | null) => {
    setSectorState(s);
    if (s) localStorage.setItem(SECTOR_KEY, s);
    else localStorage.removeItem(SECTOR_KEY);
  };
  const setOrder = (o: PrepOrder) => {
    setOrderState(o);
    localStorage.setItem(ORDER_KEY, o);
  };

  // Envios do dia: desde 30 h atrás, recalculado a cada virada (o dia de trabalho filtra embaixo)
  const today = workdayDate(now);
  const since = useMemo(() => (today ? Date.now() - 30 * 3_600_000 : 0), [today]);
  const { subscribeOrdersSince: subOrders, subscribePrepState: subState, setPrepMarks: writeMarks } = services;
  useEffect(
    () =>
      subOrders(
        since,
        (list, cached) => {
          setOrders(list);
          setFromCache(cached);
          setFailed(false);
        },
        (e) => {
          console.error("Erro ao ler os pedidos (preparo):", e);
          setFailed(true);
        },
      ),
    [subOrders, since],
  );
  // Prontos, prioridades e riscados do dia (todos os aparelhos)
  useEffect(
    () =>
      subState(today, setShared, (e) => {
        console.error("Erro ao ler os prontos (preparo):", e);
        setFailed(true);
      }),
    [subState, today],
  );
  const { done, priority, checked, canceled } = shared ?? EMPTY;
  const subOpen = services.subscribeOpenComandas;
  // null = ainda não chegou (não dá para saber o que já fechou)
  const [openTables, setOpenTables] = useState<Record<string, number> | null>(null);
  useEffect(
    () =>
      subOpen(
        (list) => setOpenTables(Object.fromEntries(list.map((c) => [c.id, c.table]))),
        (e) => console.error("Erro ao ler as mesas das comandas (preparo):", e),
      ),
    [subOpen],
  );
  const mark = (field: "done" | "priority" | "checked", marks: Record<string, number | null>) =>
    writeMarks(today, field, marks).catch((e) => {
      console.error("Erro ao gravar (preparo):", e);
      addAlert("Não deu para gravar na tela de preparo. Confira a internet.", { tone: "error" });
    });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  // Cartão de menos de um minuto: "Novo" (entra com animação)
  const isNew = (createdAt: number) => now - createdAt < NEW_MS;
  useEffect(() => box.current?.focus(), []);

  // A tela do tablet não apaga sozinha enquanto o painel está aberto
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } }).wakeLock;
    if (!wl) return;
    let lock: Sentinel | null = null;
    let alive = true;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      wl.request("screen").then(
        (l) => (alive ? (lock = l) : void l.release()),
        () => {},
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);

  // Tela cheia (o navegador sai dela com Esc sozinho)
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void box.current?.requestFullscreen().catch(() => {});
  };

  // Som: o navegador só libera depois de um toque na tela
  useEffect(() => {
    if (rule.sound === "nenhum") return setSoundBlocked(false);
    const stop = watchPrepSound(setSoundBlocked);
    void unlockPrepSound();
    const el = box.current;
    const tap = () => void unlockPrepSound();
    el?.addEventListener("pointerdown", tap);
    el?.addEventListener("keydown", tap);
    return () => {
      stop();
      el?.removeEventListener("pointerdown", tap);
      el?.removeEventListener("keydown", tap);
    };
  }, [rule.sound]);

  const ofToday = useMemo(() => (orders ?? []).filter((o) => o.createdAt !== null && workdayDate(o.createdAt) === today), [orders, today]);
  // Setor guardado que não existe mais: volta para Todos
  const activeSector = sector && sectors.some((s) => s.toLowerCase() === sector.toLowerCase()) ? sector : null;
  const cards = useMemo(
    () => {
      if (!shared) return [];
      const list = prepCards(ofToday, { sectorOrder: sectors, sector: activeSector, done, canceledComandas: canceled, currentTables: openTables ?? {}, hideClosed: openTables !== null });
      // Comanda cancelada vai para o topo, junto das priorizadas: a cozinha precisa ver
      const first: Record<string, number> = { ...priority };
      for (const c of list) if (c.comandaCanceled) first[c.orderId] = 0;
      return sortCards(list, order, first);
    },
    [shared, ofToday, sectors, activeSector, done, canceled, openTables, order, priority],
  );
  const queue = useMemo(() => tableQueue(cards), [cards]);
  const totals = useMemo(() => (rule.totals ? prepTotals(cards, checked) : []), [rule.totals, cards, checked]);
  const counts = useMemo(() => {
    const c = { ok: 0, atencao: 0, atrasado: 0 } as Record<PrepLevel, number>;
    for (const k of cards) if (!k.comandaCanceled) c[prepLevel(k.createdAt, now, rule)]++;
    return c;
  }, [cards, now, rule]);
  // Prontos de hoje (para trazer de volta), o mais recente primeiro
  const doneList = useMemo(() => {
    const all = prepCards(ofToday, { sectorOrder: sectors, sector: null, done: {}, currentTables: openTables ?? {} });
    return all
      .flatMap((c) => c.sectors.filter((s) => s.doneKey in done).map((s) => ({ card: c, sector: s.sector, key: s.doneKey, at: done[s.doneKey], closed: openTables !== null && !(c.comandaId in openTables) })))
      .sort((a, b) => b.at - a.at);
  }, [ofToday, sectors, done, openTables]);
  const avg = useMemo(() => avgPrepMinutes(doneList.map((d) => ({ createdAt: d.card.createdAt, at: d.at }))), [doneList]);

  // Pedido novo na tela: toca o som escolhido (trocar de setor ou voltar um pronto não toca)
  const seen = useRef<{ sector: string | null; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!shared || orders === null) return;
    // Cada aviso tem uma chave e uma hora: pedido novo, item cancelado, comanda cancelada
    const events = cards.flatMap((c) => [
      { id: c.orderId, at: c.createdAt },
      ...(c.changedAt !== null ? [{ id: `x:${c.orderId}:${c.changedAt}`, at: c.changedAt }] : []),
      ...(c.comandaCanceled ? [{ id: `c:${c.orderId}`, at: c.comandaCanceled.at }] : []),
    ]);
    const ids = new Set(events.map((e) => e.id));
    const prev = seen.current;
    seen.current = { sector: activeSector, ids: new Set([...(prev?.sector === activeSector ? prev.ids : []), ...ids]) };
    if (!prev || prev.sector !== activeSector) return;
    const t = Date.now();
    if (events.some((e) => !prev.ids.has(e.id) && t - e.at < SOUND_MAX_AGE_MS) && !mutedRef.current) playPrepSound(rule.sound);
  }, [cards, shared, orders, activeSector, rule.sound]);

  const markDone = (card: PrepCard) => {
    const keys = card.sectors.map((s) => s.doneKey);
    const t = Date.now();
    const next = { ...done, ...Object.fromEntries(keys.map((k) => [k, t])) };
    void mark("done", Object.fromEntries(keys.map((k) => [k, t])));
    // Prioridade vale até o envio ficar pronto em todos os setores
    const prio = priority[card.orderId];
    const gone = prio !== undefined && !prepCards(ofToday.filter((o) => o.id === card.orderId), { sectorOrder: sectors, sector: null, done: next }).length;
    if (gone) void mark("priority", { [card.orderId]: null });
    setUndo({ keys, prio: gone ? { id: card.orderId, at: prio } : undefined, label: card.comandaCanceled
        ? `Comanda ${card.number} tirada da tela`
        : `Comanda ${card.number}${card.sectors.length === 1 && !activeSector ? ` (${card.sectors[0].sector})` : ""} pronta`,
    });
  };
  const restore = (keys: string[]) => void mark("done", Object.fromEntries(keys.map((k) => [k, null])));
  const togglePriority = (id: string) => void mark("priority", { [id]: id in priority ? null : Date.now() });
  const toggleItem = (key: string) => void mark("checked", { [key]: key in checked ? null : Date.now() });
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(t);
  }, [undo]);

  const tabs: (string | null)[] = [null, ...sectors];
  const status = failed ? "erro" : !online || fromCache ? "espera" : "ok";
  const zoom = PREP_FONTS.find((f) => f.id === rule.fontSize)?.zoom ?? 1;
  const ctl = "flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/15 px-3 text-sm font-medium text-primary-gold/75 transition-colors hover:border-primary-gold/40 hover:text-primary-gold";
  const iconBtn = "h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/15 text-primary-gold/75 transition-colors hover:border-primary-gold/40 hover:text-primary-gold";
  const closeBtn = (cls: string) => (
    <button type="button" onClick={onClose} aria-label="Sair da tela de preparo" title="Sair (Esc)" className={`${cls} ${iconBtn}`}>
      <LuX size={18} />
    </button>
  );

  return (
    <LayerContext.Provider value={layer}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Tela de preparo" tabIndex={-1} className="fixed inset-0 z-[70] flex flex-col bg-primary-black text-primary-gold outline-none">
        {/* Barra de cima */}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-primary-gold/10 bg-secondary-black/70 px-3 py-2.5 sm:px-5">
          <div className="flex w-full items-center gap-3 sm:w-auto">
            <LuChefHat size={20} className="text-primary-gold/70" aria-hidden />
            <h2 className="text-lg font-semibold leading-none text-primary-gold">Preparo</h2>
            <span className="font-mono text-sm text-primary-gold/45 tabular-nums">{clock(now)}</span>
            <span
              role="status"
              className={`flex items-center gap-1.5 text-xs font-medium ${status === "ok" ? "text-emerald-300/80" : status === "espera" ? "text-amber-200/80" : "text-red-300/85"}`}
              title={status === "ok" ? "Os pedidos chegam sozinhos" : status === "espera" ? "Sem resposta do servidor: confira a internet" : "Não deu para ler os pedidos"}
            >
              <span className="relative flex h-2 w-2">
                {status === "ok" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/60" />}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${status === "ok" ? "bg-emerald-400" : status === "espera" ? "bg-amber-300" : "bg-red-400"}`} />
              </span>
              {status === "ok" ? "Ao vivo" : status === "espera" ? "Reconectando…" : "Sem conexão"}
            </span>
            {closeBtn("ml-auto flex sm:hidden")}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-primary-gold/60" aria-live="polite">
            <span>
              <strong className="font-semibold text-primary-gold/90">{cards.length}</strong> na fila
            </span>
            {counts.atencao > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />
                {counts.atencao} em atenção
              </span>
            )}
            {counts.atrasado > 0 && (
              <span className="flex items-center gap-1.5 text-red-200/85">
                <span className="h-1.5 w-1.5 rounded-full bg-red-400" aria-hidden />
                {counts.atrasado} atrasado{counts.atrasado === 1 ? "" : "s"}
              </span>
            )}
            {avg !== null && <span title="Média de hoje, do envio ao Pronto">média {avg < 1 ? "menos de 1 min" : idleLabel(avg)}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {rule.sound !== "nenhum" && !(soundBlocked && !mutedHere) && (
              <button
                type="button"
                aria-pressed={mutedHere}
                onClick={toggleMute}
                title={mutedHere ? "Sem som neste aparelho. Toque para voltar a tocar quando chega pedido." : "Toca quando chega pedido. Toque para silenciar só neste aparelho."}
                className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
                  mutedHere ? "border-orange-300/40 text-orange-200 hover:border-orange-300/70" : "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
                }`}
              >
                {mutedHere ? <LuVolumeX size={15} aria-hidden /> : <LuVolume2 size={15} aria-hidden />}
                {mutedHere ? "Mudo aqui" : "Som"}
              </button>
            )}
            {soundBlocked && !mutedHere && (
              <button
                type="button"
                onClick={() => void unlockPrepSound()}
                className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 text-sm font-medium text-amber-100 hover:bg-amber-300/15"
              >
                <LuVolume2 size={15} aria-hidden /> Toque para ligar o som
              </button>
            )}
            <div role="radiogroup" aria-label="Setor" className="flex max-w-full overflow-x-auto rounded-lg border border-primary-gold/15 bg-primary-black/40 p-0.5">
              {tabs.map((s) => {
                const on = (s?.toLowerCase() ?? null) === (activeSector?.toLowerCase() ?? null);
                return (
                  <button
                    key={s ?? "todos"}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSector(s)}
                    className={`h-9 shrink-0 cursor-pointer rounded-md px-3 text-sm font-medium transition-colors ${on ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/55 hover:text-primary-gold/85"}`}
                  >
                    {s ?? "Todos"}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setOrder(order === "antigos" ? "novos" : "antigos")} title="Trocar a ordem" className={ctl}>
              <LuArrowDownUp size={15} aria-hidden />
              <span className="sm:hidden">{order === "antigos" ? "Antigos" : "Novos"} primeiro</span>
              <span className="hidden sm:inline">{order === "antigos" ? "Mais antigos primeiro" : "Mais novos primeiro"}</span>
            </button>
            <button type="button" onClick={() => setShowDone(true)} className={ctl}>
              <LuHistory size={15} aria-hidden /> Prontos{doneList.length ? ` (${doneList.length})` : ""}
            </button>
            {canFull && (
              <button type="button" onClick={toggleFull} aria-label={full ? "Sair da tela cheia" : "Tela cheia"} title={full ? "Sair da tela cheia" : "Tela cheia"} className={`flex ${iconBtn}`}>
                {full ? <LuMinimize size={17} /> : <LuMaximize size={17} />}
              </button>
            )}
            {closeBtn("hidden sm:flex")}
          </div>
        </header>

        {/* Cartões (e os totais, se ligados nas Regras) */}
        <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
          <div style={{ zoom }} className="flex flex-col gap-4 lg:flex-row lg:items-start">
            {rule.totals && cards.length > 0 && (
              <aside aria-label="Falta fazer" className="rounded-2xl border border-primary-gold/10 bg-secondary-black/60 p-3 lg:sticky lg:top-0 lg:order-last lg:w-60 lg:shrink-0">
                <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-gold/50">Falta fazer{activeSector ? ` · ${activeSector}` : ""}</h3>
                {totals.length ? (
                  <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-1">
                    {totals.map((t) => (
                      <li key={t.name} className="flex items-baseline gap-2 rounded-lg bg-primary-black/40 px-2.5 py-1 lg:bg-transparent lg:px-0 lg:py-0.5">
                        <span className="w-8 shrink-0 text-right font-mono text-sm font-semibold text-primary-gold tabular-nums">{t.qty}x</span>
                        <span className="text-sm text-[#efe8d8] [overflow-wrap:anywhere]">{t.name}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-primary-gold/50">Tudo riscado.</p>
                )}
              </aside>
            )}
            <div className="min-w-0 flex-1">
              {failed ? (
                <p className="mx-auto mt-16 max-w-md text-center text-sm text-red-200/80">Não deu para ler os pedidos. Confira a internet; a tela tenta de novo sozinha.</p>
              ) : orders === null || shared === null ? (
                <LoadingSkeleton kind="cartoes" count={6} label="Carregando os pedidos…" />
              ) : cards.length === 0 ? (
                <div className="mx-auto mt-24 flex max-w-sm flex-col items-center gap-3 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/20 text-emerald-300/80">
                    <LuCheck size={26} />
                  </span>
                  <p className="text-base font-medium text-primary-gold/85">Nada para preparar{activeSector ? ` no ${activeSector}` : ""}</p>
                  <p className="text-sm text-primary-gold/45">Os pedidos aparecem aqui assim que o garçom envia.</p>
                </div>
              ) : (
                <ul className="grid items-start gap-3 sm:gap-4 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
                  {cards.map((c) => (
                    <Ticket
                      key={c.orderId}
                      card={c}
                      now={now}
                      level={prepLevel(c.createdAt, now, rule)}
                      showSector={!activeSector}
                      fresh={isNew(c.createdAt)}
                      altered={c.changedAt !== null && now - c.changedAt < ALTERED_MS}
                      queue={queue[c.orderId]}
                      prioritized={c.orderId in priority}
                      checked={checked}
                      onToggleItem={toggleItem}
                      onPriority={() => togglePriority(c.orderId)}
                      onDone={() => markDone(c)}
                    />
                  ))}
                </ul>
              )}
            </div>
          </div>
        </main>

        {undo && (
          <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-[71] flex justify-center px-3">
            <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-primary-gold/15 bg-secondary-black px-4 py-2.5 text-sm text-primary-gold/85 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
              <LuCheck size={16} className="text-emerald-300/80" aria-hidden />
              {undo.label}
              <button
                type="button"
                onClick={() => {
                  restore(undo.keys);
                  if (undo.prio) void mark("priority", { [undo.prio.id]: undo.prio.at });
                  setUndo(null);
                }}
                className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium text-primary-gold hover:bg-primary-gold/10"
              >
                <LuUndo2 size={14} aria-hidden /> Desfazer
              </button>
            </div>
          </div>
        )}

        {showDone && (
          <BottomSheet
            title="Prontos de hoje"
            subtitle={
              avg !== null
                ? `Média de hoje: ${avg < 1 ? "menos de 1 min" : idleLabel(avg)} do envio ao Pronto. Voltar para a fila põe o cartão de novo na tela, em todos os aparelhos.`
                : "Voltar para a fila põe o cartão de novo na tela, em todos os aparelhos."
            }
            onClose={() => setShowDone(false)}
          >
            {doneList.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-primary-gold/55">Nenhum pronto ainda.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-primary-gold/10 px-4 py-2">
                {doneList.slice(0, 80).map((d) => (
                  <li key={d.key} className="flex items-center gap-3 py-2.5">
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="text-sm font-semibold text-primary-gold">
                        Comanda {d.card.number} · mesa {d.card.table}
                      </span>
                      <span className="text-xs text-primary-gold/60">
                        {d.sector} · pedido às {clock(d.card.createdAt)} · pronto às {clock(d.at)} ({elapsed(d.card.createdAt, d.at)})
                      </span>
                    </span>
                    {d.closed ? (
                      <span className="shrink-0 text-xs text-primary-gold/60">conta fechada</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => restore([d.key])}
                        className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-primary-gold/20 px-2.5 text-xs font-medium text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
                      >
                        <LuUndo2 size={13} aria-hidden /> Voltar para a fila
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </BottomSheet>
        )}
      </div>
    </LayerContext.Provider>
  );
}

/** Um cartão: a comanda do envio, escura como o resto do painel; a cor fica no tempo e numa linha fina no topo. */
function Ticket({
  card,
  now,
  level,
  showSector,
  fresh,
  altered,
  queue,
  prioritized,
  checked,
  onToggleItem,
  onPriority,
  onDone,
}: {
  card: PrepCard;
  now: number;
  level: PrepLevel;
  showSector: boolean;
  fresh: boolean;
  /** Item cancelado há pouco: a cozinha precisa ver. */
  altered: boolean;
  /** Outros envios da mesma mesa na fila. */
  queue?: { pos: number; total: number };
  prioritized: boolean;
  checked: CheckedMap;
  onToggleItem: (key: string) => void;
  onPriority: () => void;
  onDone: () => void;
}) {
  const look = LOOK[level];
  const multi = card.sectors.length > 1 || showSector;
  const progress = cardProgress(card, checked);
  const allChecked = progress.total > 0 && progress.done === progress.total;
  const dead = card.comandaCanceled;
  const frame = dead
    ? "border-red-400/60 bg-[linear-gradient(180deg,rgba(248,113,113,0.10),rgba(248,113,113,0.02)_45%),#1a1a1a] ring-1 ring-red-400/30"
    : altered
    ? "border-orange-300/60 bg-secondary-black ring-1 ring-orange-300/30"
    : prioritized
      ? "border-primary-gold/55 bg-[linear-gradient(180deg,rgba(230,197,107,0.09),rgba(230,197,107,0.02)_40%),#1a1a1a] ring-1 ring-primary-gold/25"
      : `bg-secondary-black ${look.border}`;
  return (
    <li
      className={`relative flex flex-col overflow-hidden rounded-2xl border shadow-[0_6px_20px_rgba(0,0,0,0.35)] ${frame} ${fresh ? "animate-[prepIn_.45s_ease-out]" : ""}`}
      aria-label={`${dead ? "Comanda cancelada, não fazer. " : ""}${prioritized ? "Prioridade. " : ""}${altered ? "Alterado. " : ""}Comanda ${card.number}, mesa ${card.nowTable ?? card.table}, ${elapsed(card.createdAt, now)}, ${look.label}`}
    >
      <span className={`absolute inset-x-0 top-0 h-[3px] ${look.line}`} aria-hidden />

      {dead && (
        <div className="flex items-start gap-2 bg-red-500/90 px-4 py-2 text-white" role="note">
          <LuBan size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-sm font-bold uppercase tracking-wide">Comanda cancelada: não fazer</span>
            <span className="text-xs text-white/85">
              {dead.reason ? `${dead.reason} · ` : ""}às {clock(dead.at)}
            </span>
          </span>
        </div>
      )}

      {!dead && (prioritized || altered) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3.5 text-[10px] font-semibold uppercase tracking-[0.2em]">
          {prioritized && (
            <span className="flex items-center gap-1.5 text-primary-gold">
              <LuFlag size={12} className="fill-primary-gold" aria-hidden /> Prioridade
            </span>
          )}
          {altered && (
            <span className="flex items-center gap-1.5 rounded-full bg-orange-300/15 px-2 py-0.5 text-orange-200">
              <LuTriangleAlert size={12} aria-hidden /> Alterado: item cancelado
            </span>
          )}
        </div>
      )}

      {/* Comanda, mesa e tempo */}
      <div className={`flex items-start justify-between gap-3 px-4 pb-3 ${!dead && (prioritized || altered) ? "pt-2" : "pt-4"}`}>
        <div className="flex min-w-0 flex-col">
          <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-primary-gold/40">Comanda</span>
          <span className="font-mono text-[1.9rem] font-semibold leading-none text-primary-gold tabular-nums">{card.number}</span>
          <span className="mt-1.5 text-xs text-primary-gold/50">
            Mesa{" "}
            {card.nowTable !== null ? (
              <>
                <s className="text-primary-gold/40">{card.table}</s> <LuArrowRight size={11} className="inline" aria-label="agora" />{" "}
                <strong className="rounded bg-sky-300/15 px-1 font-semibold text-sky-100">{card.nowTable}</strong>
              </>
            ) : (
              <strong className="font-semibold text-primary-gold/85">{card.table}</strong>
            )}
            {card.waiterName ? ` · ${card.waiterName}` : ""}
          </span>
          {card.nowTable !== null && <span className="mt-1 text-[11px] text-sky-200/85">A comanda mudou de mesa</span>}
          {queue && (
            <span className="mt-1.5 self-start rounded-full border border-sky-300/25 bg-sky-300/[0.07] px-2 py-0.5 text-[11px] font-medium text-sky-200/90" title="Envios desta mesa que estão na fila">
              {queue.pos}º de {queue.total} envios da mesa
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${look.chip}`}>
            <span className="relative flex h-1.5 w-1.5">
              {level === "atrasado" && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${look.dot}`} />}
              <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${look.dot}`} />
            </span>
            {elapsed(card.createdAt, now)}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[11px] text-primary-gold/40">
            {fresh && <span className="rounded-full bg-primary-gold/15 px-1.5 py-px font-sans text-[10px] font-semibold uppercase tracking-wide text-primary-gold">Novo</span>}
            {clock(card.createdAt)}
          </span>
        </div>
      </div>

      {card.allCanceled && !dead && (
        <div className="mx-4 mb-2 rounded-lg border border-red-400/30 bg-red-400/10 px-2.5 py-1.5 text-center text-xs font-semibold text-red-200">Pedido cancelado: não fazer</div>
      )}

      {/* Itens (tocar risca o que já foi feito) */}
      <div className="flex flex-col gap-3 border-t border-dashed border-primary-gold/10 px-2.5 py-2.5">
        {card.sectors.map((s) => (
          <section key={s.sector} className="flex flex-col gap-0.5">
            {multi && (
              <h3 className="flex items-center gap-2 px-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-gold/45">
                {s.sector}
                <span className="h-px flex-1 bg-primary-gold/10" aria-hidden />
              </h3>
            )}
            <ul className="flex flex-col gap-0.5">
              {s.items.map((it, i) => {
                if (it.obs)
                  return (
                    <li key={i} className="mx-1.5 my-0.5 rounded-lg border border-amber-300/20 bg-amber-300/[0.07] px-2.5 py-1.5 text-sm font-medium text-amber-100/90">
                      {it.name}
                    </li>
                  );
                const key = itemKey(card.orderId, s, i);
                const off = it.canceled || !!dead;
                const made = !off && key in checked;
                const body = (
                  <>
                    <span className={`w-7 shrink-0 text-right font-mono text-base font-semibold tabular-nums ${off || made ? "text-primary-gold/25 line-through" : "text-primary-gold/55"}`}>{it.qty}x</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`text-[16px] font-medium [overflow-wrap:anywhere] ${off || made ? "text-primary-gold/30 line-through" : "text-[#efe8d8]"}`}>{it.name}</span>
                      {it.notes && <span className={`text-[13px] italic [overflow-wrap:anywhere] ${off || made ? "text-primary-gold/25" : "text-primary-gold/60"}`}>{it.notes}</span>}
                      {it.movedTo && !off && (
                        <span className="mt-0.5 flex items-center gap-1 self-start rounded bg-sky-300/10 px-1.5 py-0.5 text-[11px] font-semibold text-sky-100">
                          <LuArrowRight size={11} aria-hidden /> vai para a {it.movedTo}
                        </span>
                      )}
                      {it.canceled && !dead && <span className={`text-[11px] font-medium ${altered ? "text-orange-200" : "text-red-300/70"}`}>cancelado</span>}
                    </span>
                    {!off && (
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${made ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300" : "border-primary-gold/15 text-transparent group-hover:border-primary-gold/35"}`}
                        aria-hidden
                      >
                        <LuCheck size={12} />
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={i}>
                    {off ? (
                      <div className="flex gap-2.5 px-1.5 py-1 leading-snug">{body}</div>
                    ) : (
                      <button
                        type="button"
                        aria-pressed={made}
                        onClick={() => onToggleItem(key)}
                        title={made ? "Desmarcar" : "Marcar como feito"}
                        className="group flex w-full cursor-pointer gap-2.5 rounded-lg px-1.5 py-1 text-left leading-snug transition-colors hover:bg-primary-gold/[0.04] focus-visible:bg-primary-gold/[0.06] focus-visible:outline-none"
                      >
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-auto flex border-t border-primary-gold/10">
        {!dead && (
        <button
          type="button"
          onClick={onPriority}
          aria-pressed={prioritized}
          aria-label={prioritized ? "Tirar a prioridade" : "Priorizar"}
          title={prioritized ? "Tirar a prioridade" : "Priorizar: fica em primeiro até ficar pronta"}
          className={`flex h-12 w-14 shrink-0 cursor-pointer items-center justify-center border-r border-primary-gold/10 transition-colors focus-visible:bg-primary-gold/10 focus-visible:outline-none ${
            prioritized ? "text-primary-gold hover:bg-primary-gold/10" : "text-primary-gold/40 hover:bg-primary-gold/[0.06] hover:text-primary-gold/80"
          }`}
        >
          <LuFlag size={17} className={prioritized ? "fill-primary-gold" : ""} />
        </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className={`flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 text-sm font-semibold transition-colors focus-visible:outline-none ${
            dead
              ? "text-red-100 hover:bg-red-400/15 focus-visible:bg-red-400/15"
              : allChecked ? "bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/20 focus-visible:bg-emerald-400/25" : "text-emerald-200/85 hover:bg-emerald-400/10 hover:text-emerald-100 focus-visible:bg-emerald-400/10 active:bg-emerald-400/15"
          }`}
        >
          {dead ? (
            <>
              <LuX size={18} aria-hidden /> Tirar da tela
            </>
          ) : (
            <>
              <LuCheck size={18} aria-hidden /> Pronto
            </>
          )}
          {!dead && progress.total > 1 && progress.done > 0 && (
            <span className="font-mono text-xs font-medium tabular-nums opacity-70">
              {progress.done}/{progress.total}
            </span>
          )}
        </button>
      </div>
    </li>
  );
}
