"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useBackToClose } from "@/components/useBackToClose";
import { AnimatePresence, motion } from "framer-motion";
import AdminAvatar from "@/components/adminAvatar";
import { WALL_NAME_MAX, cleanWallName, type WallStone } from "@/lenda/core";
import AdminRepository from "@/services/repositories/AdminRepository";
import LendaRepository from "@/services/repositories/LendaRepository";
import { lendaApi } from "@/services/rentalApi";
import type { AdminType } from "@/types";
import { adminDisplayName } from "@/utils/adminName";
import BurntPaper from "./burntPaper";
import Wall from "./wall";
import WaxSeal from "./waxSeal";
import { DURATION, EASE, ENGRAVED, grain, LendaFont, SETTLE, useMedia, useReducedMotionSafe } from "./shared";

// A cerimônia do fim da lenda. A tela escurece, a muralha sobe e uma pedra em
// branco espera no centro: quem desvendou escolhe os nomes (ou escreve um) e
// vê a prévia na pedra. Ao gravar, o cinzel tira letra por letra, a pedra
// desce e assenta na muralha (a muralha fica parada até esse momento, para a
// pedra nova chegar com a mola na hora certa) e fecha com o cartão dos
// fundadores.

type Phase = "choose" | "engraving" | "settling" | "done";
type Admin = AdminType & { id: string };

const LETTER_GAP = 0.055;
const GRIT = grain(0.9, 2, [255, 240, 215]);
const FOCUSABLE = "button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])";

const STONE_FACE = {
  background:
    "linear-gradient(176deg, rgba(255,240,215,0.06), rgba(0,0,0,0) 40%, rgba(0,0,0,0.28)), linear-gradient(90deg, #2e2823, #2a2420 50%, #27211d)",
  borderRadius: "5px 7px 6px 4px / 6px 4px 7px 5px",
  boxShadow:
    "inset 0 1px 0 rgba(255,240,215,0.07), inset 0 -3px 6px rgba(0,0,0,0.4), inset 0 0 30px rgba(230,197,107,0.04), 0 18px 40px -14px rgba(0,0,0,0.9)",
} as const;

const btnGold =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-5 py-2.5 text-sm font-semibold transition-colors outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-gold";

/** Pedra grande do centro: prévia enquanto se escolhe, letras do cinzel depois. */
function BlankStone({ text, engraving, reduce }: { text: string; engraving: boolean; reduce: boolean }) {
  const letters = [...text];
  return (
    <div
      className="relative flex min-h-[92px] w-full max-w-[380px] items-center justify-center overflow-hidden px-5 py-6 sm:min-h-[104px]"
      style={STONE_FACE}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: GRIT, opacity: 0.08 }} />
      {/* marcas do cinzel nos cantos */}
      <span aria-hidden="true" className="absolute left-3 top-2.5 h-px w-4 rotate-[8deg] bg-black/40" />
      <span aria-hidden="true" className="absolute bottom-3 right-4 h-px w-3 -rotate-[12deg] bg-black/40" />

      {engraving ? (
        <p
          className="font-cinzel relative break-words text-center text-[19px] font-semibold uppercase leading-snug tracking-[0.16em] sm:text-[22px]"
          style={{ ...ENGRAVED, color: "rgba(230,197,107,0.78)" }}
        >
          <span className="sr-only">{text}</span>
          {letters.map((ch, i) => (
            <motion.span
              key={i}
              aria-hidden="true"
              className="relative inline-block"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 2, filter: "blur(2px)" }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.micro, delay: i * LETTER_GAP, ease: EASE }}
            >
              {ch === " " ? " " : ch}
              {/* poeira dourada do cinzel */}
              {!reduce && ch !== " " &&
                [0, 1, 2].map((k) => (
                  <motion.span
                    key={k}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 size-[2px] rounded-full bg-primary-gold"
                    initial={{ opacity: 0, x: 0, y: 0 }}
                    animate={{ opacity: [0, 0.8, 0], x: (k - 1) * 7, y: -8 - k * 3 }}
                    transition={{ duration: 0.5, delay: i * LETTER_GAP + 0.05, ease: EASE }}
                  />
                ))}
            </motion.span>
          ))}
        </p>
      ) : text ? (
        <p
          className="font-cinzel relative break-words text-center text-[19px] font-semibold uppercase leading-snug tracking-[0.16em] sm:text-[22px]"
          style={{ ...ENGRAVED, opacity: 0.6 }}
        >
          {text}
        </p>
      ) : (
        <span aria-hidden="true" className="relative flex gap-2">
          {[0, 1, 2].map((k) => (
            <span key={k} className="size-1 rotate-45 bg-primary-gold/20" />
          ))}
        </span>
      )}
    </div>
  );
}

