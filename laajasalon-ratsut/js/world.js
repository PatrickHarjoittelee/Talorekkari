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

const WALLS = ['#e9d9a6', '#d9a066', '#c9573f', '#eee7da', '#b8c4cc', '#d6c2a0', '#a85d4a', '#cfd8c0', '#e6c3a1'];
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

function ribbonMesh(lines, color, y, layer) {
  const pos = [], idx = [];
  for (const { pts, w } of lines) {
    if (pts.length < 2) continue;
    const base = pos.length / 3;
    const hw = w / 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dn = b[1] - a[1];
      const len = Math.hypot(dx, dn) || 1;
      dx /= len; dn /= len;
      const nx = -dn, nn = dx;
      pos.push(p[0] + nx * hw, 0, -(p[1] + nn * hw), p[0] - nx * hw, 0, -(p[1] - nn * hw));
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

const KIND_COLOR = {
  park: '#9fcb80', garden: '#a5cf86', common: '#9fcb80', village_green: '#9fcb80', recreation_ground: '#a3cf86',
  nature_reserve: '#8cbf7a', grass: '#a3cf86', meadow: '#abd48a', grassland: '#a8cf86', scrub: '#78a864',
  heath: '#8fa86a', wetland: '#7fb59a', bare_rock: '#a9a8a0', cemetery: '#8ab07c',
  residential: '#98c07e', industrial: '#aaa89c', commercial: '#b1afa3', retail: '#b1afa3', farmland: '#c9d27e',
  allotments: '#8dc06f', brownfield: '#b3a98a', construction: '#b8a98c', pitch: '#c7b777', playground: '#d6c88a', beach: '#ead9a0',
};
const KIND_LAYER = { residential: 1, industrial: 1, commercial: 1, retail: 1, farmland: 1, allotments: 1, brownfield: 1, construction: 1, beach: 3, pitch: 4, playground: 4 };
const PARK_KINDS = new Set(['park', 'garden', 'common', 'village_green', 'recreation_ground', 'nature_reserve', 'grass', 'meadow']);

// Harjakatto pienelle suorakulmaiselle rakennukselle. Palauttaa BufferGeometryn tai null.
function roofGeo(pts, h, color) {
  if (pts.length > 10) return null;
  const a = Math.abs(area(pts));
  if (a < 20 || a > 420 || h > 13) return null;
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
  const rh = Math.min(3.4, Math.max(1.1, Math.min(hu, hv) * 0.5));
  const P = (u, y, v) => [u * c - v * sn, y, -(u * sn + v * c)]; // (x, y, z = -n)
  const A = P(uc - hu, 0, vc + hv), B = P(uc + hu, 0, vc + hv), D = P(uc - hu, 0, vc - hv), E = P(uc + hu, 0, vc - hv);
  let R1, R2, tris;
  if (hu >= hv) {
    R1 = P(uc - hu, rh, vc); R2 = P(uc + hu, rh, vc);
    tris = [[A, B, R2], [A, R2, R1], [D, R2, E], [D, R1, R2], [A, D, R1], [B, E, R2]];
  } else {
    R1 = P(uc, rh, vc - hv); R2 = P(uc, rh, vc + hv);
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
    for (const q of [p1, p2, p3]) { pos.push(q[0], q[1] + h, q[2]); nor.push(nx, ny, nz); col.push(cc.r, cc.g, cc.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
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
  sea.position.y = -0.6;
  scene.add(sea);

  if (hasLand) {
    const land = fillMesh(data.land, '#8fb872', 0, 0);
    if (land) { land.receiveShadow = true; scene.add(land); }
    for (const r of data.land) {
      const shore = ribbonMesh([{ pts: [...r, r[0]], w: 2.8 }], '#e9f5f7', 0.065, 5);
      if (shore) scene.add(shore);
    }
  } else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), lam('#8fb872'));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
  }

  const parks = data.green.filter((g) => PARK_KINDS.has(g.kind));
  const groups = new Map();
  for (const g of data.green) {
    const color = KIND_COLOR[g.kind]; if (!color) continue;
    const layer = KIND_LAYER[g.kind] ?? 2;
    const key = color + '|' + layer;
    if (!groups.has(key)) groups.set(key, { color, layer, polys: [] });
    groups.get(key).polys.push(g.pts);
  }
  for (const { color, layer, polys } of groups.values()) {
    const m = fillMesh(polys, color, 0.01 + layer * 0.01, layer);
    if (m) { m.receiveShadow = true; scene.add(m); }
  }
  for (const [polys, color, y, layer] of [[data.wood, '#5f9a5a', 0.04, 3], [data.water, '#3f86b0', 0.06, 5]]) {
    const m = fillMesh(polys, color, y, layer);
    if (m) { m.receiveShadow = true; scene.add(m); }
  }

  // ---- Tiet ----
  const byKind = (k) => data.roads.filter((r) => r.kind === k);
  for (const [k, color, y, layer] of [
    ['minor', '#767a7e', 0.08, 6], ['road', '#5d6166', 0.09, 7], ['main', '#4a4e54', 0.1, 8], ['path', '#cdb88e', 0.12, 9],
  ]) {
    const m = ribbonMesh(byKind(k), color, y, layer);
    if (m) { m.receiveShadow = true; scene.add(m); }
  }

  // ---- Rakennukset ----
  const geos = [];
  for (const b of data.buildings) {
    try {
      const shape = new THREE.Shape(b.pts.map(([x, n]) => new THREE.Vector2(x, n)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.deleteAttribute('uv');
      const wall = new THREE.Color(WALLS[Math.abs(b.id) % WALLS.length]);
      const roof = new THREE.Color(ROOFS[Math.abs(b.id * 7) % ROOFS.length]);
      const col = new Float32Array(g.attributes.position.count * 3);
      for (const grp of g.groups) {
        const c = grp.materialIndex === 0 ? roof : wall;
        for (let i = grp.start; i < grp.start + grp.count; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geos.push(g);
      const rg = roofGeo(b.pts, b.h, ROOFS[Math.abs(b.id * 7) % ROOFS.length]);
      if (rg) geos.push(rg);
    } catch { /* ohitetaan */ }
  }
  if (geos.length) {
    const merged = mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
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
      p.set(x, 0.05, -n);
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
      sc.set(k, k * (0.85 + rnd() * 0.4), k); ps.set(x, 0.05, -n);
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
    lamps.forEach(([x, n], i) => { m4.makeTranslation(x, 0.05, -n); poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); });
    scene.add(poles, heads);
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

  return { walkable, findFree, onLand, mini: { canvas: mc, S: MINI_S } };
}
