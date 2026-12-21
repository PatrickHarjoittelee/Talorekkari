// Rakentaa 3D-maailman OpenStreetMap-datasta: maa, meri, tiet, rakennukset, puut, törmäyskartta ja minikartta.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, pip, area } from './geo.js';

const CELL = 4;
export const MINI_S = 3; // metriä / pikseli minikartan pohjakuvassa

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pienet talot: punamulta, keltainen, valkoinen, harmaansininen. Kerrostalot: rapatut vaaleat ja tiilen sävyt.
const WALLS_S = ['#b5533a', '#c25a3c', '#e2c47c', '#efe9dd', '#d7b88a', '#8d9a8a', '#a9bcc4', '#e8d8a8', '#b86a4b', '#f0ebe0'];
const WALLS_A = ['#e8d9a0', '#d9b58a', '#c98d6b', '#ddd6c8', '#b9b3a8', '#e6cfa0', '#a65d49', '#efe4c6'];

// Yksi kerros = 3 m x 3 m: ikkuna keskellä, reunat tasaista seinää (toistuu seinällä).
function makeWindowTexture() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#efefef'; x.fillRect(0, 0, S, S);
  x.fillStyle = '#d4d4d4'; x.fillRect(32, 98, 64, 5);        // ikkunalauta
  x.fillStyle = '#ffffff'; x.fillRect(35, 24, 58, 74);       // karmi
  x.fillStyle = '#3f566d'; x.fillRect(40, 29, 48, 64);       // lasi
  x.fillStyle = '#6f8aa3'; x.beginPath(); x.moveTo(40, 29); x.lineTo(62, 29); x.lineTo(40, 70); x.fill(); // heijastus
  x.fillStyle = '#ffffff'; x.fillRect(62, 29, 4, 64); x.fillRect(40, 59, 48, 4); // ristikko
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const hashId = (id) => ((Math.imul((id | 0) + 7919, 2654435761) >>> 0) % 1000) / 1000;
function plain(g) { // yhdistämistä varten: ei-indeksoitu, uv nollilla
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  return ng;
}
function paint(g, color) {
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const ROOFS = ['#4b4f55', '#6a3b32', '#3b4b5a', '#5b5b57', '#7b4a3a'];

function lam(color, layer = 0, extra = {}) {
  return new THREE.MeshLambertMaterial({
    color, polygonOffset: layer > 0, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer, side: THREE.DoubleSide, ...extra,
  });
}

function fillMesh(polys, color, y, layer) {
  const geos = [];
  for (const pts of polys) {
    if (!pts || pts.length < 3) continue;
    try {
      const shape = new THREE.Shape(pts.map(([x, n]) => new THREE.Vector2(x, n)));
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.deleteAttribute('uv');
      geos.push(g);
    } catch { /* viallinen monikulmio */ }
  }
  if (!geos.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(geos, false), lam(color, layer));
  mesh.position.y = y;
  return mesh;
}

function ribbonMesh(lines, color, y, layer, gh = null) {
  const pos = [], idx = [];
  for (let { pts, w } of lines) {
    if (pts.length < 2) continue;
    if (gh) { // tihennetään, jotta tie seuraa maastoa
      const dense = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.ceil(L / 9);
        for (let j = 1; j <= k; j++) dense.push([p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k]);
      }
      pts = dense;
    }
    const base = pos.length / 3;
    const hw = w / 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dn = b[1] - a[1];
      const len = Math.hypot(dx, dn) || 1;
      dx /= len; dn /= len;
      const nx = -dn, nn = dx;
      const yy = gh ? gh(p[0], p[1]) + 0.04 : 0;
      pos.push(p[0] + nx * hw, yy, -(p[1] + nn * hw), p[0] - nx * hw, yy, -(p[1] - nn * hw));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, lam(color, layer));
  mesh.position.y = y;
  return mesh;
}

