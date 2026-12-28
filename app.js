'use strict';
const $ = (id) => document.getElementById(id);
const T = 512;
const SITE = 'https://www.snesmaps.com/maps/SuperMetroid/';
const KNOWN = [
  { id: 'zebes', name: 'Zebes completo', w: 16896, h: 14336, file: 'SuperMetroidMapZebes.png', size: '14 MB' },
  { id: 'crateria', name: 'Crateria', w: 13056, h: 4864, file: 'SuperMetroidMapCrateria.png', size: '2,5 MB' },
  { id: 'brinstar', name: 'Brinstar', w: 13568, h: 5440, file: 'SuperMetroidMapBrinstar.png', size: '4,2 MB' },
  { id: 'norfair', name: 'Norfair', w: 9216, h: 4656, file: 'SuperMetroidMapNorfair.png', size: '3,8 MB' },
  { id: 'maridia', name: 'Maridia', w: 8560, h: 5168, file: 'SuperMetroidMapMaridia.png', size: '3,4 MB' },
  { id: 'wrecked', name: 'Wrecked Ship', w: 3328, h: 2560, file: 'SuperMetroidMapWreckedShip.png', size: '0,7 MB' },
  { id: 'tourian', name: 'Tourian', w: 2816, h: 3376, file: 'SuperMetroidMapTourian.png', size: '0,8 MB' },
  { id: 'ceres', name: 'Colonia Ceres', w: 2305, h: 1024, file: 'SuperMetroidSpaceColony.png', size: '92 KB' },
];
// Rectángulos aproximados en el mapa completo, como fracción [x0, y0, x1, y1].
// Las zonas pequeñas van al final: quedan encima y ganan al buscar dónde estás.
const ZONES = [
  { name: 'Crateria', c: '#8fb4ff', r: [0.13, 0, 0.945, 0.19] },
  { name: 'Brinstar', c: '#6fe08a', r: [0, 0.355, 0.5, 0.665] },
  { name: 'Maridia', c: '#d58cff', r: [0.505, 0.315, 1, 0.68] },
  { name: 'Norfair', c: '#ff9a4d', r: [0.42, 0.69, 0.975, 1] },
  { name: 'Tourian', c: '#d5dbea', r: [0.088, 0.155, 0.35, 0.4] },
  { name: 'Wrecked Ship', c: '#ffe27a', r: [0.63, 0, 0.825, 0.185] },
];
const KINDS = {
  here: { name: 'Estoy aquí', c: '#ffffff' },
  item: { name: 'Objeto', c: '#ffd34d' },
  door: { name: 'Bloqueado', c: '#ff6b5e' },
  back: { name: 'Volver luego', c: '#5fd0ff' },
  done: { name: 'Listo', c: '#6fe08a' },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let db, map = null, pins = [], epoch = 0;
let view = { x: 0, y: 0, s: 1 }, vw = 0, vh = 0, dpr = 1, dirty = false, anim = null;
const canvas = $('map'), ctx = canvas.getContext('2d', { alpha: false });
const mini = $('mini'), mctx = mini.getContext('2d');

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mz:' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mz:' + k, JSON.stringify(v)); } catch { /* sin espacio */ } },
};

/* ---------- mosaicos ---------- */
const cache = new Map(); // clave -> ImageBitmap | null (vacío)
const loading = new Set();
let wanted = [];
const CACHE_MAX = 110;

function peek(key) {
  if (!cache.has(key)) return undefined;
  const v = cache.get(key);
  cache.delete(key); cache.set(key, v);
  return v;
}
function pump() {
  while (loading.size < 6 && wanted.length) {
    const key = wanted.shift();
    if (cache.has(key) || loading.has(key)) continue;
    loading.add(key);
    const ep = epoch;
    getTile(db, key)
      .then((buf) => (buf ? createImageBitmap(new Blob([buf], { type: 'image/png' })) : null))
      .then((bmp) => {
        if (ep !== epoch) { if (bmp) bmp.close(); return; }
        cache.set(key, bmp);
        const topKey = tileKey(map.id, map.top, 0, 0);
        for (const [k, v] of cache) {
          if (cache.size <= CACHE_MAX) break;
          if (k === topKey) continue;
          if (v) v.close();
          cache.delete(k);
        }
        redraw();
      })
      .catch(() => { if (ep === epoch) cache.set(key, null); })
      .finally(() => { loading.delete(key); pump(); });
  }
}
function clearTiles() {
  epoch++; wanted = [];
  for (const v of cache.values()) if (v) v.close();
  cache.clear();
}

