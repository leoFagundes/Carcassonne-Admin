// Gravura do capítulo 1: a cidade velha no morro, duas muralhas, a ponte velha sobre o rio. Traço de tinta, fundo transparente.
const fs = require("fs");
let seed = 77123;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const j = (a) => (rnd() - 0.5) * 2 * a;
const f = (n) => n.toFixed(1);
const INK = "#2e2114";
const W = 640, H = 270;
const out = [];
const LETTERS = process.argv[3] === "letras";
// letra miúda (só a lente lê): no lugar de cada erro
const GLYPHS = {
  C: [[[1, 0.15], [0.7, 0], [0.3, 0], [0, 0.3], [0, 0.7], [0.3, 1], [0.7, 1], [1, 0.85]]],
  I: [[[0.5, 0], [0.5, 1]], [[0.2, 0], [0.8, 0]], [[0.2, 1], [0.8, 1]]],
  T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  "É": [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.75, 0.5]], [[0.3, -0.2], [0.75, -0.5]]],
};
const tiny = (x, y, ch) => { if (!LETTERS) return; const w = 2.2, h = 3.0, x0 = x - w / 2, y0 = y - h; const d = GLYPHS[ch].map((pl) => "M" + pl.map(([u, v]) => `${(x0 + u * w).toFixed(2)} ${(y0 + v * h).toFixed(2)}`).join(" L")).join(" "); out.push(`<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.42" stroke-linecap="round" stroke-linejoin="round"/>`); };
const P = (d, o = {}) => out.push(`<path d="${d}" fill="${o.fill ?? "none"}" stroke="${o.none ? "none" : INK}" stroke-width="${o.w ?? 1}" stroke-opacity="${o.op ?? 0.88}" stroke-linecap="round" stroke-linejoin="round"/>`);
// traço à mão: reta com o meio levemente fora
const L = (x1, y1, x2, y2, o = {}) => { const a = o.wob ?? Math.min(1.2, Math.hypot(x2 - x1, y2 - y1) / 60); P(`M${f(x1 + j(0.3))} ${f(y1 + j(0.3))} Q${f((x1 + x2) / 2 + j(a))} ${f((y1 + y2) / 2 + j(a))} ${f(x2 + j(0.3))} ${f(y2 + j(0.3))}`, o); };
const poly = (pts, o = {}) => { P(`M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")} Z`, { ...o, none: true, fill: "#fff" }); for (let i = 0; i < pts.length; i++) { const [a, b] = [pts[i], pts[(i + 1) % pts.length]]; if (o.skip?.includes(i)) continue; L(a[0], a[1], b[0], b[1], o); } };

// relevo
const crest = (x) => 186 - 40 * Math.exp(-(((x - 320) / 210) ** 4)) - 6 * Math.exp(-(((x - 300) / 70) ** 2)) + Math.sin(x / 19) * 0.8;
const outerB = (x) => crest(x) - 1;
const innerB = (x) => crest(x) - 24 - 4 * Math.exp(-(((x - 300) / 120) ** 2));

// ── céu ──
for (const [cx, cy, len, rows] of [[480, 34, 130, 4], [140, 46, 90, 3], [590, 72, 50, 2]]) for (let r = 0; r < rows; r++) { const l = len * (1 - r * 0.2), x = cx - l / 2 + j(8), y = cy + r * 4.5; P(`M${f(x)} ${f(y)} Q${f(x + l / 2)} ${f(y - 2.5 + j(1))} ${f(x + l)} ${f(y + j(0.6))}`, { w: 0.55, op: 0.32 }); }
for (const [x, y, s] of [[286, 34, 6], [301, 41, 4.5], [314, 31, 5.5], [92, 76, 4.5]]) P(`M${x - s} ${y} Q${x - s / 2} ${y - s * 0.6} ${x} ${y + 0.5} Q${x + s / 2} ${y - s * 0.6} ${x + s} ${y}`, { w: 0.8, op: 0.7 });
// montanhas ao longe
const mt = (x) => 132 + Math.sin(x / 51) * 9 + Math.sin(x / 17 + 1) * 3.5;
let m = ""; for (let x = 0; x <= W; x += 12) m += `${x ? " L" : "M"}${x} ${f(mt(x) + j(1))}`; P(m, { w: 0.65, op: 0.3 });
for (let x = 6; x < W; x += 6) { const y = mt(x); if (Math.sin(x / 51) > -0.2) L(x, y + 2, x - 4, y + 7, { w: 0.4, op: 0.16, wob: 0.3 }); }

