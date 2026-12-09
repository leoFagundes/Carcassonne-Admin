// Ícone do programa de impressão: uma comanda dourada com o meeple, ocupando
// o quadrado inteiro (visível na barra de tarefas escura ou clara). Gera o
// print-agent/icon.ico (16 a 256 px) a partir do desenho abaixo; o build usa
// esse .ico. Rodar de novo só ao mudar o desenho: `node make-icon.mjs`.
// Precisa do sharp (já instalado na raiz do site).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.join(here, "..", "package.json"))("sharp");

// Comanda: topo arredondado, base em serrinha. Tamanhos pequenos: sem as
// linhas, meeple maior (lê melhor em 16–32 px).
function svg(size) {
  const small = size <= 32;
  const teeth = small ? 4 : 5;
  const left = 30, right = 226, top = 8, bottom = 248, tooth = small ? 22 : 18, r = 26;
  const step = (right - left) / teeth;
  let zig = "";
  for (let i = teeth - 1; i >= 0; i--) zig += ` L${left + step * i + step / 2} ${bottom - tooth} L${left + step * i} ${bottom}`;
  const receipt = `M${left} ${top + r} Q${left} ${top} ${left + r} ${top} L${right - r} ${top} Q${right} ${top} ${right} ${top + r} L${right} ${bottom}${zig} Z`;
  // Meeple num quadro 100×100, posto em cima da comanda
  const meeple =
    "M50 4 C59 4 65 11 65 20 C65 26 62 30 59 33 C66 35 74 38 86 44 C93 47 96 51 95 55 C94 60 89 61 82 60 L70 58 C72 68 78 80 84 90 C87 95 84 98 79 98 L60 98 C57 98 55 96 54 93 L50 82 L46 93 C45 96 43 98 40 98 L21 98 C16 98 13 95 16 90 C22 80 28 68 30 58 L18 60 C11 61 6 60 5 55 C4 51 7 47 14 44 C26 38 34 35 41 33 C38 30 35 26 35 20 C35 11 41 4 50 4 Z";
  const m = small ? { s: 1.62, x: 47, y: 44 } : { s: 1.34, x: 61, y: 34 };
  const lines = small
    ? ""
    : `<rect x="66" y="178" width="124" height="14" rx="7" fill="#2b1c08"/><rect x="66" y="204" width="84" height="14" rx="7" fill="#2b1c08" opacity="0.75"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 256 256">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4dc92"/><stop offset="1" stop-color="#d4a94a"/></linearGradient></defs>
  <path d="${receipt}" fill="url(#g)" stroke="#5a3f12" stroke-width="${small ? 8 : 5}" stroke-linejoin="round"/>
  <path d="${meeple}" transform="translate(${m.x} ${m.y}) scale(${m.s})" fill="#2b1c08"/>
  ${lines}
</svg>`;
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = await Promise.all(sizes.map((s) => sharp(Buffer.from(svg(s))).png().toBuffer()));

// .ico com as imagens PNG dentro (Windows Vista em diante)
const head = Buffer.alloc(6 + sizes.length * 16);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + i * 16;
  head[o] = s === 256 ? 0 : s;
  head[o + 1] = s === 256 ? 0 : s;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
fs.writeFileSync(path.join(here, "icon.ico"), Buffer.concat([head, ...pngs]));
if (process.argv.includes("--preview")) for (const [i, s] of sizes.entries()) fs.writeFileSync(path.join(process.argv.at(-1), `icon-${s}.png`), pngs[i]);
console.log("icon.ico gerado:", sizes.join(", "), "px");