/* ---------- vista ---------- */
const fitScale = () => Math.min(vw / map.w, vh / map.h);
const minScale = () => fitScale() * 0.85;
const MAX_SCALE = 6;
function clampView() {
  view.s = Math.min(MAX_SCALE, Math.max(minScale(), view.s));
  view.x = Math.min(map.w, Math.max(0, view.x));
  view.y = Math.min(map.h, Math.max(0, view.y));
}
const toMap = (px, py) => ({ x: view.x + (px - vw / 2) / view.s, y: view.y + (py - vh / 2) / view.s });
const toScreen = (x, y) => ({ x: (x - view.x) * view.s + vw / 2, y: (y - view.y) * view.s + vh / 2 });
function zoomAt(px, py, s) {
  const m = toMap(px, py);
  view.s = Math.min(MAX_SCALE, Math.max(minScale(), s));
  view.x = m.x - (px - vw / 2) / view.s;
  view.y = m.y - (py - vh / 2) / view.s;
  clampView(); redraw();
}
function flyTo(x, y, s) {
  s = Math.min(MAX_SCALE, Math.max(minScale(), s));
  if (calm.matches) { view = { x, y, s }; clampView(); redraw(); return; }
  const a = { ...view }, t0 = performance.now(), ms = 380;
  anim = (now) => {
    const t = Math.min(1, Math.max(0, (now - t0) / ms)), k = 1 - Math.pow(1 - t, 3);
    view.s = a.s * Math.pow(s / a.s, k);
    // Acoplar el centro a la escala evita que el destino se salga de la pantalla.
    const q = Math.abs(s / a.s - 1) < 0.01 ? k : (1 / a.s - 1 / view.s) / (1 / a.s - 1 / s);
    view.x = a.x + (x - a.x) * q; view.y = a.y + (y - a.y) * q;
    clampView();
    return t < 1;
  };
  redraw();
}
function flyToRect([x0, y0, x1, y1]) {
  const w = (x1 - x0) * map.w, h = (y1 - y0) * map.h;
  // Llenar la pantalla (no encajar) para que en vertical se distingan las salas.
  const s = Math.min(Math.max(vw / w, (vh * 0.6) / h), 4 * Math.min(vw / w, vh / h));
  flyTo((x0 + x1) / 2 * map.w, (y0 + y1) / 2 * map.h, s);
}
function resize() {
  vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
  if (map) { clampView(); sizeMini(); redraw(); }
}
function sizeMini() {
  const k = Math.min(116 / map.w, 100 / map.h), w = Math.round(map.w * k), h = Math.round(map.h * k);
  mini.style.width = w + 'px'; mini.style.height = h + 'px';
  mini.width = Math.round(w * dpr); mini.height = Math.round(h * dpr);
}

