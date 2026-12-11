"use client";

/**
 * Desenho a tinta do item achado sob cada selo (no papel que desenrola e no
 * livro): a lente do gravador, a serpente do fosso e o marcador furado.
 * Traço do mesmo estilo da gravura do capítulo 1.
 */
import type { SealSpot } from "@/lenda/core";
import { INK } from "./shared";

const PAPER = "#e9dbb9";
const f = (n: number) => n.toFixed(1);

/** Lente de gravador: vidro com aro duplo, reflexo, virola de metal e cabo de madeira. */
function Lens() {
  const cx = 42, cy = 34, r = 24;
  // eixo do cabo a 45°, para baixo e à direita
  const ux = Math.SQRT1_2, uy = Math.SQRT1_2, px = -uy, py = ux;
  const at = (d: number, side: number) => [cx + ux * d + px * side, cy + uy * d + py * side] as const;
  const quad = (d1: number, w1: number, d2: number, w2: number) => {
    const pts = [at(d1, -w1), at(d2, -w2), at(d2, w2), at(d1, w1)];
    return `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")} Z`;
  };
  const grain = [-1.6, 0, 1.6].map((s) => {
    const [x1, y1] = at(r + 14, s);
    const [x2, y2] = at(r + 46, s * 0.8);
    return `M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}`;
  });
  const [ex, ey] = at(r + 50, 0);
  return (
    <svg viewBox="0 0 120 92" aria-hidden="true" className="h-full w-auto overflow-visible">
      <g fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {/* cabo: madeira afinando na ponta, com veios */}
        <path d={quad(r + 11, 4.4, r + 48, 3.4)} fill={PAPER} strokeWidth="1.1" />
        <path d={`M${f(at(r + 48, -3.4)[0])} ${f(at(r + 48, -3.4)[1])} Q${f(ex + 1.5)} ${f(ey + 1.5)} ${f(at(r + 48, 3.4)[0])} ${f(at(r + 48, 3.4)[1])}`} fill={PAPER} strokeWidth="1.1" />
        {grain.map((d, i) => (
          <path key={i} d={d} strokeWidth="0.45" strokeOpacity="0.5" />
        ))}
        {/* virola de metal entre o aro e o cabo */}
        <path d={quad(r + 1.5, 3.2, r + 11, 5)} fill={PAPER} strokeWidth="1.1" />
        {[r + 5, r + 8].map((d) => {
          const [x1, y1] = at(d, -4.2);
          const [x2, y2] = at(d, 4.2);
          return <path key={d} d={`M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}`} strokeWidth="0.6" />;
        })}
        {/* aro duplo e o vidro */}
        <circle cx={cx} cy={cy} r={r} fill={PAPER} strokeWidth="1.3" />
        <circle cx={cx} cy={cy} r={r - 3.6} strokeWidth="0.8" />
        {/* sombra no aro, embaixo à direita */}
        {Array.from({ length: 9 }, (_, i) => {
          const a = 0.15 + i * 0.16;
          const x1 = cx + Math.cos(a) * (r - 3.2), y1 = cy + Math.sin(a) * (r - 3.2);
          const x2 = cx + Math.cos(a) * (r - 0.6), y2 = cy + Math.sin(a) * (r - 0.6);
          return <path key={i} d={`M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}`} strokeWidth="0.5" strokeOpacity="0.7" />;
        })}
        {/* reflexo no vidro */}
        <path d={`M${cx - 13} ${cy - 3} A14 14 0 0 1 ${cx - 3} ${cy - 13}`} strokeWidth="1" strokeOpacity="0.55" />
        <path d={`M${cx - 10} ${cy + 3} A11 11 0 0 1 ${cx - 9} ${cy - 1}`} strokeWidth="0.7" strokeOpacity="0.4" />
      </g>
    </svg>
  );
}

