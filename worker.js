// Decodifica un PNG enorme fila por fila y lo guarda como pirámide de mosaicos.
// Nunca mantiene la imagen completa en memoria (el mapa de Zebes serían ~970 MB).
importScripts('db.js');

const T = 512;

onmessage = async (e) => {
  try {
    const meta = await importPng(e.data.file, e.data.known);
    postMessage({ type: 'done', meta });
  } catch (err) {
    postMessage({ type: 'error', message: err.userMessage || '', detail: String(err && err.message || err) });
  }
};

function fail(msg) { const e = new Error(msg); e.userMessage = msg; return e; }

function parsePng(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (u8.length < 33 || sig.some((b, i) => u8[i] !== b)) {
    throw fail('Ese archivo no es un PNG. Elige el mapa que descargaste, desde Archivos y no desde Fotos.');
  }
  const png = { idat: [], palette: null };
  let p = 8, ended = false;
  while (p + 12 <= u8.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...u8.subarray(p + 4, p + 8)), d = p + 8;
    if (d + len + 4 > u8.length) break;
    if (type === 'IHDR') {
      png.w = dv.getUint32(d); png.h = dv.getUint32(d + 4);
      png.depth = u8[d + 8]; png.color = u8[d + 9]; png.interlace = u8[d + 12];
    } else if (type === 'PLTE') png.palette = u8.subarray(d, d + len);
    else if (type === 'IDAT') png.idat.push(u8.subarray(d, d + len));
    else if (type === 'IEND') { ended = true; break; }
    p = d + len + 4;
  }
  if (!ended) throw fail('La descarga quedó incompleta. Descarga el mapa otra vez.');
  if (png.interlace) throw fail('Este PNG es entrelazado y la app no puede leerlo.');
  return png;
}