function redraw() { if (!dirty) { dirty = true; requestAnimationFrame(frame); } }
let saveTimer;
function frame(now) {
  dirty = false;
  if (!map) return;
  if (anim && !anim(now)) anim = null;
  draw(now); drawMini(); label();
  if (anim) redraw();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => map && store.set('view:' + map.id, view), 400);
}
function draw(now) {
  const W = canvas.width, H = canvas.height, z = view.s * dpr;
  ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, H);
  const ox = W / 2 - view.x * z, oy = H / 2 - view.y * z;
  ctx.fillStyle = '#000'; ctx.fillRect(ox, oy, map.w * z, map.h * z);
  if (map.schema) paintSchema(ctx, z, ox, oy, W, H, true); else drawTiles(z, ox, oy, W, H);
  drawRoute(); drawItems(now);
  for (const p of pins) drawPin(p);
}
function drawTiles(z, ox, oy, W, H) {
  const L = Math.min(map.top, Math.max(0, Math.floor(-Math.log2(z) + 0.15)));
  const zl = z * 2 ** L, step = T * zl;
  const cols = Math.ceil(map.w / 2 ** L / T), rows = Math.ceil(map.h / 2 ** L / T);
  const x0 = Math.max(0, Math.floor(-ox / step)), x1 = Math.min(cols - 1, Math.floor((W - ox) / step));
  const y0 = Math.max(0, Math.floor(-oy / step)), y1 = Math.min(rows - 1, Math.floor((H - oy) / step));
  ctx.imageSmoothingEnabled = zl < 1;
  const miss = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const key = tileKey(map.id, L, tx, ty), b = peek(key);
    const X = Math.round(ox + tx * step), Y = Math.round(oy + ty * step);
    if (b) {
      ctx.drawImage(b, X, Y, Math.round(ox + tx * step + b.width * zl) - X, Math.round(oy + ty * step + b.height * zl) - Y);
    } else if (b === undefined) {
      miss.push([Math.hypot(tx - (x0 + x1) / 2, ty - (y0 + y1) / 2), key]);
      drawAncestor(L, tx, ty, X, Y, zl);
    }
  }
  wanted = miss.sort((a, b) => a[0] - b[0]).map((m) => m[1]);
  const topKey = tileKey(map.id, map.top, 0, 0);
  if (!cache.has(topKey)) wanted.unshift(topKey);
  pump();
}
const overview = () => (map.schema ? schemaOverview() : cache.get(tileKey(map.id, map.top, 0, 0)));
function drawAncestor(L, tx, ty, X, Y, zl) {
  for (let A = L + 1; A <= map.top; A++) {
    const f = 2 ** (A - L), b = peek(tileKey(map.id, A, Math.floor(tx / f), Math.floor(ty / f)));
    if (b === null) return;
    if (!b) continue;
    const sx = (tx % f) * T / f, sy = (ty % f) * T / f;
    const sw = Math.min(T / f, b.width - sx), sh = Math.min(T / f, b.height - sy);
    if (sw > 0 && sh > 0) ctx.drawImage(b, sx, sy, sw, sh, X, Y, sw * f * zl, sh * f * zl);
    return;
  }
}
function drawPin(p) {
  const s = toScreen(p.x, p.y);
  if (s.x < -80 || s.y < -30 || s.x > vw + 80 || s.y > vh + 30) return;
  ctx.save();
  ctx.scale(dpr, dpr); ctx.translate(s.x, s.y);
  ctx.lineWidth = 2; ctx.strokeStyle = '#05070f'; ctx.fillStyle = KINDS[p.kind].c;
  if (p.kind === 'here') {
    ctx.strokeStyle = '#05070f'; ctx.lineWidth = 7; ring(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ring();
  } else {
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(11, 0); ctx.lineTo(0, 11); ctx.lineTo(-11, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  if (p.note && view.s > fitScale() * 3) {
    const t = p.note.length > 26 ? p.note.slice(0, 25) + '…' : p.note;
    ctx.font = '600 13px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(t).width;
    ctx.fillStyle = 'rgb(5 7 15 / .85)'; ctx.fillRect(17, -11, w + 12, 22);
    ctx.fillStyle = '#eef2ff'; ctx.fillText(t, 23, 1);
  }
  ctx.restore();
  function ring() {
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7);
    for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { ctx.moveTo(a * 8, b * 8); ctx.lineTo(a * 18, b * 18); }
    ctx.stroke();
  }
}
function drawMini() {
  const W = mini.width, H = mini.height, k = W / map.w;
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, H);
  const b = overview();
  if (b) { if (!map.schema) mctx.filter = 'brightness(1.7)'; mctx.drawImage(b, 0, 0, W, H); mctx.filter = 'none'; }
  for (const p of pins) { mctx.fillStyle = KINDS[p.kind].c; mctx.fillRect(p.x * k - 2 * dpr, p.y * k - 2 * dpr, 4 * dpr, 4 * dpr); }
  const a = toMap(0, 0), c = toMap(vw, vh), l = 1.5 * dpr;
  const x0 = Math.max(l / 2, a.x * k), y0 = Math.max(l / 2, a.y * k);
  mctx.strokeStyle = '#ffd34d'; mctx.lineWidth = l;
  mctx.strokeRect(x0, y0, Math.min(W - l / 2, c.x * k) - x0, Math.min(H - l / 2, c.y * k) - y0);
}
function zoneAt(x, y) {
  if (!map || map.id !== 'zebes') return '';
  const fx = x / map.w, fy = y / map.h;
  const z = ZONES.findLast(({ r }) => fx >= r[0] && fx <= r[2] && fy >= r[1] && fy <= r[3]);
  return z ? z.name : '';
}
function label() {
  const t = [zoneAt(view.x, view.y), Math.round(view.s * 100) + '%'].filter(Boolean).join(' · ');
  if ($('zoneName').textContent !== t) $('zoneName').textContent = t;
}

/* ---------- gestos ---------- */
const ptrs = new Map();
let g = null, lastTap = { t: 0, x: 0, y: 0 }, holdTimer;

canvas.addEventListener('pointerdown', (e) => {
  if (!map) return;
  canvas.setPointerCapture(e.pointerId);
  anim = null;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  clearTimeout(holdTimer);
  if (ptrs.size === 1) {
    const dbl = e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
    g = { mode: dbl ? 'dragzoom' : 'pan', sx: e.clientX, sy: e.clientY, s0: view.s, moved: false, vx: 0, vy: 0, t: e.timeStamp };
    if (!dbl) holdTimer = setTimeout(() => {
      if (!g || g.moved || ptrs.size !== 1) return;
      const m = toMap(g.sx, g.sy);
      g = null;
      if (navigator.vibrate) navigator.vibrate(12);
      editPin({ x: m.x, y: m.y, kind: 'item', note: '' }, true);
    }, 480);
  } else if (ptrs.size === 2) {
    g = { mode: 'pinch', moved: true, ...pair() };
  }
});
function pair() {
  const [a, b] = [...ptrs.values()];
  return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) };
}
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p || !g || !map) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (!g.moved) {
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 7) return;
    g.moved = true; clearTimeout(holdTimer);
  }
  if (g.mode === 'pinch' && ptrs.size >= 2) {
    const n = pair();
    view.x -= (n.mx - g.mx) / view.s; view.y -= (n.my - g.my) / view.s;
    zoomAt(n.mx, n.my, view.s * n.d / g.d);
    Object.assign(g, n);
  } else if (g.mode === 'dragzoom') {
    zoomAt(g.sx, g.sy, g.s0 * Math.exp((e.clientY - g.sy) / 130));
  } else if (g.mode === 'pan') {
    view.x -= dx / view.s; view.y -= dy / view.s;
    const dt = Math.max(8, e.timeStamp - g.t); g.t = e.timeStamp;
    g.vx = g.vx * 0.6 + (dx / dt) * 0.4; g.vy = g.vy * 0.6 + (dy / dt) * 0.4;
    clampView(); redraw();
  }
});
function up(e) {
  if (!ptrs.delete(e.pointerId)) return;
  clearTimeout(holdTimer);
  if (!g) return;
  if (ptrs.size === 1) { // de pellizco a arrastre sin salto
    g = { mode: 'pan', moved: true, vx: 0, vy: 0, t: e.timeStamp };
    return;
  }
  if (ptrs.size) return;
  const done = g; g = null;
  if (e.type === 'pointercancel') return;
  if (!done.moved) {
    if (done.mode === 'dragzoom') {
      lastTap.t = 0;
      const m = toMap(e.clientX, e.clientY), s = Math.min(MAX_SCALE, view.s * 2.6);
      flyTo(m.x - (e.clientX - vw / 2) / s, m.y - (e.clientY - vh / 2) / s, s);
      return;
    }
    const hit = pins.findLast((p) => { const q = toScreen(p.x, p.y); return Math.hypot(q.x - e.clientX, q.y - e.clientY) < 24; });
    if (hit) { editPin(hit, false); return; }
    const it = itemAt(e.clientX, e.clientY);
    if (it) { selectItem(it, false); return; }
    lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  } else if (done.mode === 'pan' && e.timeStamp - done.t < 60 && Math.hypot(done.vx, done.vy) > 0.15 && !calm.matches) {
    const cap = Math.min(1, 3 / Math.hypot(done.vx, done.vy)); // px/ms
    let vx = done.vx * cap, vy = done.vy * cap, last = performance.now();
    anim = (now) => {
      const dt = Math.min(40, Math.max(0, now - last)); last = now;
      view.x -= vx * dt / view.s; view.y -= vy * dt / view.s;
      const k = Math.exp(-dt / 280); vx *= k; vy *= k;
      clampView();
      return Math.hypot(vx, vy) > 0.02;
    };
    redraw();
  }
}
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  if (!map) return;
  e.preventDefault(); anim = null;
  zoomAt(e.clientX, e.clientY, view.s * Math.exp(-e.deltaY / 400));
}, { passive: false });
canvas.addEventListener('keydown', (e) => {
  if (!map) return;
  const d = 80 / view.s, k = e.key;
  if (k === '+' || k === '=') zoomAt(vw / 2, vh / 2, view.s * 1.4);
  else if (k === '-') zoomAt(vw / 2, vh / 2, view.s / 1.4);
  else if (k === 'ArrowLeft') view.x -= d; else if (k === 'ArrowRight') view.x += d;
  else if (k === 'ArrowUp') view.y -= d; else if (k === 'ArrowDown') view.y += d;
  else return;
  e.preventDefault(); clampView(); redraw();
});
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault());
function miniMove(e) {
  if (!map || (e.type === 'pointermove' && !e.buttons)) return;
  const r = mini.getBoundingClientRect();
  anim = null;
  view.x = (e.clientX - r.left) / r.width * map.w; view.y = (e.clientY - r.top) / r.height * map.h;
  clampView(); redraw();
}
mini.addEventListener('pointerdown', (e) => { mini.setPointerCapture(e.pointerId); miniMove(e); });
mini.addEventListener('pointermove', miniMove);