// ── morro ──
let hp = ""; for (let x = -4; x <= W + 4; x += 6) hp += `${hp ? " L" : "M"}${f(x)} ${f(Math.min(222, crest(x) + 2 + (Math.abs(x - 320) > 250 ? (Math.abs(x - 320) - 250) * 0.35 : 0)))}`;
P(hp + ` L${W + 4} 280 L-4 280 Z`, { fill: "#fff", w: 0.95, op: 0.8 });
for (let x = 330; x < 630; x += 4.5) { const top = crest(x) + 8; for (let y = top + rnd() * 6; y < 220; y += 8 + rnd() * 7) L(x, y, x - 5, y + 6, { w: 0.45, op: 0.26 + Math.min(0.14, (x - 330) / 2000), wob: 0.4 }); }
for (let x = 40; x < 330; x += 10) { const top = crest(x) + 12; for (let y = top + rnd() * 10; y < 218; y += 15 + rnd() * 9) L(x, y, x - 3, y + 4, { w: 0.4, op: 0.18, wob: 0.3 }); }

// o terreno entre as duas muralhas (sem ele, o céu aparece na faixa)
{ let d = ""; for (let x = 118; x <= 534; x += 4) d += `${d ? " L" : "M"}${f(x)} ${f(innerB(x) - 2)}`; for (let x = 534; x >= 118; x -= 4) d += ` L${f(x)} ${f(crest(x) + 3)}`; P(d + " Z", { none: true, fill: "#fff" }); for (let x = 124; x < 530; x += 6) L(x, innerB(x) + 2, x - 2, innerB(x) + 5, { w: 0.35, op: 0.22, wob: 0 }); }
// ── peças ──
function wallSeg(x1, x2, bf, h, merlon = 4.5) {
  const b1 = bf(x1), b2 = bf(x2), t1 = b1 - h, t2 = b2 - h;
  poly([[x1, b1], [x1, t1], [x2, t2], [x2, b2]], { w: 0.85, skip: [3] });
  const ty = (x) => t1 + ((t2 - t1) * (x - x1)) / (x2 - x1);
  let d = "";
  for (let x = x1 + 1.5; x < x2 - merlon; x += merlon * 2) d += `M${f(x)} ${f(ty(x))} L${f(x)} ${f(ty(x) - 3.2)} L${f(x + merlon)} ${f(ty(x + merlon) - 3.2)} L${f(x + merlon)} ${f(ty(x + merlon))} `;
  P(d, { fill: "#fff", w: 0.75 });
  for (let k = 1; k * 4 < h - 1; k++) L(x1 + 1, t1 + k * 4, x2 - 1, t2 + k * 4, { w: 0.32, op: 0.26, wob: 0.5 });
  // sombra na base
  for (let x = x1 + 3; x < x2 - 2; x += 3) L(x, bf(x) - 3.5, x + 1.5, bf(x) - 0.5, { w: 0.35, op: 0.3, wob: 0.1 });
}
function round(x, bf, w, h, roof, flat = false) {
  const base = bf(x), top = base - h, l = x - w / 2, r = x + w / 2;
  poly([[l, base], [l, top], [r, top], [r, base]], { w: 1, skip: [3] });
  for (let k = 0; k < 4; k++) { const xx = r - 0.8 - k * (w / 11); L(xx, top + 3, xx, base - 1, { w: 0.42, op: 0.48 - k * 0.09, wob: 0.3 }); }
  L(x - w * 0.18, top + h * 0.32, x - w * 0.18, top + h * 0.32 + Math.max(3, h * 0.15), { w: 1.1, op: 0.85, wob: 0 });
  if (flat) { let d = ""; for (let xx = l + 0.5; xx < r - 1.5; xx += 3.6) d += `M${f(xx)} ${f(top)} L${f(xx)} ${f(top - 2.8)} L${f(xx + 1.8)} ${f(top - 2.8)} L${f(xx + 1.8)} ${f(top)} `; P(d, { fill: "#fff", w: 0.75 }); return; }
  // mata-cães: uma faixa com mísulas
  poly([[l - 1.6, top], [l - 1.6, top - 3], [r + 1.6, top - 3], [r + 1.6, top]], { w: 0.8 });
  for (let xx = l; xx <= r; xx += 2.4) L(xx, top, xx, top - 3, { w: 0.35, op: 0.5, wob: 0 });
  const apex = [x + j(0.4), top - 3 - roof];
  poly([[l - 2.4, top - 3], apex, [r + 2.4, top - 3]], { w: 1, skip: [2] });
  for (let k = 1; k < 7; k++) { const xx = l - 2.4 + ((w + 4.8) * k) / 7; L(apex[0], apex[1] + 2, xx, top - 3.4, { w: 0.38, op: 0.22 + (k > 3 ? 0.3 : 0), wob: 0.2 }); }
  L(apex[0], apex[1], apex[0], apex[1] - 4, { w: 0.7, wob: 0 });
}
function square(x, bf, w, h) {
  const base = bf(x), top = base - h;
  poly([[x - w / 2, base], [x - w / 2, top], [x + w / 2, top], [x + w / 2, base]], { w: 0.95, skip: [3] });
  let d = ""; for (let xx = x - w / 2 + 0.5; xx < x + w / 2 - 1.5; xx += 3.6) d += `M${f(xx)} ${f(top)} L${f(xx)} ${f(top - 3)} L${f(xx + 1.8)} ${f(top - 3)} L${f(xx + 1.8)} ${f(top)} `; P(d, { fill: "#fff", w: 0.75 });
  for (let k = 0; k < 3; k++) L(x + w / 2 - 1 - k * 1.5, top + 2, x + w / 2 - 1 - k * 1.5, base - 1, { w: 0.4, op: 0.4, wob: 0.2 });
  for (let k = 1; k * 4 < h; k++) L(x - w / 2 + 1, top + k * 4, x + w / 2 - 1, top + k * 4, { w: 0.3, op: 0.25, wob: 0.2 });
  L(x - 1, top + h * 0.35, x - 1, top + h * 0.35 + 4, { w: 1, op: 0.8, wob: 0 });
}

