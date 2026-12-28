"""Genera data.js: salas, puertas y los 100 objetos, en píxeles del mapa completo.

Uso: python -I tools/build-data.py CARPETA data.js
CARPETA debe contener:
  8F.asm y 83.asm  src/bank_8F.asm y bank_83.asm de InsaneFirebat/sm_disassembly (0BSD)
  vg/              copia de vg-json-data/sm-json-data (CC BY 4.0): nombres y forma de las salas
"""
import glob, json, re, sys

D, OUT = sys.argv[1:3]
A = open(D + '/8F.asm', encoding='utf-8').read()
B = open(D + '/83.asm', encoding='utf-8').read()
# Desplazamiento de cada área del juego dentro del mapa de snesmaps, en pantallas de 256 px.
# Hallado comparando la forma de las salas con el mapa.
OFFSET = {0: (-2, 0), 1: (-5, 18), 2: (26, 38), 3: (32, -10), 4: (23, 18), 5: (-5, 0)}
# Salas que el mapa dibuja corridas
MOVED = {n: (7, 0) for n in ('EastOcean', 'ForgottenHighwayElbow', 'ForgottenHighwayElev', 'ForgottenHighwayKagos', 'CrabMaze')}
MOVED['WarehouseETank'] = (-0.125, 1)
SKIP = re.compile(r'Debug|Ceres|TourianEscape')
TYPES = [('SuperMissile', 'super'), ('PowerBomb', 'pb'), ('Missile', 'missile'), ('EnergyTank', 'energy'), ('ReserveTank', 'reserve'),
         ('MorphBall', 'morph'), ('Bombs', 'bombs'), ('ChargeBeam', 'charge'), ('Spazer', 'spazer'), ('VariaSuit', 'varia'),
         ('HiJump', 'hijump'), ('SpeedBooster', 'speed'), ('IceBeam', 'ice'), ('WaveBeam', 'wave'), ('Grapple', 'grapple'),
         ('Xray', 'xray'), ('GravitySuit', 'gravity'), ('SpaceJump', 'space'), ('SpringBall', 'spring'), ('Plasma', 'plasma'), ('ScrewAttack', 'screw')]

num = lambda s: int(s[1:], 16) if s.startswith('$') else int(s)
def args(name, text):
    return [x.strip() for x in re.search(name + r'\(([^)]*)\)', text)[1].split(',')]
def blocks(text):
    out, cur = {}, None
    for line in text.split('\n'):
        m = re.match(r'([A-Za-z_]\w*):', line)
        if m: cur = m[1]; out[cur] = ''
        elif cur: out[cur] += line.split(';')[0] + '\n'
    return out

a, b = blocks(A), blocks(B)
addr = {m[1]: int(m[2], 16) for m in re.finditer(r'^RoomHeader_(\w+):\s*;8F(\w{4})', A, re.M)}
info = {}
for f in glob.glob(D + '/vg/**/region/**/*.json', recursive=True):
    j = json.load(open(f, encoding='utf-8'))
    if isinstance(j, dict) and 'roomAddress' in j: info[int(j['roomAddress'], 16) & 0xffff] = j

rooms, items, caps = {}, {}, {}
for label, text in a.items():
    if not label.startswith('RoomHeader_') or '%area' not in text or SKIP.search(label): continue
    n = label[11:]; area = num(args('%area', text)[0])
    if area not in OFFSET: continue
    x, y = map(num, args('%positions', text)); ox, oy = OFFSET[area]
    j = info[addr[n]]
    rooms[n] = dict(i=len(rooms), name=j['name'], area=area, x=x + ox + MOVED.get(n, (0, 0))[0], y=y + oy + MOVED.get(n, (0, 0))[1],
                    mask=[''.join('1' if v else '0' for v in r) for r in j['mapTileMask']],
                    doors=re.findall(r'dw (Door_\w+)', a.get(args('%doorList', text)[0], '')))
    pops = {p for s, t in a.items() if re.fullmatch('RoomState_' + re.escape(n) + r'(_\d+)?', s) for p in re.findall(r'PLMPop\((\w+)\)', t)}
    for p in sorted(pops):
        for t, px, py, arg in re.findall(r'PLMPopEntry\((?:PLMEntries_)?(\w+), *(\S+), *(\S+), *([^)]+)\)', a.get(p, '')):
            px, py = num(px), num(py)
            if re.search(r'(Tank|Orb|ShotBlock|MorphBall)$', t):
                kind = 'chozo' if t.endswith('Orb') else 'block' if t.endswith('ShotBlock') else 'open'
                items[num(arg)] = [num(arg), next(v for k, v in TYPES if t.startswith(k)), int(rooms[n]['x'] * 256) + px * 16 + 8, rooms[n]['y'] * 256 + py * 16 + 8, rooms[n]['i'], kind]
            m = re.match(r'(grey|red|green|yellow|EyeDoor)(?:Door)?Facing', t) or re.match(r'(bombTorizoGrey)Door', t)
            if m: caps.setdefault(n, []).append((px, py, {'EyeDoor': 'eye', 'bombTorizoGrey': 'grey'}.get(m[1], m[1])))

