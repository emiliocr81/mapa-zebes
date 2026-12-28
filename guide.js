'use strict';
// Buscador de objetos, ruta por puertas y tarjeta de guía. Usa data.js y las funciones de app.js.
const GROUPS = [
  { id: 'missile', name: 'Misiles', c: '#ff7fb4', tag: 'M' },
  { id: 'super', name: 'Súper misiles', c: '#6fe08a', tag: 'S' },
  { id: 'pb', name: 'Bombas de poder', c: '#ffb13d', tag: 'P' },
  { id: 'energy', name: 'Tanques de energía', c: '#ffe27a', tag: 'E' },
  { id: 'reserve', name: 'Tanques de reserva', c: '#d58cff', tag: 'R' },
  { id: 'gear', name: 'Mejoras', c: '#7cc4ff', tag: '★' },
];
const TYPE = {
  missile: ['Misiles', 'Missile'], super: ['Súper misiles', 'Super Missile'], pb: ['Bombas de poder', 'Power Bomb'],
  energy: ['Tanque de energía', 'Energy Tank'], reserve: ['Tanque de reserva', 'Reserve Tank'],
  morph: ['Morfosfera', 'Morph Ball'], bombs: ['Bombas', 'Bombs'], charge: ['Rayo de carga', 'Charge Beam'], spazer: ['Rayo Spazer', 'Spazer'],
  varia: ['Traje Varia', 'Varia Suit'], hijump: ['Botas de gran salto', 'Hi-Jump Boots'], speed: ['Acelerador', 'Speed Booster'],
  ice: ['Rayo de hielo', 'Ice Beam'], wave: ['Rayo de onda', 'Wave Beam'], grapple: ['Gancho', 'Grapple Beam'], xray: ['Visor de rayos X', 'X-Ray Scope'],
  gravity: ['Traje de gravedad', 'Gravity Suit'], space: ['Salto espacial', 'Space Jump'], spring: ['Bola saltarina', 'Spring Ball'],
  plasma: ['Rayo de plasma', 'Plasma Beam'], screw: ['Ataque giratorio', 'Screw Attack'],
};
const AREAS = ['Crateria', 'Brinstar', 'Norfair', 'Wrecked Ship', 'Maridia', 'Tourian'];
const STATE = {
  open: 'Está al descubierto.',
  chozo: 'Está dentro de una esfera: dispárale para abrirla.',
  block: 'Está oculto dentro de un bloque: dispara justo en el punto marcado.',
};
const DOOR = {
  red: ['Puerta roja: 5 misiles o 1 súper misil', '#ff6b7e', 2], green: ['Puerta verde: 1 súper misil', '#6fe08a', 5],
  yellow: ['Puerta amarilla: 1 bomba de poder', '#ffd34d', 8], grey: ['Puerta gris: se abre al cumplir una condición', '#b9c0d0', 4],
  eye: ['Puerta con ojo: dispárale misiles cuando se abra', '#ff9a4d', 4],
};
const SHIP = { x: 6520, y: 1100 };

