// Pyöreä sarjakuvamainen hevonen ja ratsastaja (oma malli, rakennettu pehmeistä ellipsoideista ja kartioista).
// Askellajit: kävely, ravi ja laukka, joilla on omat jalkojen vaiheet, keinunta ja ratsastajan asento.
import * as THREE from 'three';

export const gaitOf = (speed) => {
  const sp = Math.abs(speed);
  return sp < 4.2 ? 'walk' : sp < 9.5 ? 'trot' : sp < 15 ? 'canter' : 'gallop';
};
export const GAIT_NAME = { walk: 'Kävely', trot: 'Ravi', canter: 'Laukka', gallop: 'Kiitolaukka' };

// Jalkojen vaihe-erot (kierrosta) järjestyksessä: etuvasen, etuoikea, takavasen, takaoikea.
const PHASES = {
  walk: [0.25, 0.75, 0.0, 0.5],      // sivuttaissarja: ei-ilmassa-oloa
  trot: [0, 0.5, 0.5, 0],            // vinopari
  canter: [0.33, 0.66, 0.0, 0.33],   // kolmitahtinen laukka: takajalka, diagonaalipari, johtava etujalka
  gallop: [0.45, 0.55, 0.0, 0.1],    // nelitahtinen kiitolaukka: takajalat ensin, sitten etujalat
};
const AMP = { walk: 0.42, trot: 0.72, canter: 0.86, gallop: 1.05 };
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- Rodut ja merkit ----------
// Rotu, merkit ja harjan väri kulkevat verkossa yhtenä pienenä kokonaislukuna (look 0..16383).
export const BREEDS = [
  { name: 'Suomenhevonen', info: 'Tanakka, sitkeä ja ystävällinen, Suomen oma hevonen',
    scale: 1.0, bw: 0.86, bh: 0.92, bl: 1.85, H: 0.86, lw: 0.21, nL: 0.85, nw: 0.46, nA: 0.62,
    hw: 0.33, hh: 0.4, hl: 0.72, hA: 0.38, mw: 0.15, ml: 0.95, tw: 0.22, tl: 0.85, tA: -0.35, feather: 1, fore: 1.0, ear: 0.11, riderK: 1 },
  { name: 'Shetlanninponi', info: 'Pieni ja pörröinen, valtava harja ja häntä',
    scale: 0.68, bw: 0.9, bh: 1.0, bl: 1.5, H: 0.6, lw: 0.24, nL: 0.62, nw: 0.5, nA: 0.65,
    hw: 0.38, hh: 0.44, hl: 0.66, hA: 0.4, mw: 0.22, ml: 1.0, tw: 0.3, tl: 1.0, tA: -0.2, feather: 1, fore: 1.5, ear: 0.1, riderK: 0.78 },
  { name: 'Islanninhevonen', info: 'Matala ja vahva, paksu harja ja otsatukka',
    scale: 0.85, bw: 0.84, bh: 0.9, bl: 1.7, H: 0.78, lw: 0.2, nL: 0.78, nw: 0.44, nA: 0.6,
    hw: 0.32, hh: 0.4, hl: 0.7, hA: 0.38, mw: 0.2, ml: 1.05, tw: 0.26, tl: 1.0, tA: -0.3, feather: 0, fore: 1.4, ear: 0.1, riderK: 0.95 },
  { name: 'Arabianhevonen', info: 'Siro, kaarevakaulainen ja ylväs',
    scale: 0.97, bw: 0.7, bh: 0.78, bl: 1.7, H: 1.02, lw: 0.15, nL: 1.0, nw: 0.3, nA: 0.36,
    hw: 0.25, hh: 0.34, hl: 0.6, hA: 0.62, mw: 0.09, ml: 1.0, tw: 0.14, tl: 1.0, tA: -0.85, feather: 0, fore: 0.5, ear: 0.09, riderK: 1 },
  { name: 'Täysiverinen', info: 'Pitkäjalkainen ja nopea juoksija',
    scale: 1.07, bw: 0.72, bh: 0.84, bl: 2.0, H: 1.1, lw: 0.15, nL: 1.05, nw: 0.3, nA: 0.5,
    hw: 0.26, hh: 0.36, hl: 0.8, hA: 0.38, mw: 0.08, ml: 1.0, tw: 0.15, tl: 1.0, tA: -0.45, feather: 0, fore: 0.4, ear: 0.1, riderK: 1 },
];
export const FACE_NAMES = ['Ei merkkiä', 'Tähti', 'Raita', 'Leveä raita'];
export const SOCK_NAMES = ['Ei sukkia', 'Takasukat', 'Neljä sukkaa'];
export const BODY_NAMES = ['Tasainen', 'Laikut', 'Täplät', 'Selkäraita'];
export const MANES = ['#2b1b10', '#141414', '#e6d9b0', '#f1efe9', '#7a4524', '#8a8680'];
export const PAT_NAMES = ['Ei', 'Kimo (vaaleat täplät)', 'Tummat jalat'];
export const MANE_NAMES = ['Tumma', 'Musta', 'Vaalea', 'Valkoinen', 'Punaruskea', 'Harmaa'];