/* ---------- panel inferior ---------- */
let backFocus = null;
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') n.style.cssText = v; else if (k in n) n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}
function openSheet(title, ...kids) {
  $('sheet').classList.remove('tall');
  if ($('sheet').hidden) backFocus = document.activeElement;
  $('toast').hidden = true;
  $('sheetTitle').textContent = title;
  $('sheetBody').replaceChildren(...kids);
  $('sheetBody').scrollTop = 0;
  $('scrim').hidden = $('sheet').hidden = false;
  $('sheetClose').focus({ preventScroll: true });
}
function closeSheet() {
  if ($('sheet').hidden) return;
  $('scrim').hidden = $('sheet').hidden = true;
  if (backFocus && backFocus.isConnected) backFocus.focus({ preventScroll: true });
}
$('sheetClose').onclick = $('scrim').onclick = closeSheet;
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
let toastTimer;
function toast(t, ms = 2600) {
  $('toast').textContent = t; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms);
}

const sheets = {
  zones() {
    const box = el('div', { className: 'zones' });
    const c = el('canvas', { width: mini.width * 3, height: mini.height * 3 });
    const b = overview();
    if (b) { const x = c.getContext('2d'); if (!map.schema) x.filter = 'brightness(1.6)'; x.drawImage(b, 0, 0, c.width, c.height); }
    box.append(c);
    for (const z of ZONES) {
      const [x0, y0, x1, y1] = z.r.map((v) => v * 100);
      box.append(el('button', {
        style: `--c:${z.c};left:${x0}%;top:${y0}%;width:${x1 - x0}%;height:${y1 - y0}%`,
        onclick() { closeSheet(); flyToRect(z.r); },
      }, el('span', {}, z.name)));
    }
    openSheet('Ir a una zona', box, el('button', { className: 'btn ghost', onclick() { closeSheet(); flyTo(map.w / 2, map.h / 2, fitScale()); } }, 'Ver todo el mapa'));
  },
  pins() {
    const list = pins.map((p) => el('div', { className: 'row' },
      el('button', { className: 'go', onclick() { closeSheet(); flyTo(p.x, p.y, Math.max(view.s, 0.6)); } },
        el('i', { className: 'dot', style: '--c:' + KINDS[p.kind].c }),
        el('span', {}, p.note || KINDS[p.kind].name, el('small', {}, [p.note && KINDS[p.kind].name, zoneAt(p.x, p.y)].filter(Boolean).join(' · ')))),
      el('button', { className: 'side', onclick() { editPin(p, false); } }, 'Editar')));
    openSheet('Marcas', el('p', {}, pins.length
      ? 'Mantén presionado el mapa para agregar otra.'
      : 'Aún no tienes marcas. Mantén presionado un punto del mapa para guardar un objeto o un lugar al que volver.'), ...list);
  },
  async maps() {
    const have = db ? await listMaps(db) : [];
    if (!have.some((m) => m.id === 'zebes')) have.unshift(SCHEMA);
    const rows = [];
    for (const m of have) rows.push(el('div', { className: 'row' },
      el('button', { className: 'go', onclick() { closeSheet(); openMap(m); } },
        el('i', { className: 'dot', style: '--c:' + (map && map.id === m.id ? '#e0418f' : '#33457f') }),
        el('span', {}, m.name, el('small', {}, (map && map.id === m.id ? 'Abierto' : 'Listo para abrir') + (m.schema ? ' · dibujado por la app' : '')))),
      ...(m.schema ? [] : [el('button', { className: 'side', onclick() { confirmDelete(m); } }, 'Borrar')])));
    const full = have.some((m) => m.id === 'zebes' && !m.schema);
    const missing = KNOWN.filter((k) => k.id !== 'zebes' && !have.some((m) => m.id === k.id)).map((k) => el('div', { className: 'row' },
      el('a', { className: 'go', href: SITE + k.file, target: '_blank', rel: 'noopener' }, el('span', {}, k.name, el('small', {}, 'PNG de ' + k.size + ' en snesmaps.com')))));
    const wake = el('input', { type: 'checkbox', checked: store.get('awake', false), onchange() { store.set('awake', wake.checked); keepAwake(); } });
    openSheet('Mapas', ...rows,
      full ? el('button', { className: 'btn', onclick() { $('file').click(); } }, 'Agregar un PNG')
        : el('button', { className: 'btn', onclick() { closeSheet(); $('welcome').hidden = false; $('welcome').scrollTop = 0; } }, 'Usar los gráficos del juego'),
      ...('wakeLock' in navigator ? [el('label', { className: 'toggle' }, 'Mantener la pantalla encendida', wake)] : []),
      ...(missing.length ? [el('p', {}, 'Para descargar otro mapa, mantén presionado su nombre y elige «Descargar enlace».'), ...missing] : []),
      el('p', { className: 'credit' }, 'Versión 4. Mapas de snesmaps.com. Posiciones de sm_disassembly. Salas de ', el('a', { href: 'https://github.com/vg-json-data/sm-json-data', target: '_blank', rel: 'noopener' }, 'sm-json-data'), ' (CC BY 4.0), adaptadas.'));
  },
};
document.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => sheets[b.dataset.open](); });

