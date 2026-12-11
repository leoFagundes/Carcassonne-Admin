// Capítulo 5 da Lenda: o salão (tabuleiro irregular de letras). As 4 respostas
// anteriores são estradas de peças vizinhas; as que sobram (LUDOTECA) dão a resposta.
// Confere por força bruta que a sobra é sempre a mesma e desenha o SVG.
const fs = require("fs");
const GRID = ["LUKLSD", "OCIAUT", "LÉTESE", "IÇAATC", "A.SNTE"];
const WORDS = ["CITÉ", "KLAUS", "LIÇAS", "ESTANTE"];
const R = GRID.length, C = GRID[0].length;
const at = (r, c) => (r >= 0 && r < R && c >= 0 && c < C ? GRID[r][c] : ".");
const paths = (word, used) => {
  const out = [];
  const go = (r, c, i, acc) => {
    if (at(r, c) !== word[i] || used.has(`${r},${c}`) || acc.includes(`${r},${c}`)) return;
    const next = [...acc, `${r},${c}`];
    if (i === word.length - 1) return void out.push(next);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) go(r + dr, c + dc, i + 1, next);
  };
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) go(r, c, 0, []);
  return out;
};
const results = new Set();
const solve = (i, used) => {
  if (i === WORDS.length) {
    let rest = "";
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (at(r, c) !== "." && !used.has(`${r},${c}`)) rest += at(r, c);
    return void results.add(rest);
  }
  for (const p of paths(WORDS[i], used)) solve(i + 1, new Set([...used, ...p]));
};
solve(0, new Set());
console.log("sobras possíveis:", [...results]);
if (results.size !== 1 || [...results][0] !== "LUDOTECA") throw new Error("ambíguo");

// desenho
const S = 70, M = 16, out = [];
let seed = 11;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
  const ch = at(r, c);
  if (ch === ".") continue;
  const x = M + c * S, y = M + r * S, tilt = (rnd() - 0.5) * 2.4;
  out.push(`<g transform="translate(${x + S / 2} ${y + S / 2}) rotate(${tilt.toFixed(2)})">`);
  out.push(`<rect x="${-S / 2 + 2}" y="${-S / 2 + 2}" width="${S - 4}" height="${S - 4}" rx="2" fill="url(#peca)" stroke="#4a3520" stroke-width="1.4"/>`);
  // campo com tufos e um trecho de muro em algumas peças, como peças de verdade
  for (let i = 0; i < 4; i++) { const gx = -26 + rnd() * 52, gy = -26 + rnd() * 52; if (Math.abs(gx) < 14 && Math.abs(gy) < 16) continue; out.push(`<path d="M${gx.toFixed(1)} ${gy.toFixed(1)} l1.2 -3.4 M${(gx + 1.8).toFixed(1)} ${gy.toFixed(1)} l-0.4 -3" stroke="#4d6b2a" stroke-width="0.8" opacity="0.55"/>`); }
  out.push(`<circle r="19" fill="#efe3c6" stroke="#7a5418" stroke-width="1.2" opacity="0.95"/>`);
  out.push(`<text y="9.5" text-anchor="middle" font-family="Cinzel, Georgia, 'Times New Roman', serif" font-size="27" font-weight="700" fill="#2b2116">${ch}</text>`);
  out.push(`</g>`);
}
const W = M * 2 + C * S, H = M * 2 + R * S;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><linearGradient id="peca" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9b66c"/><stop offset="1" stop-color="#8b9b55"/></linearGradient></defs>${out.join("")}</svg>\n`;
fs.writeFileSync(process.argv[2], svg);
console.log("ok");