export const encodeLook = (o) => (o.breed | (o.face << 3) | (o.socks << 5) | (o.body << 7) | (o.mane << 9) | ((o.pat || 0) << 12));
export function decodeLook(n) {
  n = Number.isInteger(n) ? n : parseInt(n, 10);
  if (!Number.isInteger(n) || n < 0 || n > 16383) n = 0;
  const o = { breed: n & 7, face: (n >> 3) & 3, socks: (n >> 5) & 3, body: (n >> 7) & 3, mane: (n >> 9) & 7, pat: (n >> 12) & 3 };
  if (o.breed >= BREEDS.length) o.breed = 0;
  if (o.socks > 2) o.socks = 0;
  if (o.mane >= MANES.length) o.mane = 0;
  if (o.pat >= PAT_NAMES.length) o.pat = 0;
  return o;
}
export const DEFAULT_LOOK = encodeLook({ breed: 0, face: 2, socks: 1, body: 0, mane: 2 }); // suomenhevonen, raita, takasukat, vaalea harja
const ri = (n) => Math.floor(Math.random() * n);
export const randomLook = () => encodeLook({ breed: ri(BREEDS.length), face: ri(4), socks: ri(3), body: Math.random() < 0.25 ? 1 + ri(3) : 0, mane: ri(MANES.length), pat: Math.random() < 0.25 ? 1 + ri(2) : 0 });

const WHITE = '#f4f1ea';

// ---------- Sulavat muodot: osat kerätään ja yhdistetään yhdeksi meshiksi per liikkuva ryhmä ----------
const matV = new THREE.MeshLambertMaterial({ vertexColors: true });
function parts() {
  const list = [];
  const add = (g, color, o = {}) => {
    const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3);
    const c = new THREE.Color(color), t = new THREE.Color();
    let y0 = Infinity, y1 = -Infinity;
    if (o.belly) for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    for (let i = 0; i < n; i++) {
      const k = o.belly ? 1.07 - 0.15 * ((pos.getY(i) - y0) / (y1 - y0 || 1)) : 1; // vatsa vaaleampi, selkä tummempi
      t.copy(c).multiplyScalar(k);
      col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    if (o.rz) g.rotateZ(o.rz);
    g.translate(o.x || 0, o.y || 0, o.z || 0);
    list.push(g);
  };
  return {
    E(rx, ry, rz, color, x = 0, y = 0, z = 0, o = {}) { const g = new THREE.SphereGeometry(1, 12, 9); g.scale(rx, ry, rz); add(g, color, { belly: true, ...o, x, y, z }); },
    S(r, color, x = 0, y = 0, z = 0) { const g = new THREE.SphereGeometry(r, 8, 6); add(g, color, { x, y, z }); },
    L(rt, rb, len, color, x = 0, y = 0, z = 0, o = {}) { const g = new THREE.CylinderGeometry(rt, rb, len, 8); g.translate(0, -len / 2, 0); add(g, color, { ...o, x, y, z }); },
    N(rt, rb, len, color, x = 0, y = 0, z = 0, o = {}) { const g = new THREE.CylinderGeometry(rt, rb, len, 9); g.translate(0, len / 2, 0); add(g, color, { ...o, x, y, z }); },
    K(r, h, color, x = 0, y = 0, z = 0, o = {}) { const g = new THREE.ConeGeometry(r, h, 5); g.translate(0, h / 2, 0); add(g, color, { ...o, x, y, z }); },
    X(w, h, d, color, x = 0, y = 0, z = 0, o = {}) { add(new THREE.BoxGeometry(w, h, d), color, { ...o, x, y, z }); },
    G(g, color, x = 0, y = 0, z = 0) { add(g, color, { x, y, z }); },
    mesh() { const m = new THREE.Mesh(mergeGeometries(list, false), matV); m.castShadow = true; list.forEach((g) => g.dispose()); return m; },
  };
}