function confirmDelete(m) {
  openSheet('¿Borrar ' + m.name + '?',
    el('p', {}, 'Se borran el mapa y sus marcas de este teléfono.'),
    el('button', {
      className: 'btn', async onclick() {
        await deleteMap(db, m.id);
        localStorage.removeItem('mz:pins:' + m.id); localStorage.removeItem('mz:view:' + m.id);
        closeSheet();
        if (map && map.id === m.id) start(); else toast('Mapa borrado');
      },
    }, 'Borrar mapa'),
    el('button', { className: 'btn ghost', onclick: sheets.maps }, 'Cancelar'));
}

/* ---------- marcas ---------- */
const savePins = () => { store.set('pins:' + map.id, pins); refreshRoute(); redraw(); };
function setHere(x, y) {
  const old = pins.find((p) => p.kind === 'here');
  if (old) { old.x = x; old.y = y; } else pins.push({ x, y, kind: 'here', note: '' });
  savePins();
}
$('btnFind').onclick = openSearch;
$('btnHere').onclick = () => { setHere(view.x, view.y); toast('Posición guardada'); };
function editPin(pin, isNew) {
  const kinds = el('fieldset', { className: 'kinds' });
  for (const [k, v] of Object.entries(KINDS)) {
    kinds.append(el('label', { style: '--c:' + v.c },
      el('input', { type: 'radio', name: 'kind', value: k, checked: k === pin.kind }), el('i', { className: 'dot' }), v.name));
  }
  const note = el('input', { value: pin.note, maxLength: 60, placeholder: 'Ej.: falta el Gancho', enterKeyHint: 'done' });
  const save = () => {
    const kind = kinds.querySelector(':checked').value;
    pins = pins.filter((p) => p !== pin && !(kind === 'here' && p.kind === 'here'));
    pins.push({ x: pin.x, y: pin.y, kind, note: note.value.trim() });
    savePins(); closeSheet();
  };
  note.onkeydown = (e) => { if (e.key === 'Enter') save(); };
  const kids = [kinds, el('label', { className: 'field' }, 'Nota (opcional)', note), el('button', { className: 'btn', onclick: save }, 'Guardar marca')];
  if (!isNew) kids.push(el('button', { className: 'btn ghost', onclick() { pins = pins.filter((p) => p !== pin); savePins(); closeSheet(); } }, 'Borrar marca'));
  openSheet(isNew ? 'Nueva marca' : 'Editar marca', ...kids);
}