arrive = []  # (desde, hacia, pantalla, punto, dirección)
for n, r in rooms.items():
    for d in dict.fromkeys(r['doors']):
        t = b.get(d, '')
        if '%destination' not in t: continue
        to = args('%destination', t)[0].replace('RoomHeader_', '')
        if to not in rooms or (n, to) == ('WaterwayETank', 'KraidRefill'): continue  # esa puerta no existe en el juego
        q = rooms[to]; k = num(args('%direction', t)[0]) & 3
        sx, sy = map(num, args('%screenPos', t)); cx, cy = map(num, args('%doorPos', t))
        lx, ly = sx * 256 + 128, sy * 256 + 128
        if k == 0: lx = sx * 256 + 8
        if k == 1: lx = sx * 256 + 248
        if k == 2: ly = sy * 256 + 8
        if k == 3: ly = sy * 256 + 248
        if k < 2 and cy // 16 == sy: ly = cy * 16 + 32
        if k > 1 and cx // 16 == sx and cx: lx = cx * 16 + 32
        arrive.append((n, to, (sx, sy), (int(q['x'] * 256) + lx, q['y'] * 256 + ly), k))

links, oneway = [], []
for n, to, s, p, k in arrive:
    back = [v for v in arrive if v[0] == to and v[1] == n and v[4] == k ^ 1]
    r = rooms[n]
    if back:
        v = min(back, key=lambda v: abs(v[3][0] - p[0]) + abs(v[3][1] - p[1])); es, ep = v[2], v[3]
    else:  # sin regreso: la salida es la pantalla más cercana al punto de llegada
        cells = [(x, y) for y, row in enumerate(r['mask']) for x, c in enumerate(row) if c == '1']
        es = min(cells, key=lambda c: abs((r['x'] + c[0]) * 256 + 128 - p[0]) + abs((r['y'] + c[1]) * 256 + 128 - p[1]))
        ep = ((r['x'] + es[0]) * 256 + 128, (r['y'] + es[1]) * 256 + 128); oneway.append((n, to))
    for q, c in ((r, es), (rooms[to], s)):
        assert q['mask'][c[1]][c[0]] == '1', (n, to, c)
    lx, ly = ep[0] / 16 - r['x'] * 16, ep[1] / 16 - r['y'] * 16
    cap = next((c for x, y, c in caps.get(n, []) if abs(x - lx) + abs(y - ly) < 6), '')
    links.append([r['i'], *es, *ep, rooms[to]['i'], *s, *p, k, cap])

assert len(items) == 100, len(items)
dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
rows = lambda v: '[\n' + ',\n'.join(map(dump, v)) + '\n]'
with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// Generado por tools/build-data.py. No editar a mano.\n')
    f.write('// Posiciones: sm_disassembly (0BSD). Nombres y forma de salas: sm-json-data (CC BY 4.0).\n')
    f.write('// sala: [nombre, área, x, y, forma]\nconst ROOMS = ' + rows([[r['name'], r['area'], r['x'], r['y'], r['mask']] for r in rooms.values()]) + ';\n')
    f.write('// puerta: [sala, pantalla x, y, px, py, sala destino, pantalla x, y, px, py, dirección, color]\nconst LINKS = ' + rows(links) + ';\n')
    f.write('// objeto: [id, tipo, px, py, sala, cómo está]\nconst ITEMS = ' + rows([items[k] for k in sorted(items)]) + ';\n')
print(len(rooms), 'salas', len(links), 'puertas; sin regreso:', oneway)
far = [(ROOM[0], ROOM[1]) for ROOM in [((n, to), round(((l[3]-l[8])**2 + (l[4]-l[9])**2) ** .5)) for (n, to, *_), l in zip(arrive, links)] if ROOM[1] > 300]
print('puertas largas:', far)
