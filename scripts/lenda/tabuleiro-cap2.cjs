// Capítulo 2 da Lenda: tabuleiro de Carcassonne no fim de uma partida.
// Confere as bordas das peças, calcula a pontuação (para o enigma bater) e
// desenha o SVG. Uso: node scripts/lenda/tabuleiro-cap2.cjs public/images/lenda/cap-2-tabuleiro.svg
const fs = require("fs");

// Peças: lados [N, L, S, O] = C (cidade), R (estrada), F (campo)
// city: grupos de lados ligados; road: grupos de lados ligados (um lado sozinho = termina na peça)
const T = {
  "0,0": { e: "RFRF", road: [["N", "S"]] },
  "1,0": { e: "FRRF", road: [["E", "S"]] },
  "2,0": { e: "RCCR", city: [["E", "S"]], road: [["N", "W"]] },
  "3,0": { e: "FFCC", city: [["S", "W"]], shield: true },
  "4,0": { e: "FRRF", road: [["S", "E"]] },
  "0,1": { e: "RFCR", city: [["S"]], road: [["N", "W"]] },
  "1,1": { e: "RFFF", monastery: true, road: [["N"]] },
  "2,1": { e: "CCFF", city: [["N", "E"]] },
  "3,1": { e: "CRRC", city: [["N", "W"]], road: [["E", "S"]] },
  "4,1": { e: "RFRR", road: [["N"], ["S"], ["W"]], village: true },
  "0,2": { e: "CFCF", city: [["N", "S"]], shield: true },
  "1,2": { e: "FRRF", road: [["E", "S"]] },
  "2,2": { e: "FFRR", road: [["S", "W"]] },
  "3,2": { e: "RFRF", road: [["N", "S"]] },
  "4,2": { e: "RFFF", monastery: true, road: [["N"]] },
  "0,3": { e: "CFFF", city: [["N"]] },
  "1,3": { e: "RCRF", city: [["E"]], road: [["N", "S"]] },
  "2,3": { e: "RRFC", city: [["W"]], road: [["N", "E"]], shield: true },
  "3,3": { e: "RRRR", road: [["N"], ["E"], ["S"], ["W"]], village: true },
  "4,3": { e: "FRFR", road: [["W", "E"]] },
};
// Meeples: [peça, tipo, cor, lado de referência]
const MEEPLES = [
  ["2,0", "city", "verde"], ["1,1", "monastery", "verde"], ["0,0", "road", "verde"],
  ["3,1", "city", "preto"], ["1,0", "road", "preto"], ["4,2", "monastery", "preto"],
  ["0,3", "city", "azul"], ["3,2", "road", "azul"],
  ["1,3", "city", "vermelho"], ["2,2", "road", "vermelho"],
  ["3,3", "road", "amarelo", "S"],
];
const COLORS = { vermelho: "#b8322a", azul: "#2b5ea7", amarelo: "#e8b923", verde: "#2f8a3c", preto: "#1c1a18" };

const DIRS = { N: [0, -1, "S"], E: [1, 0, "W"], S: [0, 1, "N"], W: [-1, 0, "E"] };
const SIDE = { N: 0, E: 1, S: 2, W: 3 };
const key = (x, y) => `${x},${y}`;
const xy = (k) => k.split(",").map(Number);

// 1) bordas batem
for (const [k, t] of Object.entries(T)) {
  const [x, y] = xy(k);
  for (const d of ["E", "S"]) {
    const [dx, dy, opp] = DIRS[d];
    const n = T[key(x + dx, y + dy)];
    if (n && t.e[SIDE[d]] !== n.e[SIDE[opp]]) throw new Error(`borda não bate: ${k} ${d}`);
  }
}

// 2) feições (cidades e estradas) por união
function features(kind) {
  const parent = {};
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const union = (a, b) => { parent[find(a)] = find(b); };
  const node = (k, i) => `${k}#${i}`;
  for (const [k, t] of Object.entries(T)) (t[kind] ?? []).forEach((_, i) => (parent[node(k, i)] = node(k, i)));
  const groupOf = (k, side) => (T[k]?.[kind] ?? []).findIndex((g) => g.includes(side));
  const open = new Set();
  for (const [k, t] of Object.entries(T)) {
    const [x, y] = xy(k);
    (t[kind] ?? []).forEach((g, i) => {
      for (const side of g) {
        const [dx, dy, opp] = DIRS[side];
        const nk = key(x + dx, y + dy);
        const gi = groupOf(nk, opp);
        if (gi >= 0) union(node(k, i), node(nk, gi));
        else open.add(node(k, i));
      }
    });
  }
  const out = {};
  for (const n of Object.keys(parent)) {
    const r = find(n);
    out[r] ??= { nodes: [], tiles: new Set(), open: false };
    out[r].nodes.push(n);
    out[r].tiles.add(n.split("#")[0]);
    if (open.has(n)) out[r].open = true;
  }
  return { list: Object.values(out), rootOf: (k, i) => find(node(k, i)), out };
}