// Hevonen katsoo +z-suuntaan. Koko perusmalli on parametrien varassa (BREEDS).
export function createHorse({ coat = '#8b5a2b', look = DEFAULT_LOOK, mane, rider = '#3b6ea5', saddle = '#a0522d', withRider = true } = {}) {
  const L = decodeLook(look);
  const B = BREEDS[L.breed];
  const maneC = mane || MANES[L.mane];
  const dark = '#' + new THREE.Color(coat).multiplyScalar(0.42).getHexString();
  const pale = '#' + new THREE.Color(coat).lerp(new THREE.Color('#ffffff'), 0.28).getHexString();
  const muzzleC = L.face === 3 ? WHITE : '#' + new THREE.Color(coat).lerp(new THREE.Color('#d9cfc2'), 0.22).getHexString();
  const { bw, bh, bl, H, lw } = B;
  const bodyCY = H + bh * 0.41;
  const rx = bw * 0.52, ry = bh * 0.56, rz = bl * 0.5;   // tynnyrin säteet
  const topY = bodyCY + ry;

  const g = new THREE.Group();
  g.scale.setScalar(B.scale);
  const body = new THREE.Group();
  g.add(body);

  // ---- Vartalo (yksi yhdistetty mesh) ----
  const P = parts();
  P.E(rx, ry, rz, coat, 0, bodyCY, 0);                                    // tynnyri
  P.E(rx * 0.95, ry * 1.04, bl * 0.3, coat, 0, bodyCY + 0.04, bl * 0.27); // rinta ja lavat
  P.E(rx * 1.02, ry * 0.98, bl * 0.3, coat, 0, bodyCY + 0.03, -bl * 0.27); // lapa ja takapuoli
  P.E(rx * 0.95, 0.07, 0.34, saddle, 0, topY + 0.02, 0.05, { belly: false });
  P.E(rx * 1.02, ry * 0.5, 0.3, '#d8d2c4', 0, bodyCY + ry * 0.45, 0.05, { belly: false });
  // Pinnan piste tynnyrillä: x puolelta s, korkeus dy, paikka z
  const bx = (s, dy, z) => s * rx * Math.sqrt(Math.max(0.06, 1 - (dy / ry) ** 2 - (z / (rz * 1.05)) ** 2));
  if (L.body === 1) { // laikut
    [[1, 0.05, 0.1, 0.25, 0.2], [-1, 0.1, -0.3, 0.2, 0.15], [1, -0.05, -0.35, 0.15, 0.12], [-1, -0.05, 0.3, 0.18, 0.14]].forEach(([s, dyk, zk, sh, sl]) => {
      const dy = dyk * bh, z = zk * bl;
      P.E(0.07, bh * sh, bl * sl, WHITE, bx(s, dy, z) - s * 0.04, bodyCY + dy, z, { belly: false });
    });
  } else if (L.body === 2) { // täpläpeitto
    P.E(rx * 1.03, ry * 0.8, bl * 0.2, '#efe9dc', 0, bodyCY + ry * 0.22, -bl * 0.3, { belly: false });
    for (let i = 0; i < 11; i++) {
      const s = i % 2 ? 1 : -1, dy = (((i * 37) % 17) / 17 - 0.15) * ry, z = -bl * (0.14 + 0.32 * (((i * 53) % 11) / 11));
      P.S(0.05, dark, bx(s, dy, z) * 1.0, bodyCY + dy + ry * 0.1, z);
    }
  } else if (L.body === 3) { // selkäraita
    P.E(0.045, 0.03, bl * 0.46, dark, 0, topY - 0.018, 0, { belly: false });
  }
  if (L.pat === 1) { // kimo: vaaleat täplät
    for (let i = 0; i < 18; i++) {
      const s = i % 2 ? 1 : -1, dy = (((i * 29) % 19) / 19 - 0.4) * ry * 1.3, z = bl * (((i * 47) % 23) / 23 - 0.5) * 0.9;
      P.S(0.075, pale, bx(s, dy, z) - s * 0.045, bodyCY + dy, z);
    }
  }
  body.add(P.mesh());

  // ---- Kaula (pivot: kaulan tyvi) ----
  const nb = new THREE.Vector3(0, bodyCY + bh * 0.265, bl * 0.4);
  const neckG = new THREE.Group();
  neckG.position.copy(nb);
  neckG.rotation.x = B.nA;
  const Nk = parts();
  Nk.N(B.nw * 0.4, B.nw * 0.66, B.nL, coat);
  Nk.E(B.nw * 0.62, B.nw * 0.66, B.nw * 0.66, coat, 0, 0.02, 0);
  // harja: tupsuja kaulan päällä
  const tufts = 6;
  for (let i = 0; i < tufts; i++) {
    const t = (i + 0.5) / tufts;
    Nk.E(B.mw * 0.55, (B.nL / tufts) * 0.8 * B.ml, 0.07 + B.mw * 0.55, maneC, 0, t * B.nL + 0.03, -(B.nw * (0.58 - 0.2 * t)), { belly: false, rx: 0.35 });
  }
  const neck = Nk.mesh();
  neckG.add(neck);
  body.add(neckG);

  // ---- Pää ----
  const k = B.hl / 0.78;
  const hOff = new THREE.Vector3(0, -0.095 * k, 0.19 * k).applyAxisAngle(new THREE.Vector3(1, 0, 0), -B.nA);
  const head = new THREE.Group();
  head.position.set(0, B.nL + hOff.y, hOff.z);
  head.rotation.x = B.hA - B.nA;
  const Hd = parts();
  const hw = B.hw, hh = B.hh, hl = B.hl;
  Hd.E(hw * 0.5, hh * 0.52, hl * 0.34, coat, 0, 0, -hl * 0.12);                         // kallo
  Hd.E(hw * 0.33, hh * 0.34, hl * 0.28, muzzleC, 0, -hh * 0.12, hl * 0.3, { belly: false }); // turpa
  Hd.E(hw * 0.5, hh * 0.4, hl * 0.18, coat, 0, -hh * 0.14, -hl * 0.06);                  // posket
  for (const s of [-1, 1]) {
    Hd.S(hw * 0.07 + 0.012, '#15110e', s * (hw * 0.47), hh * 0.1, -hl * 0.04);          // silmä
    Hd.S(0.022, '#1d1815', s * hw * 0.15, -hh * 0.1, hl * 0.58);                         // sieraimet
    Hd.K(B.ear * 0.5, B.ear * 2.4, coat, s * hw * 0.28, hh * 0.42, -hl * 0.28, { rz: -s * 0.12, rx: 0.1 });
  }
  Hd.E(0.05 + 0.03 * B.fore, 0.09 + 0.07 * B.fore, 0.05 + 0.02 * B.fore, maneC, 0, hh * 0.42, -hl * 0.2, { belly: false, rx: 0.6 }); // otsatukka
  const yTop = (z) => Math.max(hh * 0.52 * Math.sqrt(Math.max(0, 1 - ((z + hl * 0.12) / (hl * 0.34)) ** 2)), -hh * 0.12 + hh * 0.36 * Math.sqrt(Math.max(0, 1 - ((z - hl * 0.3) / (hl * 0.3)) ** 2)));
  const markAt = (z, w, len) => Hd.E(w, 0.03, len, WHITE, 0, yTop(z) - 0.005, z, { belly: false });
  if (L.face === 1) markAt(-hl * 0.1, hw * 0.2, hw * 0.2);
  if (L.face === 2) [-0.08, 0.05, 0.18, 0.3].forEach((z) => markAt(hl * z, hw * 0.15, hl * 0.1));
  if (L.face === 3) [-0.12, 0.0, 0.12, 0.24, 0.36, 0.46].forEach((z) => markAt(hl * z, hw * 0.28, hl * 0.12));
  head.add(Hd.mesh());
  neckG.add(head);

  // ---- Häntä (pivot: hännän tyvi) ----
  const tailG = new THREE.Group();
  tailG.position.set(0, bodyCY + 0.1 * (bh / 0.85), -bl * 0.52);
  const Tl = parts();
  Tl.E(B.tw * 0.5, B.tl * 0.52, B.tw * 0.45, maneC, 0, -B.tl * 0.46, -0.03, { belly: false });
  Tl.E(B.tw * 0.38, B.tl * 0.3, B.tw * 0.35, maneC, 0.04, -B.tl * 0.82, -0.05, { belly: false });
  tailG.add(Tl.mesh());
  body.add(tailG);
  const tailBase = 0.2 + (-0.35 - B.tA);

  // ---- Jalat: olkavarsi + polvi + sääri, sukat/tupsut/tummat jalat ----
  const legs = [];
  const U = H * 0.5, Lw = H - U - 0.14;
  const legSpec = [[-bw * 0.31, bl * 0.38, true], [bw * 0.31, bl * 0.38, true], [-bw * 0.31, -bl * 0.38, false], [bw * 0.31, -bl * 0.38, false]];
  legSpec.forEach(([x, z, front]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, H, z);
    const A = parts();
    A.L(lw * 0.7, lw * 0.46, U, coat);
    A.E(lw * (front ? 0.75 : 0.85), H * (front ? 0.17 : 0.22), lw * (front ? 0.8 : 0.9), coat, 0, -H * 0.07, front ? 0 : -0.02);
    A.S(lw * 0.42, L.pat === 2 ? dark : coat, 0, -U, 0);
    pivot.add(A.mesh());
    const knee = new THREE.Group();
    knee.position.set(0, -U, 0);
    const lower = L.pat === 2 ? dark : coat;
    const sock = L.socks === 2 || (L.socks === 1 && !front);
    const Q = parts();
    Q.L(lw * 0.36, lw * 0.27, Lw, lower);
    if (sock) Q.L(lw * 0.34, lw * 0.3, Lw * 0.55, WHITE, 0, -Lw * 0.45);
    Q.E(lw * 0.3, lw * 0.26, lw * 0.34, sock ? WHITE : lower, 0, -Lw, 0.01, { belly: false });
    if (B.feather) Q.E(lw * 0.46, 0.08, lw * 0.5, sock ? WHITE : maneC, 0, -Lw - 0.01, 0, { belly: false });
    const hg = new THREE.CylinderGeometry(lw * 0.36, lw * 0.43, 0.12, 8); hg.translate(0, -Lw - 0.09, 0.01);
    Q.G(hg, '#2a2a2a');
    knee.add(Q.mesh());
    pivot.add(knee);
    g.add(pivot);
    legs.push({ pivot, knee, front });
  });

  // ---- Ratsastaja (pieni rotu = kevyempi ratsastaja) ----
  let riderG = null;
  if (withRider) {
    const rk = B.riderK / B.scale;
    const base = new THREE.Group();
    base.scale.setScalar(rk);
    base.position.set(0, topY + 0.06 - 1.78 * rk, 0);
    const R = parts();
    const skin = '#f0c9a0', breech = '#d9d2c3', boot = '#3a2a20', nb = { belly: false };
    R.E(0.28, 0.21, 0.3, breech, 0, 1.98, -0.02, nb);                         // lantio
    R.E(0.27, 0.4, 0.2, rider, 0, 2.42, 0.03, { ...nb, rx: 0.08 });         // vartalo
    R.E(0.34, 0.14, 0.18, rider, 0, 2.7, 0.03, nb);                          // hartiat
    R.E(0.075, 0.1, 0.075, skin, 0, 2.82, 0.05, nb);                         // kaula
    R.E(0.2, 0.22, 0.2, skin, 0, 2.99, 0.06, nb);                            // pää
    R.G(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), '#2b3340', 0, 3.01, 0.05); // kypärä
    R.E(0.17, 0.035, 0.12, '#2b3340', 0, 2.99, 0.27, nb);                    // lippa
    R.E(0.07, 0.15, 0.07, '#7a5230', 0, 2.88, -0.2, { ...nb, rx: -0.45 });  // poninhäntä
    for (const k of [-1, 1]) {
      R.E(0.075, 0.2, 0.075, rider, k * 0.38, 2.5, 0.1, { ...nb, rx: -0.5 });    // olkavarsi
      R.E(0.065, 0.19, 0.065, rider, k * 0.36, 2.3, 0.3, { ...nb, rx: -1.15 });  // kyynärvarsi
      R.E(0.06, 0.06, 0.06, skin, k * 0.35, 2.24, 0.46, nb);                     // käsi
      R.E(0.14, 0.3, 0.14, breech, k * 0.3, 1.93, 0.2, { ...nb, rx: -1.15 });  // reisi
      R.E(0.1, 0.3, 0.1, boot, k * 0.4, 1.46, 0.3, { ...nb, rx: 0.12 });    // saapas
    }
    const r = new THREE.Group();
    r.add(R.mesh());
    base.add(r);
    body.add(base);
    riderG = r;
  }

  let phase = 0;
  const w = { walk: 0, trot: 1, canter: 0, gallop: 0 };
  let wa = 0;   // ilmassa-olon paino (hyppy)  // sulava siirtymä askellajien välillä
  return {
    group: g,
    body,
    breed: B.name,
    animate(speed, dt, air = 0, vy = 0) {
      const sp = Math.abs(speed);
      const target = sp < 0.4 ? 'idle' : gaitOf(speed);
      for (const k of ['walk', 'trot', 'canter', 'gallop']) w[k] += ((target === k ? 1 : 0) - w[k]) * Math.min(1, dt * 7);
      const idle = target === 'idle';
      wa += ((air ? 1 : 0) - wa) * Math.min(1, dt * 14);
      const omega = idle ? 0 : clamp(4.5 + sp * 0.6, 4.5, 18);   // rad/s
      phase += dt * omega;

      const amp = idle ? 0 : AMP.walk * w.walk + AMP.trot * w.trot + AMP.canter * w.canter + AMP.gallop * w.gallop;
      legs.forEach((leg, i) => {
        const off = (PHASES.walk[i] * w.walk + PHASES.trot[i] * w.trot + PHASES.canter[i] * w.canter + PHASES.gallop[i] * w.gallop) * Math.PI * 2;
        // Laukassa etujalat ojentuvat eteen ja takajalat työntävät taakse
        const bias = (leg.front ? 0.28 : -0.18) * (w.gallop + 0.55 * w.canter);
        const jumpRot = leg.front ? -0.95 : 0.55;
        leg.pivot.rotation.x = (Math.sin(phase + off) * amp + bias) * (1 - wa) + jumpRot * wa;
        // Polvi taittuu, kun jalka nousee eteenpäin
        const kn = idle ? 0 : Math.max(0, -Math.cos(phase + off)) * (0.35 * w.walk + 0.8 * w.trot + 0.95 * w.canter + 1.05 * w.gallop) * (leg.front ? 1 : 0.8);
        leg.knee.rotation.x = kn * (1 - wa) + (leg.front ? 1.5 : 0.7) * wa;
      });

      const cw = w.canter, tw = w.trot, gw = w.gallop + 0.55 * cw; // gw = yleinen laukan 'venytys' (kaula, häntä, ratsastaja)
      // Keinunta ja ilmassaolovaihe
      const bounce = idle ? 0 : 0.025 * w.walk * Math.abs(Math.sin(phase)) + 0.1 * tw * Math.abs(Math.sin(phase)) + (0.3 * w.gallop + 0.2 * cw) * Math.max(0, Math.sin(phase + 1.1));
      body.position.y += (bounce - body.position.y) * Math.min(1, dt * 20);
      body.rotation.x = idle ? 0 : Math.sin(phase + 0.4) * (0.015 * w.walk + 0.035 * tw + 0.1 * cw + 0.13 * w.gallop);
      body.rotation.z = idle ? 0 : Math.sin(phase * 0.5) * 0.015 * w.walk;
      body.rotation.x = body.rotation.x * (1 - wa) - clamp(vy * 0.04, -0.35, 0.35) * wa;

      // Kaula, harja, häntä ja ratsastajan asento
      neckG.rotation.x = B.nA + 0.3 * gw;
      head.rotation.x = B.hA - B.nA - 0.02 * gw;
      tailG.rotation.x = tailBase + 0.55 * gw + 0.1 * tw + (idle ? 0 : Math.sin(phase * 0.5) * 0.05);
      if (riderG) {
        riderG.rotation.x = 0.28 * gw + 0.04 * tw;
        riderG.position.y = -0.05 * gw;
        riderG.position.z = 0.1 * gw;
      }
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