function unfilter(f, cur, prev, bpp) {
  const n = cur.length;
  if (f === 0) return;
  if (f === 1) { for (let i = bpp; i < n; i++) cur[i] += cur[i - bpp]; return; }
  if (f === 2) { for (let i = 0; i < n; i++) cur[i] += prev[i]; return; }
  if (f === 3) {
    for (let i = 0; i < bpp; i++) cur[i] += prev[i] >> 1;
    for (let i = bpp; i < n; i++) cur[i] += (cur[i - bpp] + prev[i]) >> 1;
    return;
  }
  if (f === 4) {
    for (let i = 0; i < bpp; i++) cur[i] += prev[i];
    for (let i = bpp; i < n; i++) {
      const a = cur[i - bpp], b = prev[i], c = prev[i - bpp];
      let pa = b - c, pb = a - c, pc = pa + pb;
      if (pa < 0) pa = -pa; if (pb < 0) pb = -pb; if (pc < 0) pc = -pc;
      cur[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    return;
  }
  throw fail('El PNG está dañado. Descarga el mapa otra vez.');
}

// Escribe una fila como RGBA opaco; la transparencia se funde sobre negro.
function rowToRgba(src, out, o, png) {
  const { w, depth, color, palette } = png;
  if (color === 2 && depth === 8) {
    for (let x = 0, i = 0; x < w; x++, i += 3, o += 4) {
      out[o] = src[i]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + 2]; out[o + 3] = 255;
    }
    return;
  }
  const step = depth === 16 ? 2 : 1;
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  const max = (1 << Math.min(depth, 8)) - 1;
  for (let x = 0; x < w; x++, o += 4) {
    let r, g, b, a = 255;
    if (depth < 8) {
      const bit = x * depth;
      const v = (src[bit >> 3] >> (8 - depth - (bit & 7))) & max;
      r = g = b = color === 3 ? v : (v * 255 / max) | 0;
    } else {
      const i = x * ch * step;
      r = src[i];
      if (ch >= 3) { g = src[i + step]; b = src[i + 2 * step]; } else g = b = r;
      if (ch === 2) a = src[i + step]; else if (ch === 4) a = src[i + 3 * step];
    }
    if (color === 3) { const k = r * 3; r = palette[k]; g = palette[k + 1]; b = palette[k + 2]; }
    if (a !== 255) { r = r * a / 255; g = g * a / 255; b = b * a / 255; }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
  }
}

async function importPng(file, known) {
  const png = parsePng(await file.arrayBuffer());
  const { w, h } = png;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[png.color];
  if (!channels || !w || !h || (png.color === 3 && !png.palette)) throw fail('El PNG está dañado. Descarga el mapa otra vez.');
  const match = known.find((m) => m.w === w && m.h === h);
  const id = match ? match.id : 'png-' + w + 'x' + h;
  const name = match ? match.name : file.name.replace(/\.png$/i, '').slice(0, 40);

  const db = await openDb();
  await deleteMap(db, id);

  const top = Math.max(0, Math.ceil(Math.log2(Math.max(w, h) / T)));
  const levels = [];
  for (let L = 0, lw = w, lh = h; L <= top; L++, lw = (lw + 1) >> 1, lh = (lh + 1) >> 1) {
    levels.push({ L, w: lw, h: lh, rows: 0, done: 0, buf: new Uint8ClampedArray(lw * 4 * Math.min(T, lh)) });
  }
  const pool = Array.from({ length: 6 }, () => {
    const c = new OffscreenCanvas(T, T);
    return { c, ctx: c.getContext('2d') };
  });

  async function flush(lv) {
    const ty = Math.floor((lv.done - 1) / T), cols = Math.ceil(lv.w / T), records = [];
    for (let start = 0; start < cols; start += pool.length) {
      await Promise.all(pool.map(async (slot, k) => {
        const tx = start + k;
        if (tx >= cols) return;
        const tw = Math.min(T, lv.w - tx * T), th = lv.rows;
        const img = new ImageData(tw, th), px = img.data;
        let ink = 0;
        for (let y = 0; y < th; y++) {
          const o = (y * lv.w + tx * T) * 4;
          px.set(lv.buf.subarray(o, o + tw * 4), y * tw * 4);
        }
        for (let i = 0; i < px.length && !ink; i += 4) ink = px[i] | px[i + 1] | px[i + 2];
        if (!ink) return; // mosaico negro: no ocupa espacio
        slot.c.width = tw; slot.c.height = th;
        slot.ctx.putImageData(img, 0, 0);
        const blob = await slot.c.convertToBlob({ type: 'image/png' });
        records.push([tileKey(id, lv.L, tx, ty), await blob.arrayBuffer()]);
      }));
    }
    if (records.length) await putTiles(db, records);

    const nx = levels[lv.L + 1];
    if (nx) {
      const s = lv.buf, d = nx.buf, stride = lv.w * 4;
      for (let y = 0; y < lv.rows; y += 2) {
        const a = y * stride, b = (y + 1 < lv.rows ? y + 1 : y) * stride;
        let o = nx.rows * nx.w * 4;
        for (let x = 0; x < nx.w; x++, o += 4) {
          const x0 = x * 8, x1 = 2 * x + 1 < lv.w ? x0 + 4 : x0;
          d[o] = (s[a + x0] + s[a + x1] + s[b + x0] + s[b + x1] + 2) >> 2;
          d[o + 1] = (s[a + x0 + 1] + s[a + x1 + 1] + s[b + x0 + 1] + s[b + x1 + 1] + 2) >> 2;
          d[o + 2] = (s[a + x0 + 2] + s[a + x1 + 2] + s[b + x0 + 2] + s[b + x1 + 2] + 2) >> 2;
          d[o + 3] = 255;
        }
        nx.rows++; nx.done++;
      }
      if (nx.rows === T || nx.done === nx.h) await flush(nx);
    }
    lv.rows = 0;
  }

  const bits = channels * png.depth, bpp = Math.max(1, bits >> 3), rowLen = Math.ceil(w * bits / 8);
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter(), reader = ds.readable.getReader();
  const feeding = (async () => { for (const c of png.idat) await writer.write(c); await writer.close(); })();
  feeding.catch(() => {}); // el mismo error llega por reader.read()

  let cur = new Uint8Array(rowLen), prev = new Uint8Array(rowLen), filter = -1, fill = 0, y = 0;
  const base = levels[0];
  while (y < h) {
    let chunk;
    try { chunk = await reader.read(); } catch { throw fail('El PNG está dañado. Descarga el mapa otra vez.'); }
    if (chunk.done) throw fail('La descarga quedó incompleta. Descarga el mapa otra vez.');
    const v = chunk.value;
    let p = 0;
    while (p < v.length && y < h) {
      if (filter < 0) { filter = v[p++]; continue; }
      const n = Math.min(rowLen - fill, v.length - p);
      cur.set(v.subarray(p, p + n), fill);
      fill += n; p += n;
      if (fill < rowLen) continue;
      unfilter(filter, cur, prev, bpp);
      rowToRgba(cur, base.buf, base.rows * w * 4, png);
      [cur, prev] = [prev, cur];
      filter = -1; fill = 0; y++; base.rows++; base.done++;
      if (base.rows === T || y === h) {
        await flush(base);
        postMessage({ type: 'progress', value: y / h });
      }
    }
  }
  reader.cancel().catch(() => {});

  const meta = { id, name, w, h, top, added: Date.now() };
  await putMap(db, meta); // al final: una importación cortada nunca aparece como lista
  return meta;
}
