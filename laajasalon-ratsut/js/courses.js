// Esterata- ja maastorata-logiikka: paikat haetaan OSM-nimistä, esteet rakennetaan, ylitys/kaato tarkistetaan, ajanotto.
// Radat: kaksi esterataa (Poikkilaakso, urheilupuisto) ja kaksi maastorataa (Tullisaari, Jollaksen kartanonpuisto).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { project } from './geo.js';

// re = nimi OSM:ssä. fb = arvioitu paikka (lat, lon), jos nimeä ei löydy. demoFb = paikka demoalueella (x, n metreinä).
export const COURSE_DEFS = [
  { id: 'poikkilaakso', kind: 'show', name: 'Poikkilaakson esterata', emoji: '🏇', color: '#e8504a', re: /poikkilaakso/i, prefer: ['pitch', 'sports_centre', 'stadium', 'park'], fb: [60.1700, 25.0420], demoFb: [160, 110] },
  { id: 'urheilupuisto', kind: 'show', name: 'Urheilupuiston esterata', emoji: '🏇', color: '#4a8de8', re: /urheilupuisto/i, prefer: ['sports_centre', 'park', 'pitch', 'stadium'], fb: [60.1665, 25.0480], demoFb: [-170, 130] },
  { id: 'tullisaari', kind: 'xc', name: 'Tullisaaren maastorata', emoji: '🌲', color: '#3f9d5a', re: /tullisaar/i, prefer: ['park', 'nature_reserve', 'garden', 'wood'], fb: [60.1790, 25.0480], demoFb: [120, -260] },
  { id: 'jollas', kind: 'xc', name: 'Jollaksen kartanonpuiston maastorata', emoji: '🌲', color: '#b8893a', re: /jollas|jollaksen/i, prefer: ['park', 'garden', 'nature_reserve', 'wood'], fb: [60.1560, 25.0850], demoFb: [-200, -240] },
];

const PENALTY = 4; // sekuntia per virhe
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const fmtTime = fmt;

function resolvePlace(def, data) {
  const cand = (data.places || []).filter((p) => def.re.test(p.name));
  if (cand.length) {
    const rank = (p) => { const i = def.prefer.indexOf(p.kind); return i < 0 ? 99 : i; };
    cand.sort((a, b) => rank(a) - rank(b) || b.w * b.h - a.w * a.h);
    const p = cand[0];
    return { cx: p.cx, cn: p.cn, w: p.w, h: p.h, found: true };
  }
  const c = data.demo ? { x: def.demoFb[0], n: def.demoFb[1] } : project(def.fb[0], def.fb[1]);
  return { cx: c.x, cn: c.n, w: def.kind === 'show' ? 90 : 200, h: def.kind === 'show' ? 60 : 160, found: false };
}

