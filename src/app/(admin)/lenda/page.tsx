"use client";

/**
 * A Lenda da Muralha: o livro do admin logado. Mostra só o que o servidor
 * mandou (o capítulo aberto e os já resolvidos), o cadeado do enigma, a
 * cerimônia do fim e, depois, a muralha inteira com o livro completo.
 */
import { useEffect, useRef, useState } from "react";
import { motion, useAnimate } from "framer-motion";
import { LuChevronDown, LuTrash2 } from "react-icons/lu";
import Ceremony from "@/components/lenda/ceremony";
import LetterGrid from "@/components/lenda/letterGrid";
import RichText from "@/components/lenda/richText";
import Scroll, { ScrollOrnament } from "@/components/lenda/scroll";
import { DURATION, EASE, formatDay, INK_GOLD, LendaFont, useMedia, useReducedMotionSafe } from "@/components/lenda/shared";
import Towers from "@/components/lenda/towers";
import Wall from "@/components/lenda/wall";
import WaxSeal from "@/components/lenda/waxSeal";
import { useAlert } from "@/contexts/alertProvider";
import { useConfirm } from "@/contexts/confirmProvider";
import { markLendaStarted, useLenda } from "@/contexts/lendaProvider";
import FragmentText from "@/components/lenda/fragmentText";
import ItemSketch from "@/components/lenda/itemSketch";
import { CHAPTER_COUNT, SPOT_CHAPTER, type ChapterView, type SealSpot, type LendaProgress, type LendaState, type WallStone } from "@/lenda/core";
import { usePermissions } from "@/permissions/PermissionsProvider";
import LendaRepository from "@/services/repositories/LendaRepository";
import { lendaApi } from "@/services/rentalApi";

const focusGold = "outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-gold";

const chapterTitle = (c: ChapterView) => `Capítulo ${c.n} · ${c.title}`;
const syncKey = (p: LendaProgress | null) => (p ? `${p.chapter}|${p.seals.join(",")}|${p.finishedAt ?? ""}` : "");

const ROMAN = ["I", "II", "III", "IV", "V"];

/** Minutos que faltam até `at` (relógio que anda de 20 em 20 s). */
function useMinutesUntil(at: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(t);
  }, [at]);
  return at === null ? null : Math.max(1, Math.ceil((at - now) / 60_000));
}