// ── muralha de dentro (atrás) ──
const inner = [[128, "r", 34, 22], [158, "r", 30, 19], [190, "r", 38, 24], [222, "s", 28], [258, "r", 60, 28], [350, "r", 64, 30], [380, "r", 32, 20], [470, "r", 36, 23], [500, "s", 26], [524, "r", 38, 25]];
for (let i = 0; i < inner.length - 1; i++) wallSeg(inner[i][0], inner[i + 1][0], innerB, 22);
// castelo (no meio) e basílica (à direita)
const cb = innerB(304);
poly([[266, cb], [266, cb - 52], [342, cb - 52], [342, cb]], { w: 1, skip: [3] });
for (let y = cb - 48; y < cb - 1; y += 4) L(267, y, 341, y, { w: 0.32, op: 0.26, wob: 0.4 });
for (const xx of [282, 296, 312, 326]) { L(xx, cb - 40, xx, cb - 34, { w: 1, op: 0.8, wob: 0 }); }
square(304, (x) => cb - 52, 18, 22);
const bb = innerB(422);
// vidro de vitral: miolo cinza-claro (sai escuro na gravura) com a rede de chumbo em losangos
const GLASS = "#e2dccf";
function lancet(cx, top, sill, w) {
  const l = cx - w / 2, r = cx + w / 2, spring = top + w * 0.9;
  P(`M${f(l)} ${f(sill)} L${f(l)} ${f(spring)} Q${f(l)} ${f(top + w * 0.2)} ${f(cx)} ${f(top)} Q${f(r)} ${f(top + w * 0.2)} ${f(r)} ${f(spring)} L${f(r)} ${f(sill)} Z`, { fill: GLASS, w: 0.7 });
  let d = "";
  for (let y = spring - w; y < sill; y += 2.4) {
    const y1 = Math.max(spring, y), y2 = Math.min(sill, y + w);
    if (y2 > y1 + 0.4) d += `M${f(l + (y1 - y))} ${f(y1)} L${f(l + (y2 - y))} ${f(y2)} M${f(r - (y1 - y))} ${f(y1)} L${f(r - (y2 - y))} ${f(y2)} `;
  }
  P(d, { w: 0.28, op: 0.55 });
  L(cx, top + 1, cx, sill, { w: 0.35, op: 0.7, wob: 0 });
  L(l - 0.8, sill + 0.5, r + 0.8, sill + 0.5, { w: 0.6, op: 0.8, wob: 0 });
}
// fachada, contrafortes com pináculo e frontão
poly([[394, bb - 2], [394, bb - 34], [452, bb - 34], [452, bb - 2]], { w: 0.9, skip: [3] });
for (let y = bb - 30; y < bb - 3; y += 4) for (const [a, b] of [[399, 400], [444, 447]]) L(a, y, b, y, { w: 0.3, op: 0.3, wob: 0 });
for (const x of [394, 452]) {
  poly([[x - 2.5, bb - 2], [x - 2.5, bb - 36], [x + 2.5, bb - 36], [x + 2.5, bb - 2]], { w: 0.8, skip: [3] });
  poly([[x - 2.8, bb - 36], [x, bb - 43], [x + 2.8, bb - 36]], { w: 0.7, skip: [2] });
  for (let k = 0; k < 2; k++) L(x + 1.6 - k * 0.9, bb - 35, x + 1.6 - k * 0.9, bb - 3, { w: 0.35, op: 0.45, wob: 0 });
}
poly([[391, bb - 34], [422, bb - 52], [455, bb - 34]], { w: 0.9, skip: [2] });
for (let k = 1; k < 8; k++) L(422, bb - 51, 391 + (64 * k) / 8, bb - 34.5, { w: 0.32, op: 0.28, wob: 0.2 });
L(422, bb - 52, 422, bb - 57, { w: 0.6, wob: 0 }); L(420, bb - 55.3, 424, bb - 55.3, { w: 0.6, wob: 0 });
// vitrais: dois pares de lancetas, cada par sob um arco
for (const c of [407.5, 436.5]) {
  P(`M${f(c - 9)} ${f(bb - 23)} Q${f(c - 9)} ${f(bb - 31.5)} ${f(c)} ${f(bb - 32)} Q${f(c + 9)} ${f(bb - 31.5)} ${f(c + 9)} ${f(bb - 23)}`, { w: 0.55, op: 0.7 });
  lancet(c - 4, bb - 29, bb - 12, 5.2);
  lancet(c + 4, bb - 29, bb - 12, 5.2);
}
// portal ogival com arquivolta e porta de tábuas
P(`M415 ${f(bb - 2)} L415 ${f(bb - 10)} Q415 ${f(bb - 16.5)} 422 ${f(bb - 18)} Q429 ${f(bb - 16.5)} 429 ${f(bb - 10)} L429 ${f(bb - 2)}`, { w: 0.7, op: 0.75 });
P(`M417 ${f(bb - 2)} L417 ${f(bb - 9.5)} Q417 ${f(bb - 14.5)} 422 ${f(bb - 15.6)} Q427 ${f(bb - 14.5)} 427 ${f(bb - 9.5)} L427 ${f(bb - 2)} Z`, { fill: GLASS, w: 0.8 });
for (const x of [419.5, 422, 424.5]) L(x, bb - 14, x, bb - 2.4, { w: 0.3, op: 0.6, wob: 0 });
// rosácea
// ERRO 3: a basílica sem rosácea (o lugar dela, acima do portal, fica liso)
tiny(422, bb - 22.5, "T");
for (const t of inner) t[1] === "r" ? round(t[0], innerB, 11 + (t[2] > 50 ? 4 : 0), t[2], t[3]) : square(t[0], innerB, 12, t[2]);

