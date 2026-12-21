#!/usr/bin/env python3
"""Leipoo Laajasalon korkeusmallin (10 m ruudukko) avoimista Terrarium-laatoista -> data/elevation.bin + data/elevation.json.
Käyttö: python3 tools/bake-elevation.py   (vaatii Pillow ja pääsyn s3.amazonaws.com-osoitteeseen)
Kaava: korkeus = R*256 + G + B/256 - 32768 (metriä).
Maaston muoto otetaan karkeasta z12-mallista (tasoittaa rakennukset ja puut pois), meren paikka tarkasta z14-mallista,
ja rannat tasataan nollaan, jotta maa ei nouse jyrkästi rannasta."""
import io, json, math, os, struct, subprocess, sys
from collections import deque
from PIL import Image

ORIGIN = (60.1695, 25.0515)
M_LAT = 110574
M_LON = 111320 * math.cos(math.radians(ORIGIN[0]))
BBOX = dict(s=60.145, w=25.010, n=60.195, e=25.095)
STEP = 10  # m
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data')

def tile_xy(lat, lon, z):
    n = 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n

def load_mosaic(z):
    x0, y1 = tile_xy(BBOX['s'] - 0.004, BBOX['w'] - 0.004, z)
    x1, y0 = tile_xy(BBOX['n'] + 0.004, BBOX['e'] + 0.004, z)
    tx0, tx1, ty0, ty1 = int(x0), int(x1), int(y0), int(y1)
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    mos = [0.0] * (W * H)
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png'
            png = subprocess.run(['curl', '-s', '-m', '60', '--fail', url], capture_output=True).stdout
            if not png:
                sys.exit('laatan haku epäonnistui: ' + url)
            px = Image.open(io.BytesIO(png)).convert('RGB').load()
            for j in range(256):
                for i in range(256):
                    r, g, b = px[i, j]
                    mos[((ty - ty0) * 256 + j) * W + (tx - tx0) * 256 + i] = r * 256 + g + b / 256 - 32768
    def sample(lat, lon):
        gx, gy = tile_xy(lat, lon, z)
        px, py = (gx - tx0) * 256 - 0.5, (gy - ty0) * 256 - 0.5
        ix, iy = int(math.floor(px)), int(math.floor(py))
        fx, fy = px - ix, py - iy
        ix = max(0, min(W - 2, ix)); iy = max(0, min(H - 2, iy))
        a, b = mos[iy * W + ix], mos[iy * W + ix + 1]
        c, d = mos[(iy + 1) * W + ix], mos[(iy + 1) * W + ix + 1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
    return sample

minx = math.floor((BBOX['w'] - ORIGIN[1]) * M_LON / STEP) * STEP
minn = math.floor((BBOX['s'] - ORIGIN[0]) * M_LAT / STEP) * STEP
maxx = (BBOX['e'] - ORIGIN[1]) * M_LON; maxn = (BBOX['n'] - ORIGIN[0]) * M_LAT
w = int((maxx - minx) / STEP) + 2; h = int((maxn - minn) / STEP) + 2

def grid(sample):
    out = []
    for j in range(h):
        lat = ORIGIN[0] + (minn + j * STEP) / M_LAT
        for i in range(w):
            out.append(sample(lat, ORIGIN[1] + (minx + i * STEP) / M_LON))
    return out

print('haetaan z14 (meren paikka)…'); g14 = grid(load_mosaic(14))
print('haetaan z12 (maaston muoto)…'); g12 = grid(load_mosaic(12))

# Terrarium-korkeudet ovat tässä datassa ellipsoidikorkeuksia: meren pinta on ~16 m. Nollataso = meren tyypillinen arvo.
base = sorted(g14)[int(0.05 * (len(g14) - 1))]
print('nollataso (meren pinta datassa)', round(base, 1), 'm')
sea = [v <= base + 0.6 for v in g14]
# etäisyys merestä (m), BFS 4-naapureilla
dist = [None] * (w * h); dq = deque()
for k, s in enumerate(sea):
    if s: dist[k] = 0; dq.append(k)
while dq:
    k = dq.popleft(); i, j = k % w, k // w
    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        a, b = i + di, j + dj
        if 0 <= a < w and 0 <= b < h and dist[b * w + a] is None:
            dist[b * w + a] = dist[k] + STEP; dq.append(b * w + a)
off = base
def smooth(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)
vals = []
for k in range(w * h):
    d = dist[k] if dist[k] is not None else 9999
    hgt = 0.0 if sea[k] else max(0.0, g12[k] - off) * smooth(d / 90.0)
    vals.append(int(round(hgt * 10)))
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'elevation.bin'), 'wb').write(struct.pack('<%dh' % len(vals), *vals))
json.dump(dict(minX=minx, minN=minn, step=STEP, w=w, h=h, unit=0.1, source='Terrarium z12 + z14 (avoin korkeusdata)'), open(os.path.join(OUT, 'elevation.json'), 'w'))
land = [v for v in vals if v > 0]
print('ruudukko', w, 'x', h, 'max', max(vals) / 10, 'maa-alan keskiarvo', round(sum(land) / max(1, len(land)) / 10, 1), 'merta', round(100 * sum(sea) / len(sea)), '%')
