"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useAnimate,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "framer-motion";
import BurntPaper from "./burntPaper";
import WaxSeal from "./waxSeal";
import { lensPlacement } from "@/lenda/lensPlacement";
import {
  DURATION,
  EASE,
  INK,
  INK_GOLD,
  LendaFont,
  ORNAMENT_GOLD,
  useMedia,
  useReducedMotionSafe,
} from "./shared";

// Pergaminho do capítulo. Abre desenrolando de cima para baixo (um rolo
// acompanha a borda), o texto aparece logo depois. `stamped` = o selo de
// cera carimba o canto: cai, bate, solta um anel dourado e o papel assenta
// 2 px. Já carimbado ao abrir, o selo aparece parado (sem repetir o carimbo).
// O papel é antigo, de borda queimada (BurntPaper): cada título dá uma borda.

/** Folga entre a caixa e o papel rasgado. */
const EDGE = 10;
const seedOf = (s: string) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 997;
const CLOSED = "inset(0% 0% 100% 0%)";
const OPEN = "inset(0% 0% 0% 0%)";

/** Pixels de tela por unidade da imagem dentro da lente (as letras miúdas têm 3 unidades). */
const LENS_PX_PER_UNIT = 5;
const LENS_SIZE = 150;
const LENS_SIZE_TOUCH = 120;

/**
 * Gravura do capítulo. Com a lente (selo achado), passar o ponteiro ou o dedo
 * mostra um círculo de vidro com a imagem bem ampliada; no toque, o vidro
 * fica acima do dedo para não ser tapado por ele.
 */
function Plate({
  src,
  lensSrc,
  alt,
  lens,
}: {
  src: string;
  lensSrc: string;
  alt: string;
  lens: boolean;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  // Carrega o que a lente amplia antes do primeiro toque (sem piscar o vidro vazio)
  useEffect(() => {
    if (!lens || lensSrc === src) return;
    const pre = new Image();
    pre.src = lensSrc;
  }, [lens, lensSrc, src]);
  const [at, setAt] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    touch: boolean;
  } | null>(null);
  const imgStyle = { filter: "sepia(0.22) saturate(0.9) contrast(1.02)" };

  const move = (e: PointerEvent<HTMLElement>) => {
    const img = imgRef.current;
    if (!lens || !img) return;
    const r = img.getBoundingClientRect();
    const touch = e.pointerType !== "mouse";
    let x = e.clientX - r.left;
    let y = e.clientY - r.top;
    const outside = x < 0 || y < 0 || x > r.width || y > r.height;
    // Mouse fora da gravura: some. Dedo fora: a lente fica presa na borda
    if (outside && !touch) return setAt(null);
    x = Math.min(r.width, Math.max(0, x));
    y = Math.min(r.height, Math.max(0, y));
    setAt({ x, y, w: r.width, h: r.height, touch });
  };

  const img = (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      draggable={false}
      className="mx-auto block max-h-[460px] w-auto max-w-full select-none rounded-[2px] mix-blend-multiply"
      style={imgStyle}
    />
  );

  if (!lens) {
    return (
      <figure className="mx-auto flex w-full flex-col items-center gap-1.5">
        <div
          className="rounded-[3px] p-1.5"
          style={{ boxShadow: "inset 0 0 0 1px rgba(122,84,24,0.35)" }}
        >
          {img}
        </div>
      </figure>
    );
  }

  // Ampliação: a imagem inteira de fundo, deslocada para o ponto sob a lente
  const natural = imgRef.current?.naturalWidth || 640;
  const zoom = at ? (LENS_PX_PER_UNIT * natural) / at.w : 1;
  // No toque a lente é menor e fica ao lado/acima do dedo, sempre dentro do papel
  const size = at?.touch ? LENS_SIZE_TOUCH : LENS_SIZE;
  const spot = at ? lensPlacement(at, size) : null;

  return (
    <figure className="mx-auto flex w-full flex-col items-center gap-1.5">
      <div
        className="relative cursor-none touch-none rounded-[3px] p-1.5"
        style={{ boxShadow: "inset 0 0 0 1px rgba(122,84,24,0.35)" }}
        onPointerDown={(e) => {
          // o dedo segue mandando a posição mesmo fora da gravura
          if (e.pointerType !== "mouse") e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
        onPointerUp={(e) => e.pointerType !== "mouse" && setAt(null)}
        onPointerCancel={() => setAt(null)}
      >
        {img}
        {at && spot && (
          // Cabo da lente: sai do aro para baixo e à direita (virola de latão + madeira)
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-0 w-0"
            style={{
              left: 6 + spot.cx,
              top: 6 + spot.cy,
              transform: "rotate(45deg)",
            }}
          >
            <div
              className="absolute top-[-7px] flex h-[14px] items-center"
              style={{
                left: size / 2 + 1,
                filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.4))",
              }}
            >
              <span
                className="h-[12px] w-[16px] rounded-[2px]"
                style={{
                  background:
                    "linear-gradient(180deg, #e0c47a 0%, #a9822f 45%, #6b4e18 100%)",
                  boxShadow:
                    "inset -3px 0 0 rgba(90,67,22,0.55), inset -6px 0 0 rgba(255,236,170,0.25)",
                }}
              />
              <span
                className="h-[14px] w-[78px] rounded-r-[8px]"
                style={{
                  background:
                    "repeating-linear-gradient(90deg, transparent 0 9px, rgba(40,20,6,0.16) 9px 10px), linear-gradient(180deg, #8a5a2b 0%, #5e3816 55%, #3c2209 100%)",
                  boxShadow: "inset 0 1px 0 rgba(255,220,170,0.25)",
                }}
              />
            </div>
          </div>
        )}
        {at && spot && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full"
            style={{
              width: size,
              height: size,
              left: 6 + spot.cx - size / 2,
              top: 6 + spot.cy - size / 2,
              backgroundColor: "#efe2c2",
              backgroundImage: `url("${lensSrc}")`,
              backgroundRepeat: "no-repeat",
              backgroundSize: `${at.w * zoom}px ${at.h * zoom}px`,
              backgroundPosition: `${size / 2 - at.x * zoom}px ${size / 2 - at.y * zoom}px`,
              ...imgStyle,
              boxShadow:
                "0 0 0 3px #8a6a2e, 0 0 0 5px #c9a85c, 0 0 0 6px #5a4316, 0 10px 24px rgba(0,0,0,0.45), inset 0 0 18px rgba(80,50,10,0.35)",
            }}
          >
            <span
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.35), transparent 38%)",
              }}
            />
          </div>
        )}
      </div>
      <figcaption
        className="lenda-serif text-[12px] italic opacity-70"
        style={{ color: INK_GOLD }}
      >
        Com a lente: passe o ponteiro ou o dedo sobre a gravura.
      </figcaption>
    </figure>
  );
}