const scores = Object.fromEntries(Object.keys(COLORS).map((c) => [c, 0]));
for (const kind of ["city", "road"]) {
  const { out, rootOf } = features(kind);
  const owners = {};
  for (const [k, type, color, side] of MEEPLES) {
    if (type !== kind) continue;
    const groups = T[k][kind];
    const i = side ? groups.findIndex((g) => g.includes(side)) : 0;
    const r = rootOf(k, i);
    owners[r] ??= {};
    owners[r][color] = (owners[r][color] ?? 0) + 1;
  }
  for (const [r, who] of Object.entries(owners)) {
    const f = out[r];
    const n = f.tiles.size;
    const shields = [...f.tiles].filter((k) => T[k].shield).length;
    const pts = kind === "road" ? n : f.open ? n + shields : 2 * n + 2 * shields;
    const max = Math.max(...Object.values(who));
    for (const [c, m] of Object.entries(who)) if (m === max) scores[c] += pts;
    console.log(kind, [...f.tiles].join(" "), f.open ? "aberta" : "fechada", "→", pts, JSON.stringify(who));
  }
}
for (const [k, type, color] of MEEPLES) {
  if (type !== "monastery") continue;
  const [x, y] = xy(k);
  let n = 1;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && T[key(x + dx, y + dy)]) n++;
  scores[color] += n;
  console.log("mosteiro", k, "→", n, color);
}
console.log(scores);

// ── desenho ──
const S = 100, M = 14;
const out = [];
const add = (s) => out.push(s);
const EDGE_PT = { N: [50, 0], E: [100, 50], S: [50, 100], W: [0, 50] };
const CAP = {
  N: "M0 0 L100 0 Q50 58 0 0 Z", S: "M0 100 L100 100 Q50 42 0 100 Z",
  E: "M100 0 L100 100 Q42 50 100 0 Z", W: "M0 0 L0 100 Q58 50 0 0 Z",
};
const cityPath = (g) => {
  const s = [...g].sort().join("");
  if (g.length === 1) return CAP[g[0]];
  if (s === "NS") return "M0 0 L100 0 Q72 50 100 100 L0 100 Q28 50 0 0 Z";
  if (s === "ES") return "M100 0 L100 100 L0 100 Q42 42 100 0 Z";
  if (s === "SW") return "M0 0 L0 100 L100 100 Q58 42 0 0 Z";
  if (s === "EN") return "M0 0 L100 0 L100 100 Q42 58 0 0 Z";
  if (s === "NW") return "M100 0 L0 0 L0 100 Q58 58 100 0 Z";
  throw new Error("cidade " + s);
};
const roadPath = (g, village) => {
  if (g.length === 1) { const [x, y] = EDGE_PT[g[0]]; return `M${x} ${y} L50 50`; }
  const [a, b] = g.map((d) => EDGE_PT[d]);
  const straight = (a[0] === b[0]) || (a[1] === b[1]);
  return straight ? `M${a[0]} ${a[1]} L${b[0]} ${b[1]}` : `M${a[0]} ${a[1]} Q50 50 ${b[0]} ${b[1]}`;
};
const cityRoof = (cx, cy, s = 1) => `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M-6 0 L-6 -5 L0 -10 L6 -5 L6 0 Z" fill="#e9dcc0" stroke="#5a3b1c" stroke-width="0.8"/><path d="M-7 -5 L0 -11 L7 -5" fill="none" stroke="#9a3b26" stroke-width="2" stroke-linejoin="round"/><rect x="-1.4" y="-4" width="2.8" height="4" fill="#5a3b1c"/></g>`;
const meeple = (cx, cy, color) => {
  const stroke = color === "preto" ? "#e8dcc0" : "#1b120a";
  return `<g transform="translate(${cx} ${cy})"><ellipse cx="0" cy="11.5" rx="9" ry="2.2" fill="#000" opacity="0.28"/><path d="M0 -12.5 C3.6 -12.5 4.6 -9.6 3.6 -7.2 L9.5 -4.4 C12 -3.1 11.4 0.4 8.6 0.1 L5 -0.4 L8.4 10.2 L2.2 10.2 L0 5 L-2.2 10.2 L-8.4 10.2 L-5 -0.4 L-8.6 0.1 C-11.4 0.4 -12 -3.1 -9.5 -4.4 L-3.6 -7.2 C-4.6 -9.6 -3.6 -12.5 0 -12.5 Z" fill="${COLORS[color]}" stroke="${stroke}" stroke-width="1.1" stroke-linejoin="round"/></g>`;
};
const shield = (cx, cy) => `<g transform="translate(${cx} ${cy})"><path d="M-6 -7 L6 -7 L6 -1 C6 4 2.5 6.5 0 8 C-2.5 6.5 -6 4 -6 -1 Z" fill="#2c4f93" stroke="#efe3c6" stroke-width="1.2"/><path d="M-3.5 -2 L3.5 -2 M0 -5 L0 3.5" stroke="#efe3c6" stroke-width="1.3"/></g>`;
// posição do meeple e do brasão em cada peça
const MEEPLE_AT = { "2,0": [76, 74], "1,1": [50, 46], "0,0": [50, 54], "3,1": [26, 28], "1,0": [63, 63], "4,2": [50, 46], "0,3": [50, 18], "3,2": [50, 56], "1,3": [86, 50], "2,2": [38, 62], "3,3": [50, 80] };
const SHIELD_AT = { "3,0": [24, 76], "0,2": [50, 74], "2,3": [12, 30] };

