/**
 * Sons de pedido novo (tela de preparo e Ao vivo), gerados no navegador: sem
 * arquivo. Sino: dois toques de sino. Bipe: três bipes curtos. Suave: três
 * notas leves. Campainha: "plim-plim" de balcão. Carrilhão: quatro notas de
 * relógio. Marimba: arpejo curto de madeira. Gota: duas gotas subindo. Moeda:
 * dois tons de moeda. Alerta forte: sirene curta, para lugar barulhento.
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

/** Uma nota: frequência, início (s, a partir de agora), duração, forma, volume e (opcional) a frequência para onde desliza. */
function note(a: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number, to?: number) {
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + Math.min(dur, 0.12));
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
  } else if (kind === "suave") {
    // Suave: dó, mi, sol subindo
    [523.25, 659.25, 783.99].forEach((f, i) => note(a, f, i * 0.16, 0.7, "triangle", 0.18));
  } else if (kind === "campainha") {
    // Duas batidas de campainha de balcão (metal: parciais fora da série)
    for (const s of [0, 0.2]) {
      note(a, 2093, s, 1.2, "sine", 0.26);
      note(a, 2093 * 2.32, s, 0.35, "sine", 0.07);
      note(a, 2093 * 3.98, s, 0.15, "sine", 0.03);
    }
  } else if (kind === "carrilhao") {
    // Quatro notas de relógio: mi, dó, ré, sol
    [659.25, 523.25, 587.33, 392].forEach((f, i) => {
      note(a, f, i * 0.36, 1.3, "sine", 0.26);
      note(a, f * 2, i * 0.36, 0.6, "sine", 0.06);
    });
  } else if (kind === "marimba") {
    // Arpejo de sol, de baixo para cima, batida de madeira (curta)
    [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
      note(a, f, i * 0.09, 0.4, "sine", 0.3);
      note(a, f * 3.9, i * 0.09, 0.06, "sine", 0.05);
    });
  } else if (kind === "gota") {
    // Duas gotas: o tom sobe rápido
    note(a, 600, 0, 0.22, "sine", 0.34, 1400);
    note(a, 800, 0.22, 0.26, "sine", 0.34, 1900);
  } else if (kind === "moeda") {
    // Si e mi (o segundo segura)
    note(a, 987.77, 0, 0.09, "square", 0.07);
    note(a, 1318.51, 0.08, 0.45, "square", 0.07);
  } else {
    // Alerta forte: dois tons alternando, duas vezes
    [0, 0.16, 0.32, 0.48].forEach((s, i) => note(a, i % 2 ? 740 : 988, s, 0.15, "sawtooth", 0.09));
  }
}

// ── Silenciar só neste computador (a regra continua valendo nos outros) ──

const muteKey = (screen: "aovivo" | "preparo") => `carcassonne.som.mudo.${screen}`;

export function readMutedHere(screen: "aovivo" | "preparo"): boolean {
  try {
    return window.localStorage.getItem(muteKey(screen)) === "1";
  } catch {
    return false;
  }
}

export function writeMutedHere(screen: "aovivo" | "preparo", muted: boolean) {
  try {
    if (muted) window.localStorage.setItem(muteKey(screen), "1");
    else window.localStorage.removeItem(muteKey(screen));
  } catch {
    // Navegador bloqueado: vale só enquanto a tela está aberta
  }
}