/** Losango dourado entre dois filetes (título e enigma). */
export function ScrollOrnament({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center gap-2.5 ${className}`}
    >
      <span
        className="h-px w-10 sm:w-14"
        style={{
          background: `linear-gradient(to right, transparent, ${ORNAMENT_GOLD})`,
        }}
      />
      <span
        className="size-[6px] rotate-45"
        style={{ background: ORNAMENT_GOLD }}
      />
      <span
        className="h-px w-10 sm:w-14"
        style={{
          background: `linear-gradient(to left, transparent, ${ORNAMENT_GOLD})`,
        }}
      />
    </div>
  );
}

export default function Scroll({
  title,
  children,
  image,
  lensImage = null,
  lens = false,
  stamped = false,
}: {
  title?: string;
  children: ReactNode;
  image?: string | null;
  /** O que a lente amplia, se for diferente da imagem (ex.: a gravura com as letras miúdas). */
  lensImage?: string | null;
  /** A lente do capítulo 1: amplia a gravura sob o ponteiro. */
  lens?: boolean;
  stamped?: boolean;
}) {
  const reduce = useReducedMotionSafe();
  const candle = useMedia("(pointer: fine)") && !reduce;

  // Assentar: só quando o carimbo acontece com o pergaminho já aberto
  const [scope, animate] = useAnimate();
  const wasStamped = useRef(stamped);
  useEffect(() => {
    if (stamped && !wasStamped.current && !reduce && scope.current) {
      animate(
        scope.current,
        { y: [0, 2, 0] },
        { duration: 0.36, delay: 0.34, ease: EASE },
      );
    }
    wasStamped.current = stamped;
  }, [stamped]);

  // Luz de vela: segue o ponteiro com atraso
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 70, damping: 18, mass: 0.6 });
  const sy = useSpring(my, { stiffness: 70, damping: 18, mass: 0.6 });
  const glow = useSpring(0, { stiffness: 60, damping: 20 });
  const light = useMotionTemplate`radial-gradient(280px circle at ${sx}px ${sy}px, rgba(255,204,120,0.2), rgba(255,204,120,0.07) 45%, transparent 72%)`;

  const point = (e: PointerEvent<HTMLElement>, jump: boolean) => {
    if (!candle || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (jump) {
      sx.jump(x);
      sy.jump(y);
    }
    mx.set(x);
    my.set(y);
    glow.set(1);
  };

  const scene = reduce
    ? { duration: DURATION.reduced }
    : { duration: DURATION.scene, ease: EASE };
  const paperStyle = {
    color: INK,
    "--lenda-gold": INK_GOLD,
  } as CSSProperties;

  return (
    <div ref={scope} className="relative">
      <LendaFont />

      {/* sombra do papel sobre a mesa (fora do recorte do desenrolar) */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-[14px] shadow-[0_26px_60px_-18px_rgba(0,0,0,0.85),0_4px_14px_rgba(0,0,0,0.4)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={scene}
      />

      <motion.article
        className="relative overflow-hidden"
        style={paperStyle}
        initial={
          reduce
            ? { opacity: 0, clipPath: OPEN }
            : { opacity: 1, clipPath: CLOSED }
        }
        // Os dois valores sempre no alvo: se a preferência chegar depois da hidratação, o papel abre do mesmo jeito
        animate={{ opacity: 1, clipPath: OPEN }}
        transition={scene}
        onPointerEnter={(e) => point(e, true)}
        onPointerMove={(e) => point(e, false)}
        onPointerLeave={() => glow.set(0)}
      >
        <BurntPaper seed={seedOf(title ?? "pergaminho")} edge={EDGE} />
        {candle && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{ inset: EDGE + 6, background: light, opacity: glow }}
          />
        )}

        <motion.div
          className="relative flex flex-col gap-6 px-9 pb-12 pt-11 sm:px-14 sm:pb-14 sm:pt-14"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={
            reduce
              ? { duration: DURATION.reduced }
              : { duration: DURATION.base, delay: DURATION.micro, ease: EASE }
          }
        >
          {image && (
            <Plate
              key={image}
              src={image}
              lensSrc={lensImage ?? image}
              alt={title ?? ""}
              lens={lens}
            />
          )}

          {title && (
            <header className="flex flex-col items-center gap-3 text-center">
              <h2 className="font-cinzel text-[17px] font-semibold uppercase leading-snug tracking-[0.14em] sm:text-[19px]">
                {title}
              </h2>
              <ScrollOrnament />
            </header>
          )}

          <div className="lenda-serif text-[15px] leading-[1.7] sm:text-base">
            {children}
          </div>
        </motion.div>
      </motion.article>

      {/* o rolo que acompanha a borda enquanto o papel desce */}
      {!reduce && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 h-3 -translate-y-1/2 rounded-full"
          style={{
            background:
              "linear-gradient(180deg, #b89a62 0%, #efe3c6 38%, #d9c59b 70%, #9c7d45 100%)",
            boxShadow: "0 6px 12px -2px rgba(0,0,0,0.5)",
          }}
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: [1, 1, 0] }}
          transition={{
            top: { duration: DURATION.scene, ease: EASE },
            opacity: { duration: DURATION.scene, times: [0, 0.82, 1] },
          }}
        />
      )}

      <AnimatePresence initial={false}>
        {stamped && (
          <motion.div
            key="seal"
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 right-5 sm:-bottom-3 sm:right-10"
            initial={
              reduce ? { opacity: 0 } : { opacity: 0, scale: 1.35, rotate: -8 }
            }
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, transition: { duration: DURATION.micro } }}
            transition={
              reduce
                ? { duration: DURATION.reduced }
                : { duration: 0.38, ease: EASE }
            }
          >
            {!reduce && (
              <motion.span
                className="absolute inset-[6%] rounded-full border border-primary-gold/80"
                style={{ boxShadow: "0 0 14px rgba(230,197,107,0.45)" }}
                initial={{ scale: 1, opacity: 0 }}
                animate={{ scale: [1, 1.8], opacity: [0.5, 0] }}
                transition={{ delay: 0.38, duration: 0.6, ease: EASE }}
              />
            )}
            <WaxSeal size={64} className="relative" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
