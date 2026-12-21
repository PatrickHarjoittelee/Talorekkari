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
    if (land) scene.add(land);
  } else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), lam('#8fb872'));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
  }

  const parks = data.green.filter((g) => ['park', 'garden', 'common', 'village_green', 'recreation_ground', 'nature_reserve', 'grass', 'meadow'].includes(g.kind));
  const beaches = data.green.filter((g) => g.kind === 'beach');
  const pitches = data.green.filter((g) => ['pitch', 'playground'].includes(g.kind));
  const graves = data.green.filter((g) => g.kind === 'cemetery');
  for (const [polys, color, y, layer] of [
    [parks.map((g) => g.pts), '#9fcb80', 0.02, 1],
    [graves.map((g) => g.pts), '#8ab07c', 0.02, 1],
    [data.wood, '#5f9a5a', 0.03, 2],
    [beaches.map((g) => g.pts), '#ead9a0', 0.035, 2],
    [pitches.map((g) => g.pts), '#c7b777', 0.04, 3],
    [data.water, '#3f86b0', 0.05, 4],
  ]) {
    const m = fillMesh(polys, color, y, layer);
    if (m) scene.add(m);
  }

  // ---- Tiet ----
  const byKind = (k) => data.roads.filter((r) => r.kind === k);
  for (const [k, color, y, layer] of [
    ['minor', '#767a7e', 0.08, 5], ['road', '#5d6166', 0.09, 6], ['main', '#4a4e54', 0.1, 7], ['path', '#cdb88e', 0.12, 8],
  ]) {
    const m = ribbonMesh(byKind(k), color, y, layer);
    if (m) scene.add(m);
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
    } catch { /* ohitetaan */ }
  }
  if (geos.length) {
    const merged = mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.position.y = 0.05;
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
    scene.add(trunks, crowns);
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
  parks.forEach((g) => poly(g.pts, '#a9d38a'));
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