// Pieni toistuva kohinakuva: rikkoo tasaisen värin (nurmi ei näytä maalatulta lattialta)
function makeDetailTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) {
    const px = r() * 256, py = r() * 256, rad = 1.5 + r() * 7;
    const v = r() < 0.5 ? 255 : 0;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      x.fillStyle = `rgba(${v},${v},${v},${0.035 + r() * 0.06})`;
      x.beginPath(); x.arc(px + ox, py + oy, rad, 0, 6.3); x.fill();
    }
  }
  for (let i = 0; i < 5000; i++) { // heinänkarvat
    const px = r() * 256, py = r() * 256, v = r() < 0.5 ? 255 : 0;
    x.fillStyle = `rgba(${v},${v},${v},0.16)`; x.fillRect(px, py, 1, 1 + r() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const KIND_COLOR = {
  park: '#9fcb80', garden: '#a5cf86', common: '#9fcb80', village_green: '#9fcb80', recreation_ground: '#a3cf86',
  nature_reserve: '#8cbf7a', grass: '#a3cf86', meadow: '#abd48a', grassland: '#a8cf86', scrub: '#78a864',
  heath: '#8fa86a', wetland: '#7fb59a', bare_rock: '#a9a8a0', cemetery: '#8ab07c',
  residential: '#98c07e', industrial: '#aaa89c', commercial: '#b1afa3', retail: '#b1afa3', farmland: '#c9d27e',
  allotments: '#8dc06f', brownfield: '#b3a98a', construction: '#b8a98c', pitch: '#c7b777', playground: '#d6c88a', beach: '#ead9a0',
};
const KIND_LAYER = { residential: 1, industrial: 1, commercial: 1, retail: 1, farmland: 1, allotments: 1, brownfield: 1, construction: 1, beach: 3, pitch: 4, playground: 4 };
const PARK_KINDS = new Set(['park', 'garden', 'common', 'village_green', 'recreation_ground', 'nature_reserve', 'grass', 'meadow']);

// Kattomuodot suorakulmaiselle rakennukselle: harja-, aumakatto, pyramidi ja pulpettikatto.
// o: { shape, rh (kattokorkeus), across (harja poikittain), total (h on kokonaiskorkeus) }. Palauttaa { g, chim, wallH } tai null.
const PITCHED = new Set(['gabled', 'gambrel', 'saltbox', 'hipped', 'mansard', 'half-hipped', 'pyramidal', 'skillion']);
function roofGeo(pts, h, color, chimney, o = {}) {
  const shape = o.shape || 'gabled';
  if (!PITCHED.has(shape)) return null;
  const tagged = !!o.shape;
  if (pts.length > 12) return null;
  const a = Math.abs(area(pts));
  if (a < 20 || a > (tagged ? 1800 : 420) || h > (tagged ? 30 : 13)) return null;
  let best = 0, th = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > best) { best = l; th = Math.atan2(q[1] - p[1], q[0] - p[0]); }
  }
  const c = Math.cos(th), sn = Math.sin(th);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const [x, n] of pts) {
    const u = x * c + n * sn, v = -x * sn + n * c;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  const L = u1 - u0, W = v1 - v0;
  if (L * W <= 0 || a / (L * W) < 0.72) return null;
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, hu = L / 2 + 0.35, hv = W / 2 + 0.35;
  const alongU = o.across ? hu < hv : hu >= hv;       // harjan suunta
  const half = alongU ? hv : hu, lenHalf = alongU ? hu : hv;
  let rh = o.rh;
  if (!rh) rh = shape === 'pyramidal' ? Math.min(5, Math.max(1.2, Math.min(hu, hv) * 0.9)) : shape === 'skillion' ? Math.min(2.5, Math.max(1, half * 0.35)) : Math.min(tagged ? 5 : 3.4, Math.max(1.1, half * 0.5));
  const wallH = o.total ? Math.max(2.5, h - rh) : h;
  const ins = shape === 'hipped' || shape === 'mansard' ? Math.min(half * 0.95, lenHalf * 0.9) : shape === 'half-hipped' ? half * 0.4 : shape === 'pyramidal' ? lenHalf - 0.01 : 0;
  const P = (u, y, v) => [u * c - v * sn, y, -(u * sn + v * c)]; // (x, y, z = -n)
  const A = P(uc - hu, 0, vc + hv), B = P(uc + hu, 0, vc + hv), D = P(uc - hu, 0, vc - hv), E = P(uc + hu, 0, vc - hv);
  let tris;
  if (shape === 'skillion') {
    const up = (q) => [q[0], q[1] + rh, q[2]];
    if (alongU) { // korkea reuna v = vc - hv
      const D2 = up(D), E2 = up(E);
      tris = [[A, B, E2], [A, E2, D2], [A, D, D2], [B, E, E2], [D, E, E2], [D, E2, D2]];
    } else {      // korkea reuna u = uc - hu
      const A2 = up(A), D2 = up(D);
      tris = [[A2, D2, E], [A2, E, B], [A, B, A2], [D, E, D2], [A, D, D2], [A, D2, A2]];
    }
  } else if (alongU) {
    const R1 = P(uc - hu + ins, rh, vc), R2 = P(uc + hu - ins, rh, vc);
    tris = [[A, B, R2], [A, R2, R1], [D, R2, E], [D, R1, R2], [A, D, R1], [B, E, R2]];
  } else {
    const R1 = P(uc, rh, vc - hv + ins), R2 = P(uc, rh, vc + hv - ins);
    tris = [[B, E, R1], [B, R1, R2], [A, D, R1], [A, R1, R2], [A, B, R2], [D, E, R1]];
  }
  const cen = P(uc, rh / 3, vc);
  const pos = [], nor = [], col = [];
  const cc = new THREE.Color(color);
  for (const t of tris) {
    let [p1, p2, p3] = t;
    const e1 = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]], e2 = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const mx = (p1[0] + p2[0] + p3[0]) / 3 - cen[0], my = (p1[1] + p2[1] + p3[1]) / 3 - cen[1], mz = (p1[2] + p2[2] + p3[2]) / 3 - cen[2];
    if (nx * mx + ny * my + nz * mz < 0) { [p2, p3] = [p3, p2]; nx = -nx; ny = -ny; nz = -nz; }
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    for (const q of [p1, p2, p3]) { pos.push(q[0], q[1] + wallH, q[2]); nor.push(nx, ny, nz); col.push(cc.r, cc.g, cc.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  let chim = null;
  if (chimney && shape !== 'skillion' && shape !== 'pyramidal') {
    const cp = alongU ? P(uc + hu * 0.45, 0, vc) : P(uc, 0, vc + hv * 0.45);
    chim = new THREE.BoxGeometry(0.6, 1.5, 0.6);
    chim.rotateY(-th);
    chim.translate(cp[0], wallH + rh * 0.9, cp[2]);
    chim = paint(plain(chim), '#8a4a3a');
  }
  return { g, chim, wallH };
}

export function buildWorld(scene, data) {
  const W = WORLD;
  const GW = Math.ceil((W.maxX - W.minX) / CELL) + 1;
  const GH = Math.ceil((W.maxN - W.minN) / CELL) + 1;
  const blocked = new Uint8Array(GW * GH);
  const cellOf = (x, n) => {
    const i = Math.floor((x - W.minX) / CELL), j = Math.floor((n - W.minN) / CELL);
    return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i;
  };
  function markPoly(poly) {
    let x0 = 1e9, n0 = 1e9, x1 = -1e9, n1 = -1e9;
    for (const [x, n] of poly) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (n < n0) n0 = n; if (n > n1) n1 = n;
      const c = cellOf(x, n); if (c >= 0) blocked[c] = 1;
    }
    const i0 = Math.max(0, Math.floor((x0 - W.minX) / CELL)), i1 = Math.min(GW - 1, Math.floor((x1 - W.minX) / CELL));
    const j0 = Math.max(0, Math.floor((n0 - W.minN) / CELL)), j1 = Math.min(GH - 1, Math.floor((n1 - W.minN) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (pip(W.minX + (i + 0.5) * CELL, W.minN + (j + 0.5) * CELL, poly)) blocked[j * GW + i] = 1;
      }
    }
  }
  for (const b of data.buildings) markPoly(b.pts);
  for (const w of data.water) markPoly(w);

  // ---- Maa ja meri ----
  const hasLand = data.land.length > 0;
  const landBoxes = data.land.map((r) => {
    let x0 = 1e9, n0 = 1e9, x1 = -1e9, n1 = -1e9;
    for (const [x, n] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (n < n0) n0 = n; if (n > n1) n1 = n; }
    return { r, x0, n0, x1, n1 };
  });
  const onLand = (x, n) => {
    if (!hasLand) return true;
    for (const b of landBoxes) if (x >= b.x0 && x <= b.x1 && n >= b.n0 && n <= b.n1 && pip(x, n, b.r)) return true;
    return false;
  };

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), lam('#3f86b0'));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.25;
  scene.add(sea);

  // ---- Maaston väri: yksi tekstuuri (maa, puistot, metsä, vesi) ----
  const TS = 3; // m / pikseli
  const tw = Math.ceil((W.maxX - W.minX) / TS), th = Math.ceil((W.maxN - W.minN) / TS);
  const tcv = document.createElement('canvas'); tcv.width = tw; tcv.height = th;
  const tx = tcv.getContext('2d', { willReadFrequently: true });
  const TX = (x) => (x - W.minX) / TS, TY = (n) => (W.maxN - n) / TS;
  const tpoly = (pts, fill) => { tx.beginPath(); pts.forEach(([x, n], i) => (i ? tx.lineTo(TX(x), TY(n)) : tx.moveTo(TX(x), TY(n)))); tx.closePath(); tx.fillStyle = fill; tx.fill(); };
  tx.fillStyle = '#3f86b0'; tx.fillRect(0, 0, tw, th);
  if (hasLand) data.land.forEach((r) => tpoly(r, '#8fb872')); else { tx.fillStyle = '#8fb872'; tx.fillRect(0, 0, tw, th); }
  const greens = data.green.filter((g) => KIND_COLOR[g.kind]).sort((a, b) => (KIND_LAYER[a.kind] ?? 2) - (KIND_LAYER[b.kind] ?? 2));
  for (const g of greens) tpoly(g.pts, KIND_COLOR[g.kind]);
  data.wood.forEach((w) => tpoly(w, '#6aa561'));
  data.water.forEach((w) => tpoly(w, '#3f86b0'));
  const pix = tx.getImageData(0, 0, tw, th).data;
  const isWaterPx = (x, n) => {
    const i = Math.floor(TX(x)), j = Math.floor(TY(n));
    if (i < 0 || j < 0 || i >= tw || j >= th) return true;
    const k = (j * tw + i) * 4;
    return pix[k + 2] > pix[k] + 40 && pix[k + 2] > pix[k + 1] + 10;
  };
  const groundTex = new THREE.CanvasTexture(tcv);
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = 4;
  groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping;

  // ---- Korkeusmalli ja maastomesh (20 m ruudukko) ----
  const E = data.elev;
  const eAt = (x, n) => {
    if (!E) return 0;
    const fx = (x - E.minX) / E.step, fy = (n - E.minN) / E.step;
    let i = Math.floor(fx), j = Math.floor(fy);
    i = Math.max(0, Math.min(E.w - 2, i)); j = Math.max(0, Math.min(E.h - 2, j));
    const ax = Math.max(0, Math.min(1, fx - i)), ay = Math.max(0, Math.min(1, fy - j)), k = j * E.w + i, v = E.vals;
    return ((v[k] * (1 - ax) + v[k + 1] * ax) * (1 - ay) + (v[k + E.w] * (1 - ax) + v[k + E.w + 1] * ax) * ay) * E.unit;
  };
  const T = 25;
  const NX = Math.ceil((tw * TS) / T) + 1, NZ = Math.ceil((th * TS) / T) + 1;
  const TH = new Float32Array(NX * NZ);     // pelin maanpinta (>= 0.05)
  const meshY = new Float32Array(NX * NZ);  // piirrettävä pinta (meri uppoaa)
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const x = W.minX + i * T, n = W.minN + j * T;
      const g = E ? Math.max(0.05, eAt(x, n)) : 0.05;
      TH[j * NX + i] = g;
      meshY[j * NX + i] = isWaterPx(x, n) ? -0.6 : g;
    }
  }
  const heightAt = (x, n) => {
    if (!E) return 0;
    const fx = (x - W.minX) / T, fy = (n - W.minN) / T;
    let i = Math.floor(fx), j = Math.floor(fy);
    i = Math.max(0, Math.min(NX - 2, i)); j = Math.max(0, Math.min(NZ - 2, j));
    const ax = Math.max(0, Math.min(1, fx - i)), ay = Math.max(0, Math.min(1, fy - j)), k = j * NX + i;
    return (TH[k] * (1 - ax) + TH[k + 1] * ax) * (1 - ay) + (TH[k + NX] * (1 - ax) + TH[k + NX + 1] * ax) * ay;
  };
  {
    const pos = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2), idx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i, x = W.minX + i * T, n = W.minN + j * T;
        pos[k * 3] = x; pos[k * 3 + 1] = meshY[k]; pos[k * 3 + 2] = -n;
        uv[k * 2] = (x - W.minX) / (tw * TS); uv[k * 2 + 1] = 1 - (W.maxN - n) / (th * TS);
      }
    }
    let q = 0;
    for (let j = 0; j < NZ - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
        idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c;   // yläpuoli (z = -n)
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(new THREE.BufferAttribute(idx, 1));
    tg.computeVertexNormals();
    const detail = makeDetailTexture();
    const tmat = new THREE.MeshLambertMaterial({ map: groundTex });
    tmat.onBeforeCompile = (sh) => {
      sh.uniforms.detailMap = { value: detail };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform sampler2D detailMap;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float dA = texture2D(detailMap, vWPos.xz * 0.19).r;
          float dB = texture2D(detailMap, vWPos.xz * 0.023 + 0.37).r;
          diffuseColor.rgb *= (0.74 + 0.52 * dA) * (0.82 + 0.36 * dB);`);
    };
    const terrain = new THREE.Mesh(tg, tmat);
    terrain.receiveShadow = true;
    scene.add(terrain);
  }
  if (hasLand) {
    for (const r of data.land) {
      const shore = ribbonMesh([{ pts: [...r, r[0]], w: 2.8 }], '#e9f5f7', 0.07, 5, heightAt);
      if (shore) scene.add(shore);
    }
  }

  const parks = data.green.filter((g) => PARK_KINDS.has(g.kind));

  // ---- Tiet ----
  const byKind = (k) => data.roads.filter((r) => r.kind === k);
  for (const [k, color, y, layer] of [
    ['minor', '#767a7e', 0.08, 6], ['road', '#5d6166', 0.09, 7], ['main', '#4a4e54', 0.1, 8], ['path', '#cdb88e', 0.12, 9],
  ]) {
    const m = ribbonMesh(byKind(k), color, y, layer, heightAt);
    if (m) { m.receiveShadow = true; scene.add(m); }
  }

  // ---- Rakennukset: seinät ikkunakuvioineen, harjakatot, savupiiput ----
  const winTex = makeWindowTexture();
  const geos = [];
  for (const b of data.buildings) {
    try {
      const pts = b.pts.slice();
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (pts.length < 3) continue;
      let sa = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; sa += p[0] * q[1] - q[0] * p[1]; }
      const ccw = sa > 0, ar = Math.abs(sa) / 2;
      const small = b.h <= 7.5 && ar < 420;
      const pal = small ? WALLS_S : WALLS_A;
      const wallC = new THREE.Color(b.wc || pal[Math.abs(b.id) % pal.length]).multiplyScalar(b.wc ? 0.97 + 0.06 * hashId(b.id) : 0.93 + 0.14 * hashId(b.id));
      // katto ensin: kattomuoto voi muuttaa seinän korkeutta (OSM:n height = kokonaiskorkeus)
      const roofColor = b.rc || ROOFS[Math.abs(b.id * 7) % ROOFS.length];
      const rg = roofGeo(b.pts, b.h, roofColor, hashId(b.id + 3) > 0.35 && !b.part, { shape: b.rs, rh: b.rh, across: !!b.ro, total: !!(b.hh && b.rs) });
      const top = rg ? rg.wallH : b.h;
      const y0 = b.mh && top - b.mh > 2 ? b.mh : 0;
      const floors = Math.max(1, Math.round((top - y0) / 3));
      // maasto: talo istuu alimpaan kulmaan, seinät jatkuvat alas rinteen yli
      let gmin = 1e9, gmax = -1e9;
      for (const [x, n] of pts) { const g = heightAt(x, n); if (g < gmin) gmin = g; if (g > gmax) gmax = g; }
      const drop = gmax - gmin + 0.3, geoStart = geos.length;

      // seinät: oma uv, ikkunoita ~3 m välein
      const pos = [], nor = [], uv = [], col = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const dx = q[0] - p[0], dn = q[1] - p[1], len = Math.hypot(dx, dn);
        if (len < 0.3) continue;
        const nx = (ccw ? dn : -dn) / len, nz = (ccw ? dx : -dx) / len;
        const nw = len < 2.2 ? 1 : Math.max(1, Math.round(len / 3.2));
        const A = [p[0], y0 - drop, -p[1]], B = [q[0], y0 - drop, -q[1]], C = [q[0], top, -q[1]], D = [p[0], top, -p[1]];
        const vb = -drop / 3, U = [[0, vb], [nw, vb], [nw, floors], [0, floors]];
        for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3]]) {
          for (const k of [i0, i1, i2]) {
            const V = [A, B, C, D][k];
            pos.push(V[0], V[1], V[2]); nor.push(nx, 0, nz); uv.push(U[k][0], U[k][1]); col.push(wallC.r, wallC.g, wallC.b);
          }
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      wg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geos.push(wg);

      // katto
      if (rg) {
        geos.push(plain(rg.g));
        if (rg.chim) geos.push(rg.chim);
      } else {
        const shape = new THREE.Shape(pts.map(([x, n]) => new THREE.Vector2(x, n)));
        const cg = new THREE.ShapeGeometry(shape);
        cg.translate(0, 0, top);
        cg.rotateX(-Math.PI / 2);
        geos.push(paint(plain(cg), b.rc || (small ? roofColor : '#7d8186')));
      }
      for (let gi = geoStart; gi < geos.length; gi++) geos[gi].translate(0, gmin, 0);
    } catch { /* ohitetaan */ }
  }
  if (geos.length) {
    const merged = mergeGeometries(geos, false);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: winTex, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.position.y = 0.05;
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    geos.forEach((g) => g.dispose());
  }

  // ---- Puut ----
  const rnd = mulberry32(12345);
  const treePts = [];
  const scatter = (poly, perM2, cap) => {
    const a = Math.abs(area(poly));
    let want = Math.min(cap, Math.floor(a / perM2));
    let x0 = 1e9, n0 = 1e9, x1 = -1e9, n1 = -1e9;
    for (const [x, n] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (n < n0) n0 = n; if (n > n1) n1 = n; }
    for (let tries = 0; want > 0 && tries < want * 6; tries++) {
      const x = x0 + rnd() * (x1 - x0), n = n0 + rnd() * (n1 - n0);
      if (!pip(x, n, poly)) continue;
      const c = cellOf(x, n);
      if (c < 0 || blocked[c]) continue;
      treePts.push([x, n]);
      want--;
    }
  };
  for (const w of data.wood) scatter(w, 90, 900);
  for (const p of parks) scatter(p.pts, 700, 120);
  const MAXT = 9000;
  const trees = treePts.filter(() => true).slice(0, MAXT).filter(([x, n]) => onLand(x, n));
  if (trees.length) {
    const trunkG = new THREE.CylinderGeometry(0.15, 0.22, 2, 5); trunkG.translate(0, 1, 0);
    const crownG = new THREE.ConeGeometry(1.7, 5.5, 6); crownG.translate(0, 4.4, 0);
    const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: '#6b4a32' }), trees.length);
    const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshLambertMaterial({ color: '#ffffff' }), trees.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    trees.forEach(([x, n], i) => {
      const k = 0.75 + rnd() * 0.8;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      s.set(k, k * (0.9 + rnd() * 0.4), k);
      p.set(x, 0.05 + heightAt(x, n), -n);
      m4.compose(p, q, s);
      trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
      c.setHSL(0.3 + rnd() * 0.06, 0.4 + rnd() * 0.15, 0.2 + rnd() * 0.1);
      crowns.setColorAt(i, c);
    });
    trunks.castShadow = true; crowns.castShadow = true;
    scene.add(trunks, crowns);
  }

  // Yksittäiset OSM-puut (katujen ja pihojen lehtipuut)
  const nodeTrees = (data.trees || []).filter(([x, n]) => { const c = cellOf(x, n); return c >= 0 && !blocked[c] && onLand(x, n); });
  if (nodeTrees.length) {
    const tG = new THREE.CylinderGeometry(0.14, 0.2, 2.6, 5); tG.translate(0, 1.3, 0);
    const cG = new THREE.IcosahedronGeometry(2.1, 0); cG.translate(0, 4.4, 0);
    const tr = new THREE.InstancedMesh(tG, new THREE.MeshLambertMaterial({ color: '#6b4a32' }), nodeTrees.length);
    const cr = new THREE.InstancedMesh(cG, new THREE.MeshLambertMaterial({ color: '#ffffff' }), nodeTrees.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color();
    nodeTrees.forEach(([x, n], i) => {
      const k = 0.8 + rnd() * 0.7;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      sc.set(k, k * (0.85 + rnd() * 0.4), k); ps.set(x, 0.05 + heightAt(x, n), -n);
      m4.compose(ps, q, sc); tr.setMatrixAt(i, m4); cr.setMatrixAt(i, m4);
      col.setHSL(0.24 + rnd() * 0.1, 0.45 + rnd() * 0.15, 0.27 + rnd() * 0.12); cr.setColorAt(i, col);
    });
    tr.castShadow = true; cr.castShadow = true;
    scene.add(tr, cr);
  }

  // Katulamput
  const lamps = (data.lamps || []).filter(([x, n]) => onLand(x, n));
  if (lamps.length) {
    const pG = new THREE.CylinderGeometry(0.07, 0.1, 6, 5); pG.translate(0, 3, 0);
    const hG = new THREE.SphereGeometry(0.32, 6, 5); hG.translate(0, 6.15, 0);
    const poles = new THREE.InstancedMesh(pG, new THREE.MeshLambertMaterial({ color: '#4a4f55' }), lamps.length);
    const heads = new THREE.InstancedMesh(hG, new THREE.MeshBasicMaterial({ color: '#ffe9a8' }), lamps.length);
    const m4 = new THREE.Matrix4();
    lamps.forEach(([x, n], i) => { m4.makeTranslation(x, 0.05 + heightAt(x, n), -n); poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); });
    scene.add(poles, heads);
  }

  // ---- Kalliot: lohkareet kalliopolygoneissa, kallioseinämillä, OSM-kivissä ja metsissä ----
  {
    const spots = []; // [x, n, koko]
    const rr = mulberry32(777);
    const inPoly = (poly, perM2, cap, size) => {
      const a = Math.abs(area(poly));
      let want = Math.min(cap, Math.floor(a / perM2));
      let x0 = 1e9, n0 = 1e9, x1 = -1e9, n1 = -1e9;
      for (const [x, n] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (n < n0) n0 = n; if (n > n1) n1 = n; }
      for (let tries = 0; want > 0 && tries < want * 8; tries++) {
        const x = x0 + rr() * (x1 - x0), n = n0 + rr() * (n1 - n0);
        if (!pip(x, n, poly)) continue;
        const c = cellOf(x, n); if (c < 0 || blocked[c]) continue;
        spots.push([x, n, size * (0.5 + rr() * 1.2)]); want--;
      }
    };
    for (const g of data.green) if (g.kind === 'bare_rock') inPoly(g.pts, 55, 140, 1.9);
    for (const w of data.wood) inPoly(w, 4500, 25, 1.2);   // siellä täällä kiviä metsässä
    for (const cl of data.cliffs || []) {
      for (let i = 1; i < cl.length; i++) {
        const p = cl[i - 1], q = cl[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let d = 0; d < L; d += 2.6) {
          const t = d / L, x = p[0] + (q[0] - p[0]) * t + (rr() - 0.5) * 2, n = p[1] + (q[1] - p[1]) * t + (rr() - 0.5) * 2;
          if (onLand(x, n)) spots.push([x, n, 1.4 + rr() * 1.6]);
        }
      }
    }
    for (const [x, n] of data.rocks || []) if (onLand(x, n)) spots.push([x, n, 1.3 + rr() * 0.8]);
    const rocks = spots.filter(([x, n]) => onLand(x, n)).slice(0, 1800);
    if (rocks.length) {
      const rg = new THREE.DodecahedronGeometry(1, 0);
      const rm = new THREE.InstancedMesh(rg, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), rocks.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color();
      rocks.forEach(([x, n, k], i) => {
        e.set((rr() - 0.5) * 0.5, rr() * 6.28, (rr() - 0.5) * 0.5); q.setFromEuler(e);
        sc.set(k * (0.9 + rr() * 0.5), k * (0.45 + rr() * 0.3), k * (0.9 + rr() * 0.5));
        ps.set(x, heightAt(x, n) + k * 0.12, -n);
        m4.compose(ps, q, sc); rm.setMatrixAt(i, m4);
        const g = 0.5 + rr() * 0.22; col.setRGB(g, g * (0.97 + rr() * 0.06), g * (0.93 + rr() * 0.08)); rm.setColorAt(i, col);
      });
      rm.castShadow = true; rm.receiveShadow = true;
      scene.add(rm);
      // pienet kivet tukevat: estävät kulun vain suurimmat lohkareet
      for (const [x, n, k] of rocks) if (k > 2.2) { const c = cellOf(x, n); if (c >= 0) blocked[c] = 1; }
    }
  }

  // ---- Kulku ja vapaat paikat ----
  function walkable(x, n, r = 1.2) {
    if (x < W.minX + 6 || x > W.maxX - 6 || n < W.minN + 6 || n > W.maxN - 6) return false;
    if (!onLand(x, n)) return false;
    for (const [dx, dn] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const c = cellOf(x + dx, n + dn);
      if (c < 0 || blocked[c]) return false;
    }
    return true;
  }
  function findFree(x, n, maxR = 200, clear = 2.5) {
    for (let r = 0; r <= maxR; r += 3) {
      const steps = r === 0 ? 1 : Math.max(8, Math.round((r * 2 * Math.PI) / 4));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r;
        const px = x + Math.cos(a) * r, pn = n + Math.sin(a) * r;
        if (walkable(px, pn, clear)) return { x: px, n: pn };
      }
    }
    return null;
  }

  // ---- Minikartan pohjakuva ----
  const mc = document.createElement('canvas');
  mc.width = Math.ceil((W.maxX - W.minX) / MINI_S);
  mc.height = Math.ceil((W.maxN - W.minN) / MINI_S);
  const cx = mc.getContext('2d');
  const X = (x) => (x - W.minX) / MINI_S, Y = (n) => (W.maxN - n) / MINI_S;
  const poly = (pts, fill) => { cx.beginPath(); pts.forEach(([x, n], i) => (i ? cx.lineTo(X(x), Y(n)) : cx.moveTo(X(x), Y(n)))); cx.closePath(); cx.fillStyle = fill; cx.fill(); };
  cx.fillStyle = '#3f86b0'; cx.fillRect(0, 0, mc.width, mc.height);
  if (hasLand) data.land.forEach((r) => poly(r, '#8fb872')); else { cx.fillStyle = '#8fb872'; cx.fillRect(0, 0, mc.width, mc.height); }
  data.green.forEach((g) => poly(g.pts, KIND_COLOR[g.kind] || '#a9d38a'));
  data.wood.forEach((w) => poly(w, '#5f9a5a'));
  data.water.forEach((w) => poly(w, '#3f86b0'));
  cx.lineCap = 'round'; cx.lineJoin = 'round';
  for (const r of data.roads) {
    cx.beginPath(); r.pts.forEach(([x, n], i) => (i ? cx.lineTo(X(x), Y(n)) : cx.moveTo(X(x), Y(n))));
    cx.strokeStyle = r.kind === 'path' ? '#d9c79c' : '#f4f1ea';
    cx.lineWidth = Math.max(1, r.w / MINI_S * (r.kind === 'path' ? 1.2 : 1.1));
    cx.stroke();
  }
  data.buildings.forEach((b) => poly(b.pts, '#b9b2a6'));

  return { walkable, findFree, onLand, heightAt, mini: { canvas: mc, S: MINI_S } };
}