/* ---------- pantalla encendida ---------- */
let lock = null;
async function keepAwake() {
  try {
    if (store.get('awake', false) && !document.hidden) lock = await navigator.wakeLock.request('screen');
    else if (lock) { await lock.release(); lock = null; }
  } catch { /* batería baja o no permitido */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && 'wakeLock' in navigator) keepAwake(); });

/* ---------- importar ---------- */
$('welcomeBack').onclick = () => { $('welcome').hidden = true; };
$('dlMain').href = SITE + KNOWN[0].file;
document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => $('file').click(); });
$('tanks').append(...Array.from({ length: 14 }, () => el('i')));
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (f) importFile(f);
};
async function importFile(f) {
  closeSheet();
  if (typeof OffscreenCanvas === 'undefined' || typeof DecompressionStream === 'undefined') {
    toast('Este navegador es muy antiguo. Actualiza Chrome, o iOS a 16.4 o posterior.', 7000);
    return;
  }
  const tanks = $('tanks').children;
  const progress = (v) => [...tanks].forEach((t, i) => t.classList.toggle('on', i < Math.round(v * tanks.length)));
  progress(0);
  $('busy').hidden = false;
  let hold = null;
  try { hold = await navigator.wakeLock.request('screen'); } catch { /* opcional */ }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const w = new Worker('worker.js');
  const finish = () => { w.terminate(); $('busy').hidden = true; if (hold) hold.release(); };
  const failed = (msg, detail) => {
    console.error('Importación:', detail);
    finish();
    // Si se reemplazaba el mapa abierto, sus mosaicos viejos ya no existen.
    start().then(() => toast(msg || 'No se pudo abrir el mapa. Cierra otras apps y prueba otra vez.', 7000));
  };
  w.onmessage = ({ data }) => {
    if (data.type === 'progress') progress(data.value);
    else if (data.type === 'done') {
      finish(); openMap(data.meta);
      toast('Listo. Mantén presionado el mapa para poner una marca.', 5000);
    } else failed(data.message, data.detail);
  };
  w.onerror = (e) => failed('', e.message);
  w.postMessage({ file: f, known: KNOWN.map(({ id, name, w, h }) => ({ id, name, w, h })) });
}