// ── muralha de fora (na frente) ──
const outer = [[92, "r", 24, 13], [124, "r", 21, 12], [156, "f", 22], [190, "r", 21, 12], [226, "r", 23, 13], [262, "f", 20], [290, "g"], [330, "g"], [362, "f", 22], [398, "r", 22, 12], [434, "f", 21], [468, "r", 23, 13], [504, "r", 21, 12], [538, "r", 23, 13], [566, "r", 25, 14]];
for (let i = 0; i < outer.length - 1; i++) if (!(outer[i][1] === "g" && outer[i + 1][1] === "g")) wallSeg(outer[i][0], outer[i + 1][0], outerB, 15, 4);
// uma torre girada a partir da base (as "torres tortas")
const leaning = (x, deg, draw) => { const at = out.length; draw(); const t = out.splice(at); out.push(`<g transform="rotate(${deg} ${x} ${f(outerB(x))})">${t.join("")}</g>`); };
for (const t of outer) if (t[1] === "r") t[0] === 226 ? leaning(226, 7, () => round(t[0], outerB, 10, t[2], t[3])) : round(t[0], outerB, 10, t[2], t[3]); else if (t[1] === "f") round(t[0], outerB, 10, t[2], 0, true);
// ERRO 1: um trecho de terceira muralha, baixo, na encosta
{ const third = (x) => outerB(x) + 16; wallSeg(392, 486, third, 9, 3.5); round(392, third, 8, 15, 9); round(486, third, 8, 15, 9); tiny(440, third(440) - 1.4, "C"); }
// a porta e a torre torta ao lado dela
const gb = outerB(310);
poly([[298, gb], [298, gb - 17], [322, gb - 17], [322, gb]], { w: 1, skip: [3] });
P(`M304 ${f(gb)} L304 ${f(gb - 8)} Q310 ${f(gb - 16)} 316 ${f(gb - 8)} L316 ${f(gb)}`, { fill: "#fff", w: 1 });
for (let y = gb - 10; y < gb; y += 2) L(305, y, 315, y, { w: 0.3, op: 0.4, wob: 0 });
// a torre da porta, torta: pende para fora
leaning(290, -8, () => round(290, outerB, 15, 40, 26));
// ERRO 2: a porta com uma torre só (a da direita falta; um trecho de muralha no lugar)
wallSeg(322, 344, outerB, 15, 4);
// a letra vai no muro entre as duas torres tortas
tiny(245, outerB(245) - 7, "I");
// caminho até a porta
P(`M307 ${f(gb + 1)} C312 ${f(gb + 12)} 292 ${f(gb + 18)} 300 ${f(gb + 28)} S326 ${f(gb + 40)} 312 ${f(gb + 52)}`, { w: 0.65, op: 0.55 });
P(`M314 ${f(gb + 1)} C320 ${f(gb + 12)} 300 ${f(gb + 18)} 310 ${f(gb + 28)} S338 ${f(gb + 40)} 326 ${f(gb + 52)}`, { w: 0.65, op: 0.55 });

