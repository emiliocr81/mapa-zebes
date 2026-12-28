// Crea PNG de prueba (sin contenido del juego). Uso: node make-png.mjs salida.png ancho alto [tipoColor=2]
// Alterna los cinco filtros PNG para ejercitar todo el decodificador.
import { createWriteStream } from 'node:fs';
import { createDeflate, crc32 } from 'node:zlib';
import { once } from 'node:events';
const [out, W, H, C = '2'] = process.argv.slice(2);
const w = +W, h = +H, color = +C, bpp = { 0: 1, 2: 3, 3: 1, 6: 4 }[color];
const f = createWriteStream(out);
const chunk = (t, d) => {
  const b = Buffer.alloc(d.length + 12);
  b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8);
  f.write(b);
};
f.write(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = color; chunk('IHDR', ih);
if (color === 3) chunk('PLTE', Buffer.from(Array.from({ length: 256 }, (_, i) => [i, (i * 3) & 255, 255 - i]).flat()));
const z = createDeflate({ level: 3 });
z.on('data', (d) => chunk('IDAT', d));
let prev = new Uint8Array(w * bpp);
for (let y = 0; y < h; y++) {
  const cur = new Uint8Array(w * bpp);
  for (let x = 0; x < w; x++) {
    const cx = x >> 8, cy = y >> 8, i = x * bpp;
    if ((cx * 5 + cy * 3) % 4 === 0) continue; // salas vacías
    const edge = (x & 255) < 6 || (y & 255) < 6;
    for (let k = 0; k < Math.min(3, bpp); k++) cur[i + k] = edge ? 240 : (((x >> 3) ^ (y >> 3)) * (k + 3) + cx * 40 * k + cy * 25) & 255;
    if (bpp === 4) cur[i + 3] = 255;
  }
  const flt = y % 5, row = Buffer.alloc(w * bpp + 1); row[0] = flt;
  for (let i = 0; i < cur.length; i++) {
    const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
    let p = 0;
    if (flt === 1) p = a; else if (flt === 2) p = b; else if (flt === 3) p = (a + b) >> 1;
    else if (flt === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    row[i + 1] = cur[i] - p;
  }
  if (!z.write(row)) await once(z, 'drain');
  prev = cur;
}
z.end(); await once(z, 'end');
chunk('IEND', Buffer.alloc(0)); f.end(); await once(f, 'finish');
