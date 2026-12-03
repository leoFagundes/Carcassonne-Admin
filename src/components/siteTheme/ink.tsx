import type { CSSProperties } from "react";
import type { IconType } from "react-icons";

// Estilo "gravura": contorno fino + hachura diagonal por dentro, como as
// ilustrações em xilogravura de manuscritos medievais. Os desenhos-base vêm do
// pacote Game Icons (game-icons.net, licença CC BY 3.0 — Lorc, Delapouite e
// colaboradores), incluído no react-icons.

export type InkTone =
  | "gold"
  | "amber"
  | "orange"
  | "pale"
  | "frost"
  | "pine"
  | "night"
  | "cream"
  | "straw"
  | "rose"
  | "clover"
  | "royal"
  | "crimson"
  | "lilac"
  | "mint"
  | "pink";

/** Cor do traço e fundo da hachura de cada tom. */
export const INKS: Record<InkTone, { line: string; bg: string; opacity: number }> = {
  gold: { line: "#e6c56b", bg: "#15110c", opacity: 0.55 },
  amber: { line: "#f2a65a", bg: "#170d08", opacity: 0.55 },
  orange: { line: "#ffa040", bg: "#1d0e04", opacity: 0.7 },
  pale: { line: "#efe7d6", bg: "rgba(20, 16, 26, 0.55)", opacity: 0.5 },
  frost: { line: "#e9f0f7", bg: "#0e1318", opacity: 0.5 },
  pine: { line: "#9cc7a4", bg: "#0b1510", opacity: 0.5 },
  night: { line: "#e6c56b", bg: "#1d1428", opacity: 0.45 },
  cream: { line: "#f5ead6", bg: "#1b1611", opacity: 0.5 },
  straw: { line: "#f0c75e", bg: "#22180a", opacity: 0.6 },
  rose: { line: "#ff9eb5", bg: "#1f0b12", opacity: 0.6 },
  clover: { line: "#6fd49b", bg: "#0b1a12", opacity: 0.6 },
  royal: { line: "#8fb4ff", bg: "#0e1424", opacity: 0.55 },
  crimson: { line: "#ff8a8a", bg: "#1f0a0c", opacity: 0.6 },
  lilac: { line: "#d9c6ff", bg: "#17112a", opacity: 0.6 },
  mint: { line: "#c4f2dc", bg: "#0c1a14", opacity: 0.6 },
  pink: { line: "#ffc9dd", bg: "#22101a", opacity: 0.6 },
};

const TONES = Object.keys(INKS) as InkTone[];

/**
 * Preenchimento sólido de cada tom (luz em cima, sombra embaixo): o estilo
 * "esmalte" dos desenhos — bem mais nítido que a hachura em tamanhos pequenos.
 */
export const FILLS: Record<InkTone, [light: string, mid: string, dark: string]> = {
  gold: ["#fbe9b0", "#d9b45a", "#6e5420"],
  amber: ["#ffd3a0", "#e08a3c", "#5e2e10"],
  orange: ["#ffd08a", "#ff8a26", "#7a2e06"],
  pale: ["#ffffff", "#d8d0c2", "#6b6458"],
  frost: ["#ffffff", "#cfdceb", "#5c6c80"],
  pine: ["#bfe3c6", "#4f8f5f", "#173322"],
  night: ["#9a84d6", "#43306b", "#140c24"],
  cream: ["#fffaf0", "#e9dcc4", "#8a7a5f"],
  straw: ["#fff0b8", "#e6b84a", "#7a5814"],
  rose: ["#ffd0dc", "#e8456b", "#5e1023"],
  clover: ["#c8f5da", "#2fbf71", "#0f4a2a"],
  royal: ["#cfe0ff", "#3b6fd8", "#101f4a"],
  crimson: ["#ffc2c2", "#c8323c", "#4a0c10"],
  lilac: ["#f0e6ff", "#b393f5", "#4a3478"],
  mint: ["#e6fff3", "#8fdcb8", "#2c6a52"],
  pink: ["#fff0f6", "#ff9fc4", "#8a3458"],
};

/**
 * Padrões de hachura usados pelos desenhos (referenciados por url(#...)).
 * Renderizado uma vez, no provider do tema.
 *  - normal ("st-hatch-<tom>"): ícones médios e grandes (viewBox 512)
 *  - grossa ("-c"): ícones pequenos, para os riscos não virarem uma mancha
 *  - fina ("-f"): artes próprias, desenhadas em pixels
 */
export function SiteThemeDefs() {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
      <defs>
        {TONES.flatMap((tone) => {
          const { line, bg, opacity } = INKS[tone];
          return [
            { suffix: "", size: 26, stroke: 5.5 },
            { suffix: "-c", size: 64, stroke: 12 },
            { suffix: "-f", size: 5, stroke: 1.1 },
          ].map(({ suffix, size, stroke }) => (
            <pattern
              key={`${tone}${suffix}`}
              id={`st-hatch-${tone}${suffix}`}
              width={size}
              height={size}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(40)"
            >
              <rect width={size} height={size} fill={bg} />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2={size}
                stroke={line}
                strokeWidth={stroke}
                strokeOpacity={opacity}
              />
            </pattern>
          ));
        })}
        {TONES.map((tone) => {
          const [light, mid, dark] = FILLS[tone];
          return (
            <linearGradient key={tone} id={`st-fill-${tone}`} x1="0.2" y1="0" x2="0.5" y2="1">
              <stop offset="0" stopColor={light} />
              <stop offset="0.45" stopColor={mid} />
              <stop offset="1" stopColor={dark} />
            </linearGradient>
          );
        })}
        <linearGradient id="st-grad-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8e6a8" />
          <stop offset="0.5" stopColor="#e6c56b" />
          <stop offset="1" stopColor="#a8822a" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/**
 * Ícone desenhado no tom escolhido: sólido com luz e sombra (padrão) ou como
 * gravura (`engraved`, hachura riscada).
 */
export function Ink({
  icon: Icon,
  tone = "gold",
  coarse = false,
  fitHeight = false,
  engraved = false,
  className = "",
  style,
}: {
  icon: IconType;
  tone?: InkTone;
  /** Hachura riscada (o estilo antigo, de gravura). */
  engraved?: boolean;
  /** Hachura grossa, para ícones pequenos (até ~60px). */
  coarse?: boolean;
  /** Dimensiona pela altura do container (torres, por exemplo). */
  fitHeight?: boolean;
  className?: string;
  /** Sobrescreve o preenchimento (ex: ovos em tom pastel). */
  style?: CSSProperties;
}) {
  return (
    <Icon
      aria-hidden="true"
      className={`st-ink ${engraved ? "" : "st-ink-solid"} ${fitHeight ? "st-ink-fit-h" : ""} ${className}`}
      style={{
        fill: engraved ? `url(#st-hatch-${tone}${coarse ? "-c" : ""})` : `url(#st-fill-${tone})`,
        stroke: engraved ? INKS[tone].line : FILLS[tone][2],
        ...style,
      }}
    />
  );
}
