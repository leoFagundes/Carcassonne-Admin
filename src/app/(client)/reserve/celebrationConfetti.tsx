"use client";

/**
 * Confete da reserva confirmada: cobre a tela toda (fixo, sem bloquear
 * toques), cai por alguns segundos e depois para de nascer confete novo; os que
 * já estão no ar terminam de cair. Quem pede menos movimento não vê.
 *
 * Só aparece depois de montar no navegador, com o tamanho lido da janela ali:
 * renderizado no servidor (sem janela) o canvas ficava com o tamanho padrão
 * (300×150) e o confete aparecia só num cantinho do topo.
 */
import { useEffect, useState } from "react";
import Confetti from "react-confetti";

/** Quanto tempo nasce confete novo (depois, os do ar terminam de cair). */
const FALLING_MS = 6000;
const GOLDS = ["#e6c56b", "#d4af37", "#f5e09a", "#fff4d6", "#b8892e"];

export default function CelebrationConfetti() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [raining, setRaining] = useState(true);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setDone(true);
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    const t = window.setTimeout(() => setRaining(false), FALLING_MS);
    return () => {
      window.removeEventListener("resize", measure);
      window.clearTimeout(t);
    };
  }, []);

  if (done || !size) return null;

  return (
    <Confetti
      width={size.w}
      height={size.h}
      numberOfPieces={Math.round(Math.min(260, Math.max(140, size.w / 4)))}
      tweenDuration={1200}
      recycle={raining}
      gravity={0.08}
      initialVelocityY={{ min: 0, max: 3 }}
      colors={GOLDS}
      confettiSource={{ x: 0, y: -10, w: size.w, h: 0 }}
      onConfettiComplete={(c) => {
        c?.reset();
        setDone(true);
      }}
      style={{ position: "fixed", inset: 0, zIndex: 60, pointerEvents: "none" }}
    />
  );
}
