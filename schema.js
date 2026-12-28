'use strict';
// Mapa propio, dibujado desde data.js. No necesita la imagen de snesmaps y abre al instante.
const SCHEMA = { id: 'zebes', name: 'Zebes', w: 16896, h: 14336, top: 6, schema: true };
const AREA_FILL = ['#2c468f', '#1f6b40', '#8f3f22', '#75651f', '#63388f', '#555d70'];
const AREA_EDGE = ['#a9c0ff', '#8fe9ae', '#ffb08c', '#f0dc86', '#d9b0ff', '#dde3f0'];
const shapes = ROOMS.map(([name, area, rx, ry, mask]) => {
  const fill = new Path2D(), edge = new Path2D(), grid = new Path2D(), on = (x, y) => mask[y] && mask[y][x] === '1';
  mask.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '1') return;
    const X = (rx + x) * 256, Y = (ry + y) * 256;
    fill.rect(X, Y, 256, 256);
    const side = (open, x0, y0, x1, y1) => { const p = open ? grid : edge; p.moveTo(x0, y0); p.lineTo(x1, y1); };
    side(on(x, y - 1), X, Y, X + 256, Y); side(on(x - 1, y), X, Y, X, Y + 256);
    if (!on(x, y + 1)) side(false, X, Y + 256, X + 256, Y + 256);
    if (!on(x + 1, y)) side(false, X + 256, Y, X + 256, Y + 256);
  }));
  // El nombre va en el primer tramo de pantallas de la fila de arriba.
  const top = mask.findIndex((row) => row.includes('1')), first = mask[top].indexOf('1'), run = mask[top].slice(first).match(/^1+/)[0].length;
  return { name, area, fill, edge, grid, x: rx * 256, y: ry * 256, w: mask[0].length * 256, h: mask.length * 256, tx: (rx + first) * 256, ty: (ry + top) * 256, tw: run * 256, len: 0 };
});
// Ascensores y pasos entre salas que en el mapa quedan separadas.
const shafts = new Path2D();
for (const l of LINKS) if (Math.hypot(l[3] - l[8], l[4] - l[9]) > 300) { shafts.moveTo(l[3], l[4]); shafts.lineTo(l[8], l[9]); }

function paintSchema(c, z, ox, oy, W, H, names) {
  const seen = shapes.filter((r) => r.x * z + ox < W && (r.x + r.w) * z + ox > 0 && r.y * z + oy < H && (r.y + r.h) * z + oy > 0);
  c.save(); c.setTransform(z, 0, 0, z, ox, oy); c.lineCap = 'square';
  c.strokeStyle = '#5f7fd6'; c.lineWidth = Math.max(40, 2 / z); c.stroke(shafts);
  for (const r of seen) { c.fillStyle = AREA_FILL[r.area]; c.fill(r.fill); }
  if (256 * z > 14) { c.strokeStyle = 'rgb(255 255 255 / .13)'; c.lineWidth = 1 / z; for (const r of seen) c.stroke(r.grid); }
  c.lineWidth = Math.min(16, Math.max(1.2 * dpr / z, 5));
  for (const r of seen) { c.strokeStyle = AREA_EDGE[r.area]; c.stroke(r.edge); }
  if (256 * z > 14 * dpr) for (const l of LINKS) { // puertas: azules o del color de su cierre
    const x = l[3] * z + ox, y = l[4] * z + oy;
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    c.fillStyle = l[11] ? DOOR[l[11]][1] : '#58b7ff';
    if (l[10] < 2) c.fillRect(l[3] - 12, l[4] - 40, 24, 80); else c.fillRect(l[3] - 40, l[4] - 12, 80, 24);
  }
  c.restore();
  if (!names || 256 * z < 34 * dpr) return;
  c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = '600 12px system-ui, sans-serif'; c.textBaseline = 'top'; c.fillStyle = '#fff';
  for (const r of seen) {
    r.len ||= c.measureText(r.name).width;
    const px = (r.tx * z + ox) / dpr, w = r.tw * z / dpr;
    // En salas largas el nombre acompaña al borde de la pantalla.
    if (r.len + 14 < w) c.fillText(r.name, Math.min(Math.max(px + 8, 8), px + w - r.len - 6), (r.ty * z + oy) / dpr + 7);
  }
  c.restore();
}
let schemaSmall = null;
function schemaOverview() {
  if (!schemaSmall) {
    schemaSmall = document.createElement('canvas'); schemaSmall.width = 792; schemaSmall.height = 672;
    paintSchema(schemaSmall.getContext('2d'), 792 / SCHEMA.w, 0, 0, 792, 672, false);
  }
  return schemaSmall;
}