const items = ITEMS.map(([id, type, x, y, room, state]) => {
  const group = GROUPS.find((g) => g.id === type) || GROUPS[5];
  const it = { id, type, x, y, room, state, group, name: TYPE[type][0], en: TYPE[type][1], area: AREAS[ROOMS[room][1]] };
  it.text = plain([it.name, it.en, group.name, ROOMS[room][0], it.area].join(' '));
  return it;
});
function plain(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

let got = new Set(), target = null, route = null, filter = { q: '', group: '', hide: false }, showItems = true;
const guideOn = () => !!map && map.id === 'zebes';

/* ---------- ruta ---------- */
// Cada pantalla de cada sala es un nodo. Las puertas con cierre cuestan más para preferir las azules.
// Maridia (casi toda bajo el agua) también cuesta más; el tubo que la cruza, no.
const wade = (room) => (ROOMS[room][1] === 4 && ROOMS[room][0] !== 'Maridia Tube' ? 3 : 0);
const nodes = [], nodeAt = new Map();
ROOMS.forEach((r, room) => r[4].forEach((row, y) => [...row].forEach((c, x) => {
  if (c !== '1') return;
  nodeAt.set(room + ',' + x + ',' + y, nodes.length);
  nodes.push({ room, x, y, px: (r[2] + x) * 256 + 128, py: (r[3] + y) * 256 + 128, to: [] });
})));
for (const n of nodes) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
  const k = nodeAt.get(n.room + ',' + (n.x + dx) + ',' + (n.y + dy));
  if (k !== undefined) n.to.push({ k, w: 1 + wade(n.room), door: null });
}
for (const l of LINKS) {
  const k = nodeAt.get(l[5] + ',' + l[6] + ',' + l[7]);
  nodes[nodeAt.get(l[0] + ',' + l[1] + ',' + l[2])].to.push({ k, w: 1 + wade(l[5]) + (l[11] ? DOOR[l[11]][2] : 0), door: l });
}
function nearestNode(x, y, room = -1) {
  let best = 0, d = Infinity;
  nodes.forEach((n, k) => {
    if (room >= 0 && n.room !== room) return;
    const e = Math.max(Math.abs(n.px - x), Math.abs(n.py - y));
    if (e < d) { d = e; best = k; }
  });
  return best;
}
let solved = null;
function origin() {
  const here = pins.find((p) => p.kind === 'here');
  return here ? { x: here.x, y: here.y, set: true } : { ...SHIP, set: false };
}
function solve() {
  const o = origin(), start = nearestNode(o.x, o.y);
  if (solved && solved.start === start) return solved;
  const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Array(nodes.length), done = new Uint8Array(nodes.length);
  dist[start] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < (u < 0 ? Infinity : dist[u])) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const e of nodes[u].to) if (dist[u] + e.w < dist[e.k]) { dist[e.k] = dist[u] + e.w; prev[e.k] = { u, door: e.door }; }
  }
  return (solved = { start, dist, prev });
}
const distTo = (it) => solve().dist[(it.node ??= nearestNode(it.x, it.y, it.room))];
function buildRoute(it) {
  const s = solve(), o = origin();
  if (!isFinite(distTo(it))) return null;
  const hops = [];
  for (let k = it.node; k !== s.start; k = s.prev[k].u) hops.unshift({ k, door: s.prev[k].door });
  const pts = [[o.x, o.y]], doors = [];
  hops.forEach((h, i) => {
    if (h.door) { doors.push(h.door); pts.push([h.door[3], h.door[4]], [h.door[8], h.door[9]]); } else {
      const next = hops[i + 1];
      if (next && !next.door) pts.push([nodes[h.k].px, nodes[h.k].py]);
    }
  });
  pts.push([it.x, it.y]);
  return { pts, doors, startRoom: nodes[s.start].room };
}

/* ---------- textos ---------- */
function placeInRoom(it) {
  const r = ROOMS[it.room], fx = (it.x / 256 - r[2]) / r[4][0].length, fy = (it.y / 256 - r[3]) / r[4].length;
  const v = fy < 0.36 ? 'arriba' : fy > 0.64 ? 'abajo' : '', h = fx < 0.36 ? 'a la izquierda' : fx > 0.64 ? 'a la derecha' : '';
  return v && h ? v + ' ' + h : v || h || 'al centro';
}
function offsetText(it) {
  const o = origin(), dx = Math.round((it.x - o.x) / 256), dy = Math.round((it.y - o.y) / 256), t = [];
  if (dx) t.push(Math.abs(dx) + ' a la ' + (dx > 0 ? 'derecha' : 'izquierda'));
  if (dy) t.push(Math.abs(dy) + ' hacia ' + (dy > 0 ? 'abajo' : 'arriba'));
  return (o.set ? 'Desde donde estás' : 'Desde la nave') + ': ' + (t.length ? t.join(' y ') + ' (en pantallas)' : 'en esta misma pantalla');
}

