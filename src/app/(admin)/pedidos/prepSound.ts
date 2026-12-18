/**
 * Sons da tela de preparo (pedido novo), gerados no navegador: sem arquivo.
 * Sino: dois toques de sino. Bipe: três bipes curtos. Suave: três notas leves.
 * O navegador só deixa tocar depois de um toque/clique na página: `unlockPrepSound`
 * no primeiro toque; `watchPrepSound` diz se ainda falta.
 */
import type { PrepSound } from "@/pedidos/closingRules";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

/**
 * Libera o som (chamar num toque/clique). Sem toque, o navegador deixa o pedido
 * pendente (não recusa): quem precisa saber usa `watchPrepSound`.
 */
export function unlockPrepSound(): Promise<void> {
  const a = audio();
  return a && a.state === "suspended" ? a.resume().catch(() => {}) : Promise.resolve();
}

/** Avisa quando o som fica liberado ou bloqueado (e já chama uma vez). */
export function watchPrepSound(onChange: (blocked: boolean) => void): () => void {
  const a = audio();
  if (!a) return () => {};
  const on = () => onChange(a.state === "suspended");
  a.addEventListener("statechange", on);
  on();
  return () => a.removeEventListener("statechange", on);
}

/** Uma nota: frequência, início (s, a partir de agora), duração, forma e volume. */
function note(a: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number) {
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export function playPrepSound(kind: PrepSound): void {
  if (kind === "nenhum") return;
  const a = audio();
  if (!a || a.state !== "running") return;
  if (kind === "sino") {
    // Dois toques (mi e dó), com um harmônico para soar como sino
    for (const [f, s] of [
      [1318.5, 0],
      [1046.5, 0.32],
    ] as const) {
      note(a, f, s, 1.1, "sine", 0.32);
      note(a, f * 2.76, s, 0.5, "sine", 0.06);
    }
  } else if (kind === "bipe") {
    for (const s of [0, 0.2, 0.4]) note(a, 880, s, 0.12, "square", 0.08);
  } else {
    // Suave: dó, mi, sol subindo
    [523.25, 659.25, 783.99].forEach((f, i) => note(a, f, i * 0.16, 0.7, "triangle", 0.18));
  }
}