/** A serpente do fosso, enrolada em S, de língua bifurcada. */
function Serpent() {
  const body = "M16 72 C30 84 48 76 52 62 C56 48 66 40 80 46 C93 52 102 44 99 31";
  return (
    <svg viewBox="0 0 120 92" aria-hidden="true" className="h-full w-auto overflow-visible">
      <g fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {/* rabo fino */}
        <path d="M16.5 72.3 C10 68 7.5 63 10.5 59 C12 57 14 57.5 13.5 59.5" strokeWidth="1.1" />
        {/* corpo: contorno de tinta com o miolo cor de papel */}
        <path d={body} strokeWidth="9" />
        <path d={body} stroke={PAPER} strokeWidth="6.6" />
        {/* escamas: risquinhos atravessando o corpo */}
        {[
          [24, 77], [32, 79], [41, 76], [48, 69], [52, 60], [56, 51], [63, 45], [71, 43], [80, 46], [88, 49], [95, 45], [99, 38],
        ].map(([x, y], i) => (
          <path key={i} d={`M${x - 1.4} ${y - 1.6} Q${x + 0.6} ${y} ${x - 1} ${y + 1.8}`} strokeWidth="0.55" strokeOpacity="0.65" />
        ))}
        {/* cabeça */}
        <path d="M95 32 C93 25 96 19 101 18 C106 17 110 21 109 26 C108 31 103 33 99 33 Z" fill={PAPER} strokeWidth="1.1" />
        <circle cx="104" cy="23.2" r="1.05" fill={INK} stroke="none" />
        <path d="M101.5 21.2 Q104 20 106.2 21.4" strokeWidth="0.6" />
        {/* língua bifurcada */}
        <path d="M109 25.6 L114 24.4 M114 24.4 L117 22.2 M114 24.4 L117.2 26.2" strokeWidth="0.75" />
      </g>
    </svg>
  );
}

// Os furos do marcador (linha, coluna), os mesmos do capítulo 4
const HOLES: [number, number][] = [
  [0, 1],
  [0, 4],
  [1, 2],
  [2, 0],
  [3, 3],
  [4, 1],
  [4, 4],
];

/** Marcador de página: cartão estreito com a ponta em V, os furos e a borla no alto. */
function Bookmark() {
  const x0 = 44, cell = 6.4, gx = x0 + 2.2, gy = 18;
  return (
    <svg viewBox="0 0 120 92" aria-hidden="true" className="h-full w-auto overflow-visible">
      <g fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {/* borla presa por um cordão */}
        <path d="M60 10 C59 6 61 3 60 0.5" strokeWidth="0.8" />
        <path d="M60 10 C58 8 57 5.5 58.5 4 M60 10 C62 8 63 5.5 61.5 4" strokeWidth="0.6" strokeOpacity="0.7" />
        {/* cartão com a ponta cortada em V */}
        <path d={`M${x0} 10 L${x0 + 36.4} 10 L${x0 + 36.4} 86 L${x0 + 18.2} 79 L${x0} 86 Z`} fill={PAPER} strokeWidth="1.2" />
        <path d={`M${x0 + 2.4} 13 L${x0 + 34} 13`} strokeWidth="0.45" strokeOpacity="0.5" />
        {/* furos */}
        {HOLES.map(([row, col]) => (
          <rect key={`${row}-${col}`} x={f(gx + col * cell + 1)} y={f(gy + row * cell + 1)} width={f(cell - 2.4)} height={f(cell - 2.4)} fill={INK} fillOpacity="0.78" strokeWidth="0.5" />
        ))}
        {/* sombra na lateral e uns risquinhos de papel gasto */}
        {[52, 58, 64, 70, 76].map((y) => (
          <path key={y} d={`M${x0 + 33.6} ${y} L${x0 + 35.6} ${y + 2.4}`} strokeWidth="0.45" strokeOpacity="0.55" />
        ))}
        <path d={`M${x0 + 6} 58 Q${x0 + 18} 56 ${x0 + 30} 59`} strokeWidth="0.45" strokeOpacity="0.35" />
        <path d={`M${x0 + 6} 64 Q${x0 + 16} 62.6 ${x0 + 28} 64.6`} strokeWidth="0.45" strokeOpacity="0.35" />
      </g>
    </svg>
  );
}

const SKETCH: Record<SealSpot, { label: string; draw: () => React.ReactElement }> = {
  ajuda: { label: "Desenho de uma lente de gravador, com cabo", draw: Lens },
  fosso: { label: "Desenho de uma serpente enrolada", draw: Serpent },
  perdida: { label: "Desenho de um marcador de páginas furado", draw: Bookmark },
};

export default function ItemSketch({ spot, className = "" }: { spot: SealSpot; className?: string }) {
  const { label, draw: Draw } = SKETCH[spot];
  return (
    <span role="img" aria-label={label} className={`inline-flex justify-center ${className}`} style={{ filter: "sepia(0.15)" }}>
      <Draw />
    </span>
  );
}