/* ---------- inicio ---------- */
function openMap(m) {
  clearTimeout(saveTimer);
  clearTiles(); anim = null;
  map = m; pins = store.get('pins:' + m.id, []);
  store.set('last', m.id);
  view = store.get('view:' + m.id, null) || { x: m.w / 2, y: m.h / 2, s: fitScale() };
  $('mapName').textContent = m.name;
  $('btnZones').hidden = m.id !== 'zebes';
  loadGuide();
  $('welcome').hidden = true; $('hud').hidden = $('dock').hidden = false;
  resize();
}
async function start() {
  const maps = await listMaps(db), last = store.get('last', '');
  const m = maps.find((x) => x.id === last) || maps[0];
  openMap(m || SCHEMA);
  if (!m && !store.get('hello', false)) { store.set('hello', true); toast('Toca Buscar para encontrar cualquier objeto', 5000); }
}
// Dibujo propio al estilo de un mapa de pausa.
const CELLS = ['......#######...#####...', '....###.....#####.......', '..###..##......#........', '..#....##..######..###..', '..###......#....####.#..', '....#####..#..###....#..', '........####..#..#####..', '..............####......'];
CELLS.forEach((r, y) => [...r].forEach((c, x) => {
  if (c !== '#') return;
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  const at = { x: x + 0.06, y: y * 1.6 + 0.6, width: 0.88, height: 1.4, fill: (x * 7 + y * 5) % 11 ? '#e0418f' : '#ffd34d', stroke: '#eef2ff', 'stroke-width': 0.1 };
  for (const k in at) n.setAttribute(k, at[k]);
  $('cells').append(n);
}));
addEventListener('resize', resize);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  let fresh = false;
  // Con una versión nueva, recarga sola; nunca en medio de una importación o con un panel abierto.
  const apply = () => { if (fresh && $('busy').hidden && $('welcome').hidden && $('sheet').hidden) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { fresh = true; apply(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { apply(); reg.update().catch(() => {}); } });
  }).catch(() => {});
}
resize();
openDb().then((d) => { db = d; if ('wakeLock' in navigator) keepAwake(); return start(); })
  .catch((e) => { console.error(e); if (!map) openMap(SCHEMA); toast('El navegador bloqueó el almacenamiento: el mapa funciona, pero no puedes cargar imágenes.', 6000); });