/* ---------- dibujo ---------- */
function drawRoute() {
  if (!guideOn() || !target || !route) return;
  ctx.save(); ctx.scale(dpr, dpr); ctx.lineJoin = ctx.lineCap = 'round';
  const line = new Path2D();
  route.pts.forEach(([x, y], i) => { const p = toScreen(x, y); if (i) line.lineTo(p.x, p.y); else line.moveTo(p.x, p.y); });
  ctx.strokeStyle = 'rgb(5 7 15 / .85)'; ctx.lineWidth = 7; ctx.stroke(line);
  ctx.strokeStyle = '#59f0d0'; ctx.lineWidth = 3; ctx.stroke(line);
  for (const d of route.doors) {
    if (!d[11]) continue;
    const p = toScreen(d[3], d[4]);
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.fillStyle = DOOR[d[11]][1]; ctx.fill();
    ctx.strokeStyle = '#05070f'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}
function drawItems(now) {
  if (!guideOn()) return;
  ctx.save(); ctx.scale(dpr, dpr);
  const tag = (it, p, r) => { // en el mapa propio no hay dibujo debajo: letra del tipo
    ctx.beginPath(); ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r);
    ctx.fillStyle = it.group.c; ctx.fill(); ctx.strokeStyle = '#05070f'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#10131f'; ctx.font = `800 ${r * 1.4}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.group.tag, p.x, p.y + 1);
  };
  if (showItems) for (const it of items) {
    if (it === target || got.has(it.id)) continue;
    const p = toScreen(it.x, it.y);
    if (p.x < -20 || p.y < -20 || p.x > vw + 20 || p.y > vh + 20) continue;
    ctx.beginPath();
    if (map.schema && view.s > 0.12) tag(it, p, 10); else if (view.s > 0.45) { // de cerca, un marco que no tapa el dibujo
      const r = 12 * view.s + 3;
      ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r); ctx.strokeStyle = it.group.c; ctx.lineWidth = 2; ctx.stroke();
    } else {
      ctx.arc(p.x, p.y, view.s > 0.08 ? 6 : 3.5, 0, 7); ctx.fillStyle = it.group.c; ctx.fill();
      ctx.strokeStyle = '#05070f'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (target) {
    const p = toScreen(target.x, target.y), pulse = calm.matches ? 0.4 : (now % 1300) / 1300, r = map.schema ? 21 : 12 * view.s + 8;
    // Zona del mapa que no tapan la tarjeta ni los botones.
    const land = vh < 500 && vw > vh, m = 26;
    const left = land ? 345 : 0, right = land ? vw - 90 : vw, top = land ? 0 : 60, bottom = land ? vh : vh - $('guide').offsetHeight - 78;
    if (p.x > left && p.x < right && p.y > 0 && p.y < bottom) {
      if (map.schema) tag(target, p, 12);
      ctx.strokeStyle = target.group.c; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1 - pulse;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + pulse * 26, 0, 7); ctx.stroke();
    } else { // fuera de la pantalla: flecha en el borde
      const cx = (left + right) / 2, cy = (top + bottom) / 2, a = Math.atan2(p.y - cy, p.x - cx);
      const k = Math.min(((right - left) / 2 - m) / Math.abs(Math.cos(a) || 1e-6), ((bottom - top) / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
      ctx.translate(cx + Math.cos(a) * k, cy + Math.sin(a) * k); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -13); ctx.lineTo(-4, 0); ctx.lineTo(-10, 13); ctx.closePath();
      ctx.fillStyle = target.group.c; ctx.fill(); ctx.strokeStyle = '#05070f'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  ctx.restore();
}
// El pulso solo se anima con un objetivo elegido, para no gastar batería.
setInterval(() => { if (target && guideOn() && !document.hidden && !calm.matches && $('sheet').hidden) redraw(); }, 50);
function itemAt(x, y) {
  if (!guideOn()) return null;
  let best = null, d = 22;
  for (const it of items) {
    if (it !== target && (!showItems || got.has(it.id))) continue;
    const p = toScreen(it.x, it.y), e = Math.hypot(p.x - x, p.y - y);
    if (e < d) { d = e; best = it; }
  }
  return best;
}

/* ---------- guía ---------- */
function flyToItem(it) {
  const s = map.schema ? 0.5 : 1.15; // el mapa propio se entiende mejor viendo las salas vecinas
  // Deja el objeto en el centro de la zona libre, por encima de la tarjeta.
  const land = vh < 500 && vw > vh, h = $('guide').offsetHeight;
  flyTo(it.x - (land ? 150 / s : 0), it.y + (land ? 0 : h / 2 / s), s);
}
function selectItem(it, fly = true) {
  target = it; route = it ? buildRoute(it) : null;
  store.set('target', it ? it.id : null);
  renderGuide();
  if (it && fly) flyToItem(it); else redraw();
}
function refreshRoute() { if (target) { route = buildRoute(target); renderGuide(); redraw(); } }
function badge(g) { return el('i', { className: 'badge', style: '--c:' + g.c }, g.tag); }
function renderGuide() {
  const box = $('guide'), it = target;
  box.hidden = !it || !guideOn();
  if (box.hidden) return;
  const has = got.has(it.id);
  box.replaceChildren(
    el('header', {}, badge(it.group),
      el('button', { className: 'title', onclick: () => flyToItem(it) }, el('strong', {}, it.name), el('small', {}, ROOMS[it.room][0] + ' · ' + it.area)),
      el('button', { className: 'x', 'aria-label': 'Quitar guía', onclick: () => selectItem(null) }, '✕')),
    el('p', {}, 'En la sala, ' + placeInRoom(it) + '. ' + STATE[it.state]),
    el('p', { className: 'far' }, offsetText(it)),
    el('div', { className: 'acts' },
      el('button', { className: 'main', onclick: openSteps }, 'Cómo llegar'),
      el('button', { onclick() { setGot(it, !has); } }, has ? 'No lo tengo' : 'Ya lo tengo'),
      el('button', { onclick: nextItem }, 'Siguiente')));
}
function setGot(it, v) {
  if (v) got.add(it.id); else got.delete(it.id);
  store.set('got', [...got]);
  renderGuide(); redraw();
}
function nextItem() {
  // Los más cercanos por ruta que faltan del mismo tipo; al final vuelve a empezar.
  const list = items.filter((i) => i.group === target.group && (!got.has(i.id) || i === target)).sort((a, b) => distTo(a) - distTo(b) || a.id - b.id);
  const n = list[(list.indexOf(target) + 1) % list.length];
  if (n === target) toast('No te falta ningún otro de este tipo'); else selectItem(n);
}
function openSteps() {
  const it = target;
  if (!route) { openSheet('Cómo llegar', el('p', {}, 'No encontré una ruta por puertas desde ese punto. Mueve «Estoy aquí» a otra sala.')); return; }
  const rows = [step('●', ROOMS[route.startRoom][0], origin().set ? 'Donde estás' : 'Desde la nave. Usa «Estoy aquí» para partir desde otro lugar.', '', () => flyTo(route.pts[0][0], route.pts[0][1], 0.7))];
  for (const d of route.doors) {
    const way = [['→', 'Sal por la derecha'], ['←', 'Sal por la izquierda'], ['↓', 'Baja'], ['↑', 'Sube']][d[10]];
    rows.push(step(way[0], ROOMS[d[5]][0], way[1] + (d[11] ? '. ' + DOOR[d[11]][0] : ''), d[11] && DOOR[d[11]][1], () => flyTo(d[3], d[4], 0.7)));
  }
  rows.push(step('◎', it.name, 'En la sala, ' + placeInRoom(it) + '. ' + STATE[it.state], it.group.c, () => flyToItem(it)));
  openSheet('Cómo llegar: ' + it.name,
    el('p', {}, 'Es un camino corto por puertas, que prefiere las azules y evita el agua. No sabe qué mejoras tienes: puede pasar por bloques, lava o saltos que aún no superas.'),
    el('button', { className: 'btn ghost', onclick() { closeSheet(); fitRoute(); } }, 'Ver la ruta en el mapa'),
    el('ol', { className: 'steps' }, ...rows));
}
function step(sign, title, sub, color, go) {
  return el('li', {}, el('button', { onclick() { closeSheet(); go(); } },
    el('b', { style: color ? 'color:' + color : '' }, sign), el('span', {}, title, el('small', {}, sub))));
}
function fitRoute() {
  const xs = route.pts.map((p) => p[0]), ys = route.pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const land = vh < 500 && vw > vh, w = land ? vw - 480 : vw - 60, h = land ? vh - 60 : vh - $('guide').offsetHeight - 220;
  const s = Math.min(w / (x1 - x0 + 300), Math.max(120, h) / (y1 - y0 + 300), 1);
  flyTo((x0 + x1) / 2 - (land ? 120 / s : 0), (y0 + y1) / 2 + (land ? 0 : ($('guide').offsetHeight - 40) / 2 / s), s);
}

/* ---------- buscador ---------- */
function openSearch() {
  if (!guideOn()) { needFullMap(); return; }
  const list = el('div'), count = el('p', { className: 'count', role: 'status' });
  const chips = el('div', { className: 'chips' });
  const input = el('input', { type: 'search', value: filter.q, placeholder: 'Misiles, hielo, Maridia…', 'aria-label': 'Buscar objeto, sala o zona', enterKeyHint: 'search', autocomplete: 'off' });
  const hide = el('input', { type: 'checkbox', checked: filter.hide, onchange() { filter.hide = hide.checked; fill(); } });
  const show = el('input', { type: 'checkbox', checked: showItems, onchange() { showItems = show.checked; store.set('showItems', showItems); redraw(); } });
  function fill() {
    chips.replaceChildren(...[{ id: '', name: 'Todo', c: '#eef2ff' }, ...GROUPS].map((g) => {
      const all = items.filter((i) => !g.id || i.group.id === g.id);
      return el('button', { style: '--c:' + g.c, 'aria-pressed': String(filter.group === g.id), onclick() { filter.group = g.id; const x = chips.scrollLeft; fill(); chips.scrollLeft = x; } },
        g.name, el('small', {}, all.filter((i) => got.has(i.id)).length + '/' + all.length));
    }));
    const words = plain(filter.q).split(/\s+/).filter(Boolean);
    const found = items.filter((i) => (!filter.group || i.group.id === filter.group) && (!filter.hide || !got.has(i.id)) && words.every((w) => i.text.includes(w)))
      .sort((a, b) => distTo(a) - distTo(b) || a.id - b.id);
    count.textContent = found.length ? found.length + (found.length === 1 ? ' objeto' : ' objetos') + ', primero el más cercano ' + (origin().set ? 'a ti' : 'a la nave') : 'Nada coincide. Prueba con otro nombre o toca «Todo».';
    list.replaceChildren(...found.map((i) => {
      const check = el('input', { type: 'checkbox', checked: got.has(i.id), 'aria-label': 'Ya tengo: ' + i.name + ', ' + ROOMS[i.room][0], onchange() { setGot(i, check.checked); const t = $('sheetBody').scrollTop; fill(); $('sheetBody').scrollTop = t; } });
      return el('div', { className: 'row' + (got.has(i.id) ? ' got' : '') },
        el('button', { className: 'go', onclick() { closeSheet(); selectItem(i); } }, badge(i.group),
          el('span', {}, i.name + (i.group.id === 'gear' ? ' (' + i.en + ')' : ''), el('small', {}, ROOMS[i.room][0] + ' · ' + i.area))),
        el('label', { className: 'check' }, check));
    }));
  }
  input.oninput = () => { filter.q = input.value; fill(); };
  input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
  fill();
  openSheet('Buscar objetos', el('div', { className: 'searchbar' }, input, chips),
    el('label', { className: 'toggle' }, 'Ocultar los que ya tengo', hide),
    el('label', { className: 'toggle' }, 'Mostrar objetos en el mapa', show), count, list);
  $('sheet').classList.add('tall');
}
// Los objetos están ubicados sobre el mapa completo: con otro abierto, cambia a ese.
async function needFullMap() {
  openMap((await listMaps(db)).find((m) => m.id === 'zebes') || SCHEMA);
  openSearch();
}
function loadGuide() {
  got = new Set(store.get('got', [])); showItems = store.get('showItems', true); solved = null;
  target = guideOn() ? items.find((i) => i.id === store.get('target', null)) || null : null;
  route = target ? buildRoute(target) : null;
  renderGuide();
}