export default function Ceremony({
  meUid,
  onDone,
  onLater,
}: {
  meUid: string;
  onDone: () => void;
  /** "Agora não": fecha sem gravar (a cerimônia volta na próxima visita). */
  onLater?: () => void;
}) {
  const reduce = useReducedMotionSafe();
  const small = useMedia("(max-width: 639px)");
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [admins, setAdmins] = useState<Admin[] | null>(null);
  const [selected, setSelected] = useState<string[]>([meUid]);
  const [freeName, setFreeName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("choose");
  const [engraved, setEngraved] = useState("");

  // Muralha ao vivo; congelada do envio até a pedra descer
  const [live, setLive] = useState<WallStone[] | null>(null);
  const [frozen, setFrozen] = useState<WallStone[] | null>(null);
  const liveRef = useRef<WallStone[] | null>(null);
  useEffect(
    () =>
      LendaRepository.subscribeWall((s) => {
        liveRef.current = s;
        setLive(s);
      }, small ? 24 : 60),
    [small],
  );
  useEffect(() => AdminRepository.subscribeToAdmins(setAdmins), []);

  // O próprio primeiro, os outros por nome
  const list = useMemo(() => {
    if (!admins) return [];
    const name = (a: Admin) => adminDisplayName({ name: a.name, email: a.email, id: a.id });
    return [...admins].sort((a, b) => (a.id === meUid ? -1 : b.id === meUid ? 1 : name(a).localeCompare(name(b), "pt-BR")));
  }, [admins, meUid]);

  const chosen = list.filter((a) => selected.includes(a.id));
  const free = cleanWallName(freeName);
  const unnamed = chosen.some((a) => !a.name?.trim());
  const joined = chosen.map((a) => a.name?.trim() ?? "").join(" & ");
  const tooLong = !free && !unnamed && [...joined].length > WALL_NAME_MAX;
  const preview = free ?? (unnamed || tooLong ? "" : joined);
  const canEngrave = !busy && !!admins && (free !== null || (chosen.length > 0 && !unnamed && !tooLong));
  const hint = free
    ? null
    : unnamed
      ? "Há administrador sem nome: escreva um nome abaixo ou defina o nome em Minha conta."
      : tooLong
        ? `Os nomes juntos passam de ${WALL_NAME_MAX} letras. Escreva um nome mais curto abaixo.`
        : chosen.length === 0
          ? "Marque alguém ou escreva um nome."
          : null;

  // Foco no título ao abrir; a página atrás não rola
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = overflow;
    };
  }, []);

  // No fim, o foco vai para o botão do cartão
  useEffect(() => {
    if (phase === "done") closeRef.current?.focus({ preventScroll: true });
  }, [phase]);

  // Cinzel → assentar → cartão
  useEffect(() => {
    if (phase === "engraving") {
      const ms = reduce ? 600 : [...engraved].length * LETTER_GAP * 1000 + 900;
      const t = window.setTimeout(() => {
        setFrozen(null);
        setPhase("settling");
      }, ms);
      return () => window.clearTimeout(t);
    }
    if (phase === "settling") {
      const t = window.setTimeout(() => setPhase("done"), reduce ? 300 : 1100);
      return () => window.clearTimeout(t);
    }
  }, [phase, engraved, reduce]);

  function toggle(id: string) {
    setError(null);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  async function engrave() {
    if (!canEngrave) return;
    setBusy(true);
    setError(null);
    // A pedra nova não pode aparecer antes do cinzel terminar
    setFrozen(liveRef.current ?? []);
    const name = preview;
    const result = await lendaApi.engrave(
      chosen.map((a) => a.id),
      free,
    );
    setBusy(false);
    if (!result.ok) {
      setFrozen(null);
      setError(result.message);
      return;
    }
    setEngraved(name);
    setPhase("engraving");
  }

  useBackToClose(phase === "choose" && !busy && !!onLater, () => onLater?.(), { esc: false });

  // Tab fica dentro da cerimônia; Esc = "Agora não" (só antes de gravar)
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" && phase === "choose" && !busy && onLater) {
      e.preventDefault();
      onLater();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === headingRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const scene = reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, ease: EASE };
  const choosing = phase === "choose";
  const shownStones = frozen ?? live;

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={scene}
      style={{
        background:
          "radial-gradient(ellipse 70% 55% at 50% 38%, rgba(230,197,107,0.07), transparent 70%), rgba(9,8,7,0.97)",
      }}
    >
      <LendaFont />

      {choosing && onLater && (
        <button
          type="button"
          onClick={onLater}
          disabled={busy}
          className="absolute right-3 top-3 min-h-10 cursor-pointer rounded-lg px-3 text-xs font-semibold uppercase tracking-[0.14em] text-primary-gold/45 transition-colors outline-hidden hover:text-primary-gold/80 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold disabled:opacity-40 sm:right-5 sm:top-5"
        >
          Agora não
        </button>
      )}

      <div className="flex min-h-full flex-col">
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 pt-14 sm:px-6 sm:pt-16">
          <AnimatePresence mode="wait" initial={false}>
            {phase !== "done" ? (
              <motion.div
                key="rite"
                className="flex w-full flex-col items-center gap-7"
                exit={{ opacity: 0, transition: { duration: DURATION.micro } }}
              >
                <motion.div
                  className="flex flex-col items-center gap-3 text-center"
                  initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, delay: 0.25, ease: EASE }}
                >
                  <span className="font-cinzel text-[11px] font-semibold uppercase tracking-[0.32em] text-primary-gold/45">
                    A Lenda da Muralha
                  </span>
                  <h2
                    id={titleId}
                    ref={headingRef}
                    tabIndex={-1}
                    className="font-cinzel max-w-md text-[22px] font-semibold leading-snug tracking-[0.06em] text-primary-gold outline-none sm:text-[26px]"
                  >
                    Quem desvendou a Lenda da Muralha?
                  </h2>
                </motion.div>
  
                {/* a pedra em branco: prévia e, depois, o cinzel */}
                <motion.div
                  className="flex w-full justify-center"
                  initial={{ opacity: 0, scale: reduce ? 1 : 0.96 }}
                  animate={
                    phase === "settling" && !reduce
                      ? { opacity: 0, scale: 0.55, y: 140 }
                      : phase === "settling"
                        ? { opacity: 0 }
                        : { opacity: 1, scale: 1, y: 0 }
                  }
                  transition={
                    phase === "settling"
                      ? reduce
                        ? { duration: DURATION.reduced }
                        : { duration: DURATION.base, ease: [0.55, 0, 0.75, 0.2] }
                      : reduce
                        ? { duration: DURATION.reduced }
                        : { duration: DURATION.scene, delay: 0.4, ease: EASE }
                  }
                >
                  <BlankStone text={choosing ? preview : engraved} engraving={!choosing} reduce={reduce} />
                </motion.div>
  
                <AnimatePresence initial={false}>
                  {choosing && (
                    <motion.form
                      key="form"
                      className="flex w-full max-w-xl flex-col gap-5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        engrave();
                      }}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, height: 0, transition: reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, ease: EASE } }}
                      transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, delay: 0.6, ease: EASE }}
                    >
                      <fieldset className="flex flex-col gap-2.5">
                        <legend className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-gold/50">
                          Administradores
                        </legend>
                        {admins === null ? (
                          <p className="text-sm text-primary-gold/45">Carregando…</p>
                        ) : (
                          <div className="grid max-h-[38vh] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                            {list.map((a) => {
                              const on = selected.includes(a.id);
                              const label = adminDisplayName({ name: a.name, email: a.email, id: a.id });
                              return (
                                <label
                                  key={a.id}
                                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-primary-gold ${
                                    on ? "border-primary-gold/45 bg-primary-gold/10" : "border-primary-gold/12 hover:border-primary-gold/30"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={() => toggle(a.id)}
                                    className="size-4 shrink-0 cursor-pointer accent-[#e6c56b]"
                                  />
                                  <AdminAvatar name={a.name} email={a.email} photoUrl={a.photoUrl} size={32} />
                                  <span className="flex min-w-0 flex-col leading-tight">
                                    <span className="truncate text-sm font-semibold text-primary-gold/90">{label}</span>
                                    {!a.name?.trim() && <span className="text-[10px] text-orange-300/80">sem nome</span>}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </fieldset>
  
                      <label className="flex flex-col gap-1.5">
                        <span className="flex items-baseline justify-between text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-gold/50">
                          Ou um nome
                          <span className="font-normal tracking-normal text-primary-gold/35">
                            {[...freeName.trim()].length}/{WALL_NAME_MAX}
                          </span>
                        </span>
                        <input
                          value={freeName}
                          onChange={(e) => {
                            setError(null);
                            setFreeName(e.target.value);
                          }}
                          maxLength={WALL_NAME_MAX}
                          autoComplete="off"
                          placeholder="Ex.: Turma de sábado"
                          className="min-h-11 rounded-lg border border-primary-gold/25 bg-primary-black/70 px-3.5 text-[15px] text-primary-gold placeholder:text-primary-gold/25 outline-hidden focus-visible:border-primary-gold/70"
                        />
                        <span className="text-[11px] leading-snug text-primary-gold/40">
                          Com um nome escrito, ele vai para a pedra. A conquista fica com quem estiver marcado.
                        </span>
                      </label>
  
                      <p role="status" className="min-h-5 text-center text-[13px] text-primary-gold/60">
                        {error ?? hint ?? ""}
                      </p>
  
                      <div className="flex justify-center pb-2">
                        <button
                          type="submit"
                          disabled={!canEngrave}
                          className={`${btnGold} border-primary-gold/50 bg-primary-gold/10 text-primary-gold hover:bg-primary-gold/20 disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          {busy ? "Gravando…" : "Gravar na muralha"}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </motion.div>
            ) : (
              <ClosingCard key="card" reduce={reduce} closeRef={closeRef} onClose={onDone} />
            )}
          </AnimatePresence>
        </div>

        {/* a muralha sobe do pé da tela, de ponta a ponta */}
        <motion.div
          className="w-full pt-10"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 80 }}
          animate={{ opacity: phase === "done" ? 0.55 : 1, y: 0 }}
          transition={reduce ? { duration: DURATION.reduced } : { ...SETTLE, opacity: { duration: DURATION.scene, ease: EASE } }}
        >
          <Wall stones={shownStones} variant="login" />
        </motion.div>
      </div>
    </motion.div>
  );
}

function ClosingCard({
  reduce,
  closeRef,
  onClose,
}: {
  reduce: boolean;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  return (
    <motion.div
      className="flex w-full max-w-md flex-col items-center gap-5 text-center"
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, ease: EASE }}
    >
      <motion.div
        className="relative"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.35, rotate: -8 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={reduce ? { duration: DURATION.reduced } : { duration: 0.38, delay: 0.3, ease: EASE }}
      >
        {!reduce && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-[6%] rounded-full border border-primary-gold/80"
            initial={{ scale: 1, opacity: 0 }}
            animate={{ scale: [1, 1.8], opacity: [0.5, 0] }}
            transition={{ delay: 0.68, duration: 0.6, ease: EASE }}
          />
        )}
        <WaxSeal size={64} lit className="relative" />
      </motion.div>

      <div className="flex flex-col gap-1.5">
        <span className="font-cinzel text-[11px] font-semibold uppercase tracking-[0.32em] text-primary-gold/50">Conquista</span>
        <h2 className="font-cinzel text-[22px] font-semibold tracking-[0.08em] text-primary-gold">Guardião da Muralha</h2>
      </div>

      <figure className="relative w-full p-4" style={{ filter: "drop-shadow(0 16px 20px rgba(0,0,0,0.75))" }}>
        <BurntPaper seed={53} edge={2} ragged={11} />
        <img
          src="/images/lenda/cap-5.png"
          alt="Fábio e Salimar, fundadores do Carcassonne Pub"
          className="relative block max-h-[38vh] w-full rounded-[2px] object-cover"
          style={{ filter: "sepia(0.18) saturate(0.92)" }}
        />
        <figcaption className="lenda-serif relative px-2 pb-1 pt-2.5 text-[13px] italic leading-snug" style={{ color: "#2b2116" }}>
          Fábio e Salimar abriram as portas do Carcassonne em 2013. Cada nome na muralha é mais uma pedra dessa história.
        </figcaption>
      </figure>

      <p className="text-sm leading-relaxed text-primary-gold/65">
        O nome está na muralha do livro da lenda e na da tela de entrada. A conquista aparece em Usuários e em Minha conta.
      </p>

      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        className={`${btnGold} border-primary-gold/40 text-primary-gold/90 hover:border-primary-gold/70 hover:bg-primary-gold/10`}
      >
        Fechar o livro
      </button>
    </motion.div>
  );
}