// ── vegetação ──
function cypress(x, y, h) { P(`M${x} ${y} Q${f(x - 4.2)} ${f(y - h * 0.45)} ${f(x + j(0.5))} ${y - h} Q${f(x + 4.2)} ${f(y - h * 0.45)} ${x} ${y} Z`, { fill: "#fff", w: 0.8 }); for (let k = 3; k < h - 1; k += 2.6) L(x + 0.2, y - k, x + 2.6, y - k + 1.6, { w: 0.4, op: 0.55, wob: 0 }); }
function bush(x, y, r) { let d = `M${f(x - r)} ${y}`; for (let a = 0; a < 5; a++) { const x0 = x - r + (2 * r * a) / 5, x1 = x0 + (2 * r) / 5; d += ` Q${f(x0 + r / 5 + j(1))} ${f(y - r * (1.15 + j(0.2)))} ${f(x1)} ${f(y - r * 0.4 + j(0.5))}`; } d += ` L${f(x + r)} ${y}`; P(d, { fill: "#fff", w: 0.7, op: 0.75 }); for (let k = 0; k < 5; k++) L(x + r * 0.1 + k * 1.8, y - r * 0.55, x + r * 0.1 + k * 1.8 - 2, y - 0.5, { w: 0.35, op: 0.45, wob: 0 }); }
for (const [x, h] of [[64, 22], [74, 16], [244, 17], [378, 15], [584, 21], [596, 15]]) cypress(x, crest(x) + 14 + (Math.abs(x - 320) > 250 ? (Math.abs(x - 320) - 250) * 0.35 : 0), h);
for (const [x, dy, r] of [[110, 18, 7], [146, 22, 6], [206, 20, 7], [270, 26, 6], [410, 22, 8], [452, 18, 6], [520, 24, 8], [612, 14, 7], [26, 30, 8]]) bush(x, Math.min(224, crest(x) + dy), r);