// ---- Staattisten osien kerääjä (yksi yhdistetty mesh per rata) ----
function collector() {
  const list = [];
  return {
    put(geom, color, x, y, n, rotY = 0) {
      geom.deleteAttribute('uv');
      const c = new THREE.Color(color), cnt = geom.attributes.position.count, col = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geom.rotateY(rotY); geom.translate(x, y, -n);
      list.push(geom.index ? geom.toNonIndexed() : geom);
    },
    mesh() {
      if (!list.length) return null;
      const m = new THREE.Mesh(mergeGeometries(list, false), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.castShadow = true; m.receiveShadow = true;
      return m;
    },
  };
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r, len) => { const g = new THREE.CylinderGeometry(r, r, len, 8); g.rotateZ(Math.PI / 2); return g; }; // akseli x-suuntaan

function fenceTemplate(kind) { // [korkeus, leveys]
  return kind === 'show' ? null : { log: [0.85, 3.6], wall: [0.95, 3.6], hedge: [1.0, 3.8] }[kind];
}

export function createCourses(scene, world, data, { makeLabel, makeFlag, toast, onFinish }) {
  const list = [];
  let active = null;

  const free = (x, n, r, clear) => (world.walkable(x, n, clear) ? { x, n } : world.findFree(x, n, r, clear));

  function newCourse(def, place) {
    return { ...def, place, found: place.found, items: [], center: { x: place.cx, n: place.cn }, start: { x: 0, n: 0, h: 0 }, gate: new THREE.Group(), group: new THREE.Group(), state: { t: 0, faults: 0, next: 0 } };
  }

  function addFence(c, col, x, n, ang, kind, h, w, idx) {
    const g = world.heightAt ? world.heightAt(x, n) : 0;
    const put = (geom, color, px, py, pn, r) => col.put(geom, color, px, py + g, pn, r);
    const ax = Math.cos(ang), an = Math.sin(ang);          // esteen akselin suunta (x, n)
    const ob = { type: 'fence', x, n, ang, kind, h, w, A: [x - ax * w / 2, n - an * w / 2], B: [x + ax * w / 2, n + an * w / 2], down: false, rails: [], idx, g };
    const rot = ang; // rotateY(rot) vie x-akselin suuntaan (cos, -sin) = (ax, -an) 3D:ssä => z = -n
    if (kind === 'show') {
      for (const s of [-1, 1]) put(box(0.14, h + 0.35, 0.14), '#f4f4f4', x + ax * s * (w / 2), (h + 0.35) / 2, n + an * s * (w / 2), rot);
      for (const [hh, color] of [[h * 0.52, c.color], [h, '#f4f4f4']]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w - 0.1, 8), new THREE.MeshLambertMaterial({ color }));
        rail.rotation.z = Math.PI / 2; rail.rotation.order = 'YXZ';
        const holder = new THREE.Group();
        holder.add(rail); holder.position.set(x, hh + g, -n); holder.rotation.y = rot;
        holder.userData.y = hh + g;
        rail.castShadow = true;
        c.group.add(holder);
        ob.rails.push(holder);
      }
      put(box(w - 0.3, 0.3, 0.06), c.color, x, 0.18, n, rot);   // alapelle
      const lab = makeLabel('#' + (idx + 1)); lab.scale.set(2.8, 0.72, 1); lab.position.set(x, h + 1.3 + g, -n); c.group.add(lab);
    } else if (kind === 'log') {
      put(cyl(0.42, w), '#6b4a2d', x, 0.42, n, rot);
      put(cyl(0.34, w - 0.6), '#7a5535', x, 0.95 - 0.1, n, rot);
      for (const s of [-1, 1]) put(box(0.16, 0.9, 0.16), '#4c331d', x + ax * s * (w / 2 + 0.1), 0.45, n + an * s * (w / 2 + 0.1), rot);
    } else if (kind === 'wall') {
      put(box(w, 0.9, 0.55), '#8d8a83', x, 0.45, n, rot);
      put(box(w + 0.1, 0.1, 0.7), '#a29e95', x, 0.95, n, rot);
    } else { // hedge
      put(box(w, 1.0, 1.0), '#3e7a3a', x, 0.5, n, rot);
      put(box(w * 0.96, 0.14, 0.9), '#55964a', x, 1.05, n, rot);
    }
    c.items.push(ob);
    return ob;
  }

  function addFlag(c, x, n, idx, color) {
    const f = makeFlag(color || c.color);
    f.position.set(x, 0.05 + (world.heightAt ? world.heightAt(x, n) : 0), -n);
    f.scale.setScalar(1.3);
    c.group.add(f);
    c.items.push({ type: 'flag', x, n, idx, group: f });
  }

  function gate(c, color) {
    const g = c.gate;
    const m = new THREE.MeshLambertMaterial({ color: '#f4f4f4' });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(box(0.22, 3.2, 0.22), m); p.position.set(s * 2.4, 1.6, 0); p.castShadow = true; g.add(p); }
    const b = new THREE.Mesh(box(5.0, 0.7, 0.1), new THREE.MeshLambertMaterial({ color }));
    b.position.set(0, 2.9, 0); b.castShadow = true; g.add(b);
  }

  function buildShow(def, place) {
    const c = newCourse(def, place);
    const ctr = free(place.cx, place.cn, 80, 2.5);
    if (!ctr) return null;
    const a = clamp(place.w * 0.36, 12, 38), b = clamp(place.h * 0.36, 9, 26);
    const col = collector();
    const t0 = -Math.PI / 2;
    const N = 7;
    const P = (t, k = 1) => ({ x: ctr.x + Math.cos(t) * a * k, n: ctr.n + Math.sin(t) * b * k });
    const tang = (t) => Math.atan2(b * Math.cos(t), -a * Math.sin(t));      // kulkusuunta (CCW)
    let idx = 0;
    for (let k = 0; k < N; k++) {
      const t = t0 + (k + 0.6) * (Math.PI * 2 * 0.88 / N);
      const p = P(t); const q = free(p.x, p.n, 6, 1.5);
      if (!q) continue;
      addFence(c, col, q.x, q.n, tang(t) + Math.PI / 2, 'show', 0.8 + 0.07 * k, 4.0, idx++);
    }
    if (c.items.length < 3) return null;
    const sp = P(t0 - 0.3, 0.8), sq = free(sp.x, sp.n, 8, 2) || { x: ctr.x, n: ctr.n };
    const first = c.items[0];
    c.start = { x: sq.x, n: sq.n, h: Math.atan2(first.x - sq.x, -(first.n - sq.n)) };
    gate(c, c.color);
    const m = col.mesh(); if (m) c.group.add(m);
    return c;
  }

  function buildXc(def, place) {
    const c = newCourse(def, place);
    const ctr = free(place.cx, place.cn, 80, 3);
    if (!ctr) return null;
    const a = clamp(place.w * 0.34, 38, 110), b = clamp(place.h * 0.34, 30, 85);
    const pts = [];
    const N = 16;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2 - Math.PI / 2, k = 0.88 + 0.22 * Math.sin(3 * t + 1);
      const q = free(ctr.x + Math.cos(t) * a * k, ctr.n + Math.sin(t) * b * k, 24, 3);
      if (q && (!pts.length || Math.hypot(q.x - pts[pts.length - 1].x, q.n - pts[pts.length - 1].n) > 12)) pts.push(q);
    }
    if (pts.length < 8) return null;
    const col = collector();
    const kinds = ['log', 'wall', 'hedge', 'log'];
    let idx = 0, fi = 0;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i], pr = pts[i - 1], nx = pts[(i + 1) % pts.length];
      if (i % 2 === 1) {
        const ang = Math.atan2(nx.n - pr.n, nx.x - pr.x) + Math.PI / 2;
        const tpl = fenceTemplate(kinds[(i >> 1) % kinds.length]);
        addFence(c, col, p.x, p.n, ang, kinds[(i >> 1) % kinds.length], tpl[0], tpl[1], idx++);
      } else addFlag(c, p.x, p.n, fi++);
    }
    addFlag(c, pts[0].x, pts[0].n, fi++, '#ffffff');          // maali = lähtö
    c.start = { x: pts[0].x, n: pts[0].n, h: Math.atan2(pts[1].x - pts[0].x, -(pts[1].n - pts[0].n)) };
    gate(c, c.color);
    // polku
    const ring0 = [pts[0], ...pts.slice(1), pts[0]], ring = [ring0[0]];
    for (let i = 1; i < ring0.length; i++) {
      const p = ring0[i - 1], q = ring0[i], k = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.n - p.n) / 7));
      for (let j = 1; j <= k; j++) ring.push({ x: p.x + ((q.x - p.x) * j) / k, n: p.n + ((q.n - p.n) * j) / k });
    }
    const pos = [], idxs = [];
    ring.forEach((p, i) => {
      const q = ring[Math.min(i + 1, ring.length - 1)], r = ring[Math.max(i - 1, 0)];
      const dx = q.x - r.x, dn = q.n - r.n, l = Math.hypot(dx, dn) || 1, ox = -dn / l * 1.3, on = dx / l * 1.3;
      const gy = (world.heightAt ? world.heightAt(p.x, p.n) : 0) + 0.14;
      pos.push(p.x + ox, gy, -(p.n + on), p.x - ox, gy, -(p.n - on));
      if (i > 0) { const k = (i - 1) * 2; idxs.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setIndex(idxs); pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ color: '#b99a66', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }));
    pm.receiveShadow = true; c.group.add(pm);
    const m = col.mesh(); if (m) c.group.add(m);
    return c;
  }

  for (const def of COURSE_DEFS) {
    try {
      const place = resolvePlace(def, data);
      const c = def.kind === 'show' ? buildShow(def, place) : buildXc(def, place);
      if (c) {
        scene.add(c.group);
        c.fences = c.items.filter((o) => o.type === 'fence');
        list.push(c);
        if (!place.found) console.warn(`[rata] ${def.name}: paikkaa ei löytynyt OSM-nimillä, käytetään arviota`);
      }
    } catch (e) { console.warn('Rata ei rakentunut', def.id, e); }
  }

  const reset = (c) => {
    c.state = { t: 0, faults: 0, next: 0 };
    for (const o of c.fences) { o.down = false; o.lastFault = -1e9; o.rails.forEach((h) => { h.position.y = h.userData.y; h.rotation.x = 0; h.position.x = o.x; h.position.z = -o.n; }); }
  };
  const knock = (o) => {
    o.down = true;
    const top = o.rails[o.rails.length - 1];
    if (top) { top.position.y = 0.09 + (o.g || 0); top.rotation.x = 0.12; }
  };
  const inter = (p, q, a, b) => {
    const d1x = q[0] - p[0], d1y = q[1] - p[1], d2x = b[0] - a[0], d2y = b[1] - a[1];
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9) return false;
    const t = ((a[0] - p[0]) * d2y - (a[1] - p[1]) * d2x) / den;
    const u = ((a[0] - p[0]) * d1y - (a[1] - p[1]) * d1x) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  };

  return {
    list,
    get active() { return active; },
    start(c) { reset(c); active = c; toast(`${c.emoji} ${c.name}: matkaan! Hyppää esteet järjestyksessä.`); },
    cancel(msg) { if (active && msg) toast(msg); active = null; },
    // Palauttaa null (ei estettä) tai { hit: boolean, ob }
    collide(px, pn, qx, qn, y) {
      for (const c of list) {
        if (Math.hypot(c.center.x - px, c.center.n - pn) > 400) continue;
        for (const o of c.fences) {
          if (!inter([px, pn], [qx, qn], o.A, o.B)) continue;
          const effH = o.down && o.kind === 'show' ? 0.25 : o.h;
          if (y > effH + 0.08) {
            if (active === c && c.items[c.state.next] === o) c.state.next++;
            return { hit: false, ob: o, c };
          }
          if (o.kind === 'show' && !o.down) knock(o);
          const now = performance.now();
          if (active === c && now - (o.lastFault || -1e9) > 1800) { o.lastFault = now; c.state.faults++; toast(`Virhe! +${PENALTY} s`); }
          return { hit: true, ob: o, c };
        }
      }
      return null;
    },
    update(dt, player) {
      if (!active) return;
      const c = active, s = c.state;
      s.t += dt;
      const it = c.items[s.next];
      if (it && it.type === 'flag' && Math.hypot(it.x - player.x, it.n - player.n) < 7) s.next++;
      if (s.next >= c.items.length) {
        const total = s.t + s.faults * PENALTY;
        active = null;
        onFinish({ c, time: s.t, faults: s.faults, total });
      } else if (Math.hypot(c.center.x - player.x, c.center.n - player.n) > 320 || s.t > 900) {
        this.cancel('Rata keskeytyi');
      }
    },
    hud(player) {
      if (!active) return '';
      const c = active, s = c.state, it = c.items[s.next];
      const d = it ? Math.round(Math.hypot(it.x - player.x, it.n - player.n)) : 0;
      const what = c.kind === 'show' ? 'Este' : 'Piste';
      return `${c.emoji} ${what} ${Math.min(s.next + 1, c.items.length)}/${c.items.length} · ${fmt(s.t + s.faults * PENALTY)} · ✖${s.faults} · ${d} m`;
    },
    PENALTY,
  };
}