let seed = 5;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
for (const [k, t] of Object.entries(T)) {
  const [x, y] = xy(k);
  add(`<g transform="translate(${M + x * S} ${M + y * S})">`);
  add(`<rect width="100" height="100" fill="url(#campo)"/>`);
  for (let i = 0; i < 7; i++) { const gx = 8 + rnd() * 84, gy = 8 + rnd() * 84; add(`<path d="M${gx.toFixed(1)} ${gy.toFixed(1)} l1.5 -4 M${(gx + 2).toFixed(1)} ${gy.toFixed(1)} l-0.5 -3.5" stroke="#4d6b2a" stroke-width="0.8" opacity="0.6"/>`); }
  for (const g of t.city ?? []) {
    const d = cityPath(g);
    add(`<path d="${d}" fill="url(#cidade)" stroke="#5a3b1c" stroke-width="2.2" stroke-linejoin="round"/>`);
  }
  if (t.city) {
    const spots = { "3,0": [[18, 50], [42, 82]], "2,0": [[82, 40], [58, 84]], "2,1": [[60, 18], [84, 42]], "3,1": [[16, 54], [48, 14]], "0,1": [[30, 90], [68, 90]], "0,2": [[38, 26], [62, 50]], "0,3": [[30, 10], [70, 10]], "1,3": [[92, 24], [92, 78]], "2,3": [[8, 70]] }[k] ?? [];
    for (const [cx, cy] of spots) add(cityRoof(cx, cy + 6, 0.9));
  }
  for (const g of t.road ?? []) {
    const d = roadPath(g);
    add(`<path d="${d}" fill="none" stroke="#5a4a32" stroke-width="11" stroke-linecap="${g.length === 1 ? "butt" : "butt"}"/><path d="${d}" fill="none" stroke="#efe6cf" stroke-width="8"/>`);
  }
  if (t.village) add(`<g transform="translate(50 50)"><rect x="-9" y="-7" width="18" height="14" fill="#d8c8a2" stroke="#5a3b1c" stroke-width="1"/><path d="M-11 -6 L0 -14 L11 -6 Z" fill="#9a3b26" stroke="#5a3b1c" stroke-width="1"/></g>`);
  if (t.monastery) add(`<g transform="translate(50 52)"><rect x="-13" y="-8" width="26" height="18" fill="#e3d6b6" stroke="#5a3b1c" stroke-width="1.2"/><path d="M-16 -7 L0 -19 L16 -7 Z" fill="#9a3b26" stroke="#5a3b1c" stroke-width="1.2"/><path d="M0 -27 L0 -19 M-3 -24 L3 -24" stroke="#5a3b1c" stroke-width="1.6"/><path d="M-3 10 L-3 2 Q0 -2 3 2 L3 10" fill="#5a3b1c"/></g>`);
  if (t.shield) { const [sx, sy] = SHIELD_AT[k]; add(shield(sx, sy)); }
  add(`<rect width="100" height="100" fill="none" stroke="#2a2016" stroke-opacity="0.55" stroke-width="1"/>`);
  add(`</g>`);
}
for (const [k, , color] of MEEPLES) {
  const [x, y] = xy(k);
  const [mx, my] = MEEPLE_AT[k];
  add(meeple(M + x * S + mx, M + y * S + my, color));
}
const W = M * 2 + 5 * S, H = M * 2 + 4 * S;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>
<linearGradient id="campo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9b66c"/><stop offset="1" stop-color="#8f9f58"/></linearGradient>
<linearGradient id="cidade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d7b07a"/><stop offset="1" stop-color="#bf9358"/></linearGradient>
</defs><rect x="${M - 4}" y="${M - 4}" width="${5 * S + 8}" height="${4 * S + 8}" rx="3" fill="#3a2a1a" opacity="0.18"/>${out.join("")}</svg>\n`;
fs.writeFileSync(process.argv[2], svg);
console.log("ok", svg.length);
