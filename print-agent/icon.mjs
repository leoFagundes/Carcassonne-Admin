// Desenha o ícone do programa (comanda dourada num quadrado escuro) direto em
// PNG, sem imagem guardada no repositório.
import fs from "node:fs";
import zlib from "node:zlib";

const DARK = [28, 26, 23];
const GOLD = [230, 197, 107];

/** Cor do ponto (x, y em 0..1) ou null se fora do ícone. */
function shade(x, y) {
  // Quadrado com cantos arredondados
  const r = 0.2;
  const lo = 0.04;
  const hi = 0.96;
  if (x < lo || x > hi || y < lo || y > hi) return null;
  const cx = Math.min(Math.max(x, lo + r), hi - r);
  const cy = Math.min(Math.max(y, lo + r), hi - r);
  if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return null;

  // Comanda com a borda de baixo picotada
  const period = 0.08;
  const tooth = 0.035 * (1 - Math.abs(((x - 0.3) % period) / (period / 2) - 1));
  const inPaper = x >= 0.3 && x <= 0.7 && y >= 0.2 && y <= 0.76 + tooth;
  if (!inPaper) return DARK;
  const line = (y0, x1) => y >= y0 && y <= y0 + 0.045 && x >= 0.37 && x <= x1;
  if (line(0.32, 0.63) || line(0.43, 0.63) || line(0.54, 0.55)) return DARK;
  return GOLD;
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function writeIcon(file, size) {
  const S = 4; // pontos por pixel em cada direção (borda lisa)
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0; // sem filtro
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const c = shade((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 1;
        }
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
}