/** Dicas do capítulo aberto: aparecem com o tempo, como tinta que vai surgindo. */
function Hints({ hints, nextHintAt }: { hints: string[]; nextHintAt: number | null }) {
  const reduce = useReducedMotionSafe();
  const minutes = useMinutesUntil(nextHintAt);
  if (hints.length === 0 && minutes === null) return null;
  return (
    <div className="mt-7 flex flex-col gap-3">
      {hints.map((h, i) => (
        <motion.p
          key={i}
          className="flex gap-3 text-[14px] leading-relaxed sm:text-[15px]"
          initial={reduce ? { opacity: 0 } : { opacity: 0, filter: "blur(3px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          transition={reduce ? { duration: DURATION.reduced } : { duration: 1.2, ease: EASE }}
        >
          <span className="font-cinzel mt-[3px] w-6 shrink-0 text-right text-[11px] font-semibold tracking-[0.1em]" style={{ color: INK_GOLD }}>
            {ROMAN[i]}
          </span>
          <span className="italic">{h}</span>
        </motion.p>
      ))}
      {minutes !== null && (
        <p className="font-cinzel text-center text-[10px] font-semibold uppercase tracking-[0.24em] opacity-60" style={{ color: INK_GOLD }}>
          {hints.length === 0 ? "Primeira dica" : "Próxima dica"} em {minutes} min
        </p>
      )}
    </div>
  );
}

/** Conteúdo do capítulo no pergaminho: história, página de letras, enigma, achado e dicas. */
function ChapterBody({ chapter, onRewind }: { chapter: ChapterView; onRewind?: () => void }) {
  const holes = chapter.tool?.kind === "marcador" ? chapter.tool.holes : null;
  const longFragment = (chapter.fragment?.length ?? 0) > 16;
  const spot = (Object.keys(SPOT_CHAPTER) as SealSpot[]).find((s) => SPOT_CHAPTER[s] === chapter.n);
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-4">
        {chapter.story.map((p, i) => (
          <p key={i}>
            <RichText text={p} />
          </p>
        ))}
      </div>
      {chapter.grid && <div className="mt-5"><LetterGrid rows={chapter.grid} holes={chapter.solved ? null : holes} /></div>}
      <ScrollOrnament className="my-6" />
      <p className="whitespace-pre-line text-center italic">
        <RichText text={chapter.riddle} />
      </p>
      {chapter.fragment && spot && <ItemSketch spot={spot} className="mx-auto mt-6 h-[64px]" />}
      {chapter.fragment && (
        <p
          className={`mx-auto ${spot ? "mt-2" : "mt-6"} flex max-w-full gap-2 rounded-[3px] px-3 py-1.5 ${longFragment ? "flex-col items-center text-center" : "items-baseline"}`}
          style={{ boxShadow: "inset 0 0 0 1px rgba(125,84,8,0.4)" }}
        >
          <span className="font-cinzel text-[10px] font-semibold uppercase tracking-[0.26em]" style={{ color: INK_GOLD }}>
            Achado:
          </span>
          <span
            className={
              longFragment
                ? "break-words text-[15px] font-semibold tracking-[0.04em]"
                : "font-cinzel text-[15px] font-semibold uppercase tracking-[0.14em]"
            }
          >
            <FragmentText text={chapter.fragment} />
          </span>
        </p>
      )}
      {!chapter.solved && <Hints hints={chapter.hints} nextHintAt={chapter.nextHintAt} />}
      {/* Resolvido: sempre dá para recomeçar dele; aberto: só se já tem selo achado */}
      {onRewind && (chapter.solved || chapter.fragment) && (
        <button
          type="button"
          onClick={onRewind}
          className="lenda-serif mx-auto mt-6 cursor-pointer text-[12.5px] italic underline decoration-1 underline-offset-2 opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#7d5408]"
          style={{ color: INK_GOLD }}
        >
          {chapter.solved ? "Recomeçar a partir deste capítulo" : "Esquecer o selo e recomeçar este capítulo"}
        </button>
      )}
    </div>
  );
}

type Verdict = { kind: "correct" } | { kind: "wrong" } | { kind: "error"; message: string };

/** O cadeado: a resposta do enigma. Errar faz a pedra tremer; acertar limpa o campo. */
function Lock({ onAnswer, locked }: { onAnswer: (answer: string) => Promise<Verdict>; locked: boolean }) {
  const reduce = useReducedMotionSafe();
  const [scope, animate] = useAnimate();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; n: number } | null>(null);

  async function submit() {
    const answer = value.trim();
    if (!answer || busy || locked) return;
    setBusy(true);
    const verdict = await onAnswer(answer);
    setBusy(false);
    if (verdict.kind === "correct") {
      setValue("");
      setMessage(null);
      return;
    }
    const text = verdict.kind === "wrong" ? "A pedra não se move." : verdict.message;
    setMessage((m) => ({ text, n: (m?.n ?? 0) + 1 }));
    if (verdict.kind === "wrong" && !reduce && scope.current) {
      animate(scope.current, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.3, ease: "easeInOut" });
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col items-center gap-2.5"
    >
      <div ref={scope} className="flex w-full max-w-md items-stretch gap-2">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Resposta do enigma"
          placeholder="A resposta"
          maxLength={200}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={locked}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-primary-gold/25 bg-primary-black/70 px-3.5 text-[15px] tracking-wide text-primary-gold placeholder:text-primary-gold/25 outline-hidden transition-colors focus-visible:border-primary-gold/70 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={busy || locked || !value.trim()}
          className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-primary-gold/45 bg-primary-gold/10 px-4 text-sm font-semibold text-primary-gold transition-colors hover:bg-primary-gold/20 disabled:cursor-not-allowed disabled:opacity-45 ${focusGold}`}
        >
          <WaxSeal size={18} className="block" />
          {busy ? "Selando…" : "Selar"}
        </button>
      </div>
      <p role="status" className="min-h-5 text-center text-[13px] italic text-primary-gold/55">
        {message && (
          <motion.span
            key={message.n}
            className="inline-block"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: DURATION.micro, ease: EASE }}
          >
            {message.text}
          </motion.span>
        )}
      </p>
    </form>
  );
}

/** Um capítulo resolvido no livro: abrir desenrola o pergaminho. */
function BookEntry({ chapter, onRewind }: { chapter: ChapterView; onRewind?: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary
        className={`flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-primary-gold/5 [&::-webkit-details-marker]:hidden ${focusGold}`}
      >
        <WaxSeal size={20} className="block shrink-0" />
        <span className="font-cinzel min-w-0 flex-1 truncate text-[13px] font-semibold uppercase tracking-[0.12em] text-primary-gold/80">
          {chapterTitle(chapter)}
        </span>
        <LuChevronDown size={15} className="shrink-0 text-primary-gold/40 transition-transform duration-[240ms] group-open:rotate-180" />
      </summary>
      {open && (
        <div className="px-1 pb-8 pt-3">
          <Scroll title={chapterTitle(chapter)} image={chapter.image} lensImage={chapter.lensImage} lens={chapter.tool?.kind === "lente"} stamped>
            <ChapterBody chapter={chapter} onRewind={onRewind && (() => onRewind(chapter.n))} />
          </Scroll>
        </div>
      )}
    </details>
  );
}

function Book({ chapters, onRewind }: { chapters: ChapterView[]; onRewind?: (n: number) => void }) {
  const solved = chapters.filter((c) => c.solved);
  if (solved.length === 0) return null;
  return (
    <section aria-label="O livro" className="flex w-full flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-primary-gold/25" />
        <h2 className="font-cinzel text-sm font-semibold uppercase tracking-[0.28em] text-primary-gold/70">O livro</h2>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-primary-gold/25" />
      </div>
      <div className="flex flex-col divide-y divide-primary-gold/10 rounded-xl border border-primary-gold/12 bg-secondary-black/40">
        {solved.map((c) => (
          <BookEntry key={c.n} chapter={c} onRewind={onRewind} />
        ))}
      </div>
    </section>
  );
}

/** Master: tirar uma gravação da muralha (com confirmação). */
function Engravings({ stones }: { stones: WallStone[] }) {
  const ask = useConfirm();
  const { addAlert } = useAlert();
  const [removing, setRemoving] = useState<string | null>(null);

  async function remove(stone: WallStone) {
    const ok = await ask({
      title: "Tirar da muralha?",
      message: `A gravação "${stone.name}" sai da muralha, inclusive da tela de entrada. As conquistas continuam.`,
      confirmLabel: "Tirar da muralha",
      danger: true,
    });
    if (!ok) return;
    setRemoving(stone.id);
    const result = await lendaApi.removeStone(stone.id);
    setRemoving(null);
    addAlert(result.ok ? `"${stone.name}" saiu da muralha.` : result.message, result.ok ? undefined : { tone: "error" });
  }

  if (stones.length === 0) return null;
  return (
    <section aria-label="Gravações na muralha" className="flex w-full flex-col gap-2">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-gold/45">Gravações na muralha</h2>
      <ul className="flex flex-col divide-y divide-primary-gold/10 rounded-xl border border-primary-gold/12 bg-secondary-black/40">
        {stones.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="font-cinzel truncate text-[13px] font-semibold uppercase tracking-[0.1em] text-primary-gold/80">{s.name}</span>
              {s.solvedAt > 0 && <span className="text-[11px] text-primary-gold/40">{formatDay(s.solvedAt)}</span>}
            </span>
            <button
              type="button"
              onClick={() => remove(s)}
              disabled={removing === s.id}
              aria-label={`Tirar "${s.name}" da muralha`}
              className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-invalid-color/30 px-3 text-xs font-semibold text-invalid-color/85 transition-colors hover:border-invalid-color/60 hover:bg-invalid-color/10 disabled:cursor-wait disabled:opacity-50 ${focusGold}`}
            >
              <LuTrash2 size={13} /> Tirar da muralha
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function LendaPage() {
  const reduce = useReducedMotionSafe();
  const small = useMedia("(max-width: 639px)");
  const { uid, access } = usePermissions();
  const { progress: liveProgress, started } = useLenda();

  const [view, setView] = useState<LendaState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stones, setStones] = useState<WallStone[] | null>(null);
  // Acerto: carimbo → torre acende → próximo capítulo desenrola
  const [stamped, setStamped] = useState(false);
  const [kindled, setKindled] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [later, setLater] = useState(false);

  const timers = useRef<number[]>([]);
  const starting = useRef(false);
  const requested = useRef("");
  const chapterRef = useRef<HTMLDivElement>(null);
  const scrollOnChange = useRef(false);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  async function load() {
    setLoadError(null);
    const result = await lendaApi.state();
    if (result.ok) setView(result.data);
    else setLoadError(result.message);
  }

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    lendaApi.state().then((result) => {
      if (!alive) return;
      if (result.ok) setView(result.data);
      else setLoadError(result.message);
    });
    return () => {
      alive = false;
    };
  }, [uid]);

  // Abriu o prólogo neste aparelho e ainda não tem progresso: começa aqui
  useEffect(() => {
    if (!view || view.progress || !started || starting.current) return;
    starting.current = true;
    lendaApi.start().then((result) => {
      if (result.ok) {
        setView(result.data);
        markLendaStarted();
      } else {
        starting.current = false;
        setLoadError(result.message);
      }
    });
  }, [view, started]);

  // Algo mudou fora daqui (selo aberto em outra aba): relê, menos no meio de uma cena
  const ceremonyOn = !!view?.progress && view.progress.chapter > CHAPTER_COUNT && view.progress.finishedAt === null;
  useEffect(() => {
    if (!view?.progress || !liveProgress || advancing || ceremonyOn) return;
    const key = syncKey(liveProgress);
    if (key === syncKey(view.progress) || key === requested.current) return;
    requested.current = key;
    lendaApi.state().then((result) => {
      if (result.ok) setView(result.data);
    });
  }, [liveProgress, view, advancing, ceremonyOn]);

  useEffect(() => LendaRepository.subscribeWall(setStones, small ? 24 : 60), [small]);

  // Capítulo novo: leva a página até ele
  const current = view?.progress ? view.chapters.find((c) => c.n === view.progress!.chapter && !c.solved) ?? null : null;
  useEffect(() => {
    if (!scrollOnChange.current || !current) return;
    scrollOnChange.current = false;
    chapterRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [current?.n, reduce]);

  // Hora da próxima dica: pede o estado de novo (o servidor é quem libera)
  const nextHintAt = current?.nextHintAt ?? null;
  useEffect(() => {
    if (nextHintAt === null) return;
    const wait = Math.min(2 ** 31 - 1, Math.max(1000, nextHintAt - Date.now() + 1500));
    const t = window.setTimeout(() => {
      lendaApi.state().then((result) => {
        if (result.ok) setView(result.data);
      });
    }, wait);
    return () => window.clearTimeout(t);
  }, [nextHintAt]);

  const askRewind = useConfirm();
  const { addAlert: alertRewind } = useAlert();
  async function rewind(n: number) {
    // Último capítulo afetado: o aberto, ou o 5 se a lenda já terminou
    const last = Math.min(view?.progress?.chapter ?? n, CHAPTER_COUNT);
    const what =
      n === last
        ? `O capítulo ${n} volta ao começo: ${last === view?.progress?.chapter ? "o achado some" : "fica sem solução"}, e o selo precisa ser achado de novo.`
        : `Os capítulos ${n} a ${last} voltam a ficar sem solução, como se nunca tivessem sido resolvidos, e os selos deles precisam ser achados de novo.`;
    const ok = await askRewind({
      title: `Recomeçar do capítulo ${n}?`,
      message: `${what} Os capítulos antes dele continuam resolvidos. O nome na muralha e a conquista, se houver, continuam.`,
      confirmLabel: "Recomeçar",
      danger: true,
    });
    if (!ok) return;
    const result = await lendaApi.rewind(n);
    if (!result.ok) return alertRewind(result.message, { tone: "error" });
    scrollOnChange.current = true;
    setView(result.data);
    setAnnounce(`Capítulo ${n} aberto de novo.`);
  }

  async function answer(text: string): Promise<Verdict> {
    const result = await lendaApi.answer(text);
    if (!result.ok) return { kind: "error", message: result.code === "cooldown" ? "Aguarde um instante." : result.message };
    if (!result.data.correct) return { kind: "wrong" };

    const next = result.data.state;
    setAdvancing(true);
    setStamped(true);
    const after = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    after(reduce ? 150 : 520, () => setKindled(true));
    after(reduce ? 700 : 1650, () => {
      scrollOnChange.current = true;
      setView(next);
      setStamped(false);
      setKindled(false);
      setAdvancing(false);
      const n = next.progress?.chapter ?? 0;
      setAnnounce(n > CHAPTER_COUNT ? "Selado. Todos os capítulos foram resolvidos." : `Selado. Capítulo ${n} aberto.`);
    });
    return { kind: "correct" };
  }

  const progress = view?.progress ?? null;
  const finished = !!progress?.finishedAt;
  const lit = progress ? Math.min(CHAPTER_COUNT, progress.chapter - 1 + (kindled ? 1 : 0)) : 0;

  return (
    <div className="flex w-full flex-col items-center gap-8 pb-16">
      <LendaFont />
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      <header className="flex flex-col items-center gap-5 pt-2 text-center">
        <h1 className="font-cinzel text-[22px] font-semibold uppercase tracking-[0.2em] text-primary-gold sm:text-[26px]">
          A Lenda da Muralha
        </h1>
        {(progress || !view) && <Towers total={CHAPTER_COUNT} lit={lit} />}
      </header>

      {loadError && (
        <div role="alert" className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-primary-gold/65">{loadError}</p>
          <button
            type="button"
            onClick={load}
            className={`min-h-10 cursor-pointer rounded-lg border border-primary-gold/30 px-4 text-sm font-semibold text-primary-gold/85 hover:bg-primary-gold/10 ${focusGold}`}
          >
            Tentar de novo
          </button>
        </div>
      )}

      {(!view || (!progress && started)) && !loadError && (
        <p aria-busy="true" className="font-cinzel text-xs uppercase tracking-[0.3em] text-primary-gold/35">
          Abrindo o livro…
        </p>
      )}

      {/* 1. ainda não começou */}
      {view && !progress && !started && (
        <motion.div
          className="flex w-full flex-col items-center gap-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? DURATION.reduced : DURATION.scene, ease: EASE }}
        >
          <Wall stones={stones} variant="full" />
          <p className="lenda-serif max-w-sm text-center text-base italic leading-relaxed text-primary-gold/70">
            Ainda não é hora. Tudo começa onde se entra.
          </p>
        </motion.div>
      )}

      {/* 3. em andamento */}
      {progress && progress.chapter <= CHAPTER_COUNT && current && (
        <div className="flex w-full max-w-2xl flex-col gap-10">
          <div ref={chapterRef} className="scroll-mt-4">
            <Scroll key={current.n} title={chapterTitle(current)} image={current.image} lensImage={current.lensImage} lens={current.tool?.kind === "lente"} stamped={stamped}>
              <ChapterBody chapter={current} onRewind={() => rewind(current.n)} />
            </Scroll>
          </div>
          <Lock onAnswer={answer} locked={advancing} />
          <Book chapters={view!.chapters} onRewind={rewind} />
        </div>
      )}

      {/* 4. todos resolvidos, nome ainda não gravado */}
      {ceremonyOn && uid && (
        <>
          {!later && (
            <Ceremony
              meUid={uid}
              onDone={() => {
                setLater(false);
                load();
              }}
              onLater={() => setLater(true)}
            />
          )}
          <div className="flex w-full max-w-2xl flex-col items-center gap-8">
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-primary-gold/15 bg-secondary-black/55 p-6 text-center">
              <WaxSeal size={44} />
              <p className="lenda-serif text-base italic text-primary-gold/75">A muralha espera um nome.</p>
              <button
                type="button"
                onClick={() => setLater(false)}
                className={`min-h-11 cursor-pointer rounded-lg border border-primary-gold/45 bg-primary-gold/10 px-5 text-sm font-semibold text-primary-gold hover:bg-primary-gold/20 ${focusGold}`}
              >
                Gravar na muralha
              </button>
            </div>
            <Book chapters={view!.chapters} onRewind={rewind} />
          </div>
        </>
      )}

      {/* 5. lenda desvendada */}
      {finished && progress!.chapter > CHAPTER_COUNT && (
        <motion.div
          className="flex w-full flex-col items-center gap-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? DURATION.reduced : DURATION.scene, ease: EASE }}
        >
          <p className="lenda-serif -mt-2 text-center text-sm italic text-primary-gold/55">
            Desvendada em {formatDay(progress!.finishedAt!)}.
          </p>
          <Wall stones={stones} variant="full" />
          <div className="flex w-full max-w-2xl flex-col gap-10">
            <Book chapters={view!.chapters} onRewind={rewind} />
            {access.kind === "master" && stones && <Engravings stones={stones} />}
          </div>
        </motion.div>
      )}
    </div>
  );
}