// ── rio e ponte velha ──
P(`M-4 232 C120 226 250 236 380 230 S560 234 644 228 L644 280 L-4 280 Z`, { fill: "#fff", w: 0.9, op: 0.75 });
for (let y = 240; y < 268; y += 4.5) for (let x = 4 + ((y * 7) % 13); x < W; x += 22 + rnd() * 34) P(`M${f(x)} ${f(y)} q3 -1.4 6 0 t6 0`, { w: 0.42, op: 0.26 + rnd() * 0.08 });
// ERRO 4: a ponte velha desenhada de madeira (cavaletes de tábua, não arcos de pedra)
const bx1 = 14, bx2 = 262, water = 250, posts = 12, gap = (bx2 - bx1) / posts;
// tabuleiro com uma corcova leve, de ponte velha
const deckY = (x) => 227 - 5 * Math.sin((Math.PI * (x - bx1)) / (bx2 - bx1)), TH = 6, RAIL = 7.5;
const xs = []; for (let x = bx1; x <= bx2 + 0.01; x += 4) xs.push(x);
const lx = bx1 + 6.5 * gap;
// cavaletes: pernas abertas, travessa no alto e cruz de São André entre um e outro (atrás do tabuleiro)
for (let k = 0; k <= posts; k++) {
  const x = bx1 + k * gap, top = deckY(x) + TH;
  L(x - 1.3, top, x - 3, water + 2, { w: 0.9, wob: 0.25 });
  L(x + 1.3, top, x + 3, water + 2, { w: 0.9, wob: 0.25 });
  L(x - 3.5, top + 1.6, x + 3.5, top + 1.6, { w: 0.7, wob: 0 });
  L(x - 2.4, (top + water) / 2 + 2, x + 2.4, (top + water) / 2 + 2, { w: 0.45, op: 0.7, wob: 0 });
  if (k < posts) {
    const x2 = x + gap, t2 = deckY(x2) + TH;
    L(x + 2.2, top + 3, x2 - 2.2, water - 6, { w: 0.45, op: 0.55, wob: 0.2 });
    L(x2 - 2.2, t2 + 3, x + 2.2, water - 6, { w: 0.45, op: 0.55, wob: 0.2 });
  }
  // reflexo das pernas na água
  for (let r = 0; r < 3; r++) { const y = water + 4.5 + r * 3.2, s = 3.6 - r * 0.8; P(`M${f(x - s + j(0.6))} ${f(y)} q${f(s / 2)} -1 ${f(s)} 0 t${f(s)} 0`, { w: 0.4, op: 0.34 - r * 0.07 }); }
}
// tabuleiro: borda das tábuas, com as pontas das pranchas à vista
P(`M${xs.map((x) => `${f(x)} ${f(deckY(x))}`).join(" L")} L${xs.slice().reverse().map((x) => `${f(x)} ${f(deckY(x) + TH)}`).join(" L")} Z`, { fill: "#fff", w: 0.9 });
for (let x = bx1 + 2; x < bx2 - 1; x += 3.4) if (Math.abs(x - lx) > 2.6) L(x, deckY(x) + 0.5, x, deckY(x) + TH - 0.5, { w: 0.32, op: 0.45, wob: 0 });
P(`M${xs.map((x) => `${f(x)} ${f(deckY(x) + TH + 1.2)}`).join(" L")}`, { w: 0.35, op: 0.35 });
// guarda-corpo: corrimão, travessa do meio, prumos e uma diagonal por vão
P(`M${xs.map((x) => `${f(x)} ${f(deckY(x) - RAIL)}`).join(" L")}`, { w: 0.8 });
P(`M${xs.map((x) => `${f(x)} ${f(deckY(x) - RAIL / 2)}`).join(" L")}`, { w: 0.45, op: 0.6 });
for (let k = 0; k <= posts * 2; k++) { const x = bx1 + (k * gap) / 2; L(x, deckY(x) - RAIL - 1, x, deckY(x), { w: k % 2 ? 0.45 : 0.7, op: 0.85, wob: 0 }); }
for (let k = 0; k < posts * 2; k++) { const a = bx1 + (k * gap) / 2, b = a + gap / 2; k % 2 ? L(a, deckY(a) - RAIL / 2, b, deckY(b), { w: 0.35, op: 0.5, wob: 0 }) : L(a, deckY(a), b, deckY(b) - RAIL / 2, { w: 0.35, op: 0.5, wob: 0 }); }
// cabeceira na margem direita
P(`M${f(bx2)} ${f(deckY(bx2))} Q${f(bx2 + 8)} ${f(deckY(bx2) + 1)} ${f(bx2 + 16)} 233`, { w: 0.7, op: 0.7 });
for (let k = 0; k < 4; k++) L(bx2 + 3 + k * 3, deckY(bx2) + 3 + k * 1.2, bx2 + 1 + k * 3, deckY(bx2) + 7 + k * 1.2, { w: 0.35, op: 0.4, wob: 0 });
// a letra desce no tabuleiro para o acento não encostar na borda de cima
tiny(lx, deckY(lx) + 5.2, "É");
// juncos na margem da frente
for (let x = 296; x < W - 4; x += 7 + rnd() * 12) { const y = 268 + j(1.5), h = 5 + rnd() * 5; P(`M${f(x)} ${f(y)} q${f(-1 + j(1))} ${f(-h * 0.6)} ${f(-2.5)} ${f(-h)} M${f(x + 1.5)} ${f(y)} q${f(0.5 + j(1))} ${f(-h * 0.7)} ${f(2.5)} ${f(-h * 1.1)}`, { w: 0.5, op: 0.5 }); }

fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${out.join("")}</svg>\n`);
console.log(out.length);
