// Ícones do programa a partir do icon.ico (o mesmo da pasta public do site):
// o .ico vai inteiro para o .exe; a janela usa o de 256 px; a bandeja, o de
// 32 px, e uma cópia dele com uma bolinha vermelha (impressora com problema).
import fs from "node:fs";
import zlib from "node:zlib";

/** As imagens PNG de dentro do .ico, por tamanho. */
function readIco(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt16LE(0) !== 0 || b.readUInt16LE(2) !== 1) throw new Error(`${file} não é um .ico`);
  const images = new Map();
  for (let i = 0; i < b.readUInt16LE(4); i++) {
    const o = 6 + i * 16;
    const size = b[o] || 256;
    const data = b.subarray(b.readUInt32LE(o + 12), b.readUInt32LE(o + 12) + b.readUInt32LE(o + 8));
    if (data.subarray(0, 4).toString("hex") === "89504e47") images.set(size, data);
  }
  return images;
}

/** PNG RGBA 8 bits (o que os .ico atuais usam) → pixels. */
function decodePng(png) {
  let pos = 8;
  let w = 0, h = 0;
  const idat = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString("ascii", pos + 4, pos + 8);
    const data = png.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error("PNG do ícone precisa ser RGBA 8 bits, sem entrelaçar");
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + x] = (v + pred) & 0xff;
    }
  }
  return { w, h, rgba: out };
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

function encodePng({ w, h, rgba }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Bolinha vermelha com borda branca no canto de cima (borda lisa). */
function withAlertDot({ w, h, rgba }) {
  const out = Buffer.from(rgba);
  const cx = 0.76, cy = 0.24, ring = 0.25, dot = 0.19, S = 4;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      let red = 0, white = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const d = ((px + (sx + 0.5) / S) / w - cx) ** 2 + ((py + (sy + 0.5) / S) / h - cy) ** 2;
          if (d <= dot ** 2) red++;
          else if (d <= ring ** 2) white++;
        }
      const cover = (red + white) / (S * S);
      if (!cover) continue;
      const o = (py * w + px) * 4;
      const col = [0, 1, 2].map((k) => (red * [232, 64, 52][k] + white * 255) / (red + white));
      const a0 = out[o + 3] / 255;
      const a = cover + a0 * (1 - cover);
      for (let k = 0; k < 3; k++) out[o + k] = Math.round((col[k] * cover + out[o + k] * a0 * (1 - cover)) / a);
      out[o + 3] = Math.round(a * 255);
    }
  return { w, h, rgba: out };
}

/** icon.ico → icon.ico (o .exe), icon.png (janela), tray.png e tray-alerta.png (bandeja). */
export function writeIcons(icoFile, outDir) {
  const images = readIco(icoFile);
  const pick = (size) => images.get(size) ?? [...images.entries()].sort((a, b) => Math.abs(a[0] - size) - Math.abs(b[0] - size))[0]?.[1];
  const big = pick(256);
  const tray = pick(32);
  if (!big || !tray) throw new Error(`${icoFile} não tem imagens PNG`);
  fs.copyFileSync(icoFile, `${outDir}/icon.ico`);
  fs.writeFileSync(`${outDir}/icon.png`, big);
  fs.writeFileSync(`${outDir}/tray.png`, tray);
  fs.writeFileSync(`${outDir}/tray-alerta.png`, encodePng(withAlertDot(decodePng(tray))));
}
