/**
 * Desenho de traço fino para telas vazias do site: o peão de jogo de tabuleiro
 * (meeple). "tombado" = nada encontrado; "caixa" = em breve (peão ao lado de
 * uma caixa de jogo). Usa a cor do texto em volta (currentColor).
 */

// Silhueta do meeple (simétrica), numa caixa de 100x100: de y=8 a y=84, de x=14 a x=86.
const MEEPLE =
  "M50 8c8 0 13 6 13 13c0 5-2 8-5 10l22 8c5 2 7 5 6 9c-1 4-5 5-9 4l-12-3c2 8 6 16 12 26c3 5 1 9-4 9h-12c-3 0-5-2-6-5l-5-12l-5 12c-1 3-3 5-6 5h-12c-5 0-7-4-4-9c6-10 10-18 12-26l-12 3c-4 1-8 0-9-4c-1-4 1-7 6-9l22-8c-3-2-5-5-5-10c0-7 5-13 13-13z";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export default function EmptyMeeple({ kind = "tombado", className = "" }: { kind?: "tombado" | "caixa"; className?: string }) {
  return (
    <svg viewBox="0 0 160 100" className={className} aria-hidden="true">
      {/* chão */}
      <path d="M14 92h132" {...stroke} strokeWidth={1.5} opacity={0.35} />
      {kind === "tombado" ? (
        <>
          {/* peão caído de lado, apoiado no braço e no pé */}
          <g transform="translate(64 55.5) rotate(-76) translate(-50 -46)">
            <path d={MEEPLE} {...stroke} fill="currentColor" fillOpacity={0.07} />
          </g>
          {/* dado caído ao lado */}
          <g transform="translate(124 74) rotate(-12)">
            <rect x="-13" y="-13" width="26" height="26" rx="5" {...stroke} fill="currentColor" fillOpacity={0.07} />
            <circle cx="-6" cy="-6" r="2.2" fill="currentColor" />
            <circle cx="0" cy="0" r="2.2" fill="currentColor" />
            <circle cx="6" cy="6" r="2.2" fill="currentColor" />
          </g>
        </>
      ) : (
        <>
          {/* peão em pé */}
          <g transform="translate(12 20.5) scale(0.84)">
            <path d={MEEPLE} {...stroke} strokeWidth={2.4} fill="currentColor" fillOpacity={0.07} />
          </g>
          {/* caixa de jogo com a tampa um pouco aberta */}
          <rect x="94" y="56" width="50" height="36" rx="3" {...stroke} fill="currentColor" fillOpacity={0.07} />
          <path d="M94 64h50" {...stroke} opacity={0.6} />
          <g transform="rotate(-22 94 56)">
            <rect x="93" y="46" width="52" height="10" rx="2.5" {...stroke} fill="currentColor" fillOpacity={0.07} />
          </g>
          <circle cx="119" cy="78" r="5" {...stroke} opacity={0.6} />
        </>
      )}
    </svg>
  );
}
