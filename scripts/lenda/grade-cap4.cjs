// Capítulo 4 da Lenda: a página do diário (grade de letras) e o marcador vazado.
// Só numa posição os furos mostram a resposta. Imprime a grade para o content.ts.
const HOLES = [[0, 1], [0, 4], [1, 2], [2, 0], [3, 3], [4, 1], [4, 4]]; // ordem de leitura: linha a linha
const WORD = "ESTANTE";
const R = 8, C = 9, AT = [2, 3];
let seed = 20130501;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const POOL = "AAAAEEEEIIIOOOUUSSSRRRNNNTTDDMMCCLLPPGBVFQHZ";
for (;;) {
  const g = Array.from({ length: R }, () => Array.from({ length: C }, () => POOL[Math.floor(rnd() * POOL.length)]));
  HOLES.forEach(([r, c], i) => (g[AT[0] + r][AT[1] + c] = WORD[i]));
  let ok = true;
  for (let r0 = 0; r0 <= R - 5 && ok; r0++) for (let c0 = 0; c0 <= C - 5; c0++) {
    if (r0 === AT[0] && c0 === AT[1]) continue;
    const read = HOLES.map(([r, c]) => g[r0 + r][c0 + c]).join("");
    // nenhuma outra posição lê a palavra nem algo parecido (5+ letras iguais)
    if ([...read].filter((ch, i) => ch === WORD[i]).length >= 4) { ok = false; break; }
  }
  if (ok) { console.log(JSON.stringify(g.map((row) => row.join("")), null, 2)); console.log(JSON.stringify(HOLES)); break; }
}
