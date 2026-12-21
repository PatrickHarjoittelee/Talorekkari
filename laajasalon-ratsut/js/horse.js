// Matalapolygoninen hevonen ja ratsastaja (oma malli, rakennettu laatikoista).
// Askellajit: kävely, ravi ja laukka, joilla on omat jalkojen vaiheet, keinunta ja ratsastajan asento.
import * as THREE from 'three';

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export const gaitOf = (speed) => {
  const sp = Math.abs(speed);
  return sp < 4.2 ? 'walk' : sp < 9.5 ? 'trot' : 'gallop';
};
export const GAIT_NAME = { walk: 'Kävely', trot: 'Ravi', gallop: 'Laukka' };

// Jalkojen vaihe-erot (kierrosta) järjestyksessä: etuvasen, etuoikea, takavasen, takaoikea.
const PHASES = {
  walk: [0.25, 0.75, 0.0, 0.5],      // sivuttaissarja: ei-ilmassa-oloa
  trot: [0, 0.5, 0.5, 0],            // vinopari
  gallop: [0.45, 0.55, 0.0, 0.1],    // kolmitahtinen/nelitahtinen laukka: takajalat ensin, sitten etujalat
};
const AMP = { walk: 0.42, trot: 0.72, gallop: 1.0 };

// ---------- Rodut ja merkit ----------
// Rotu, merkit ja harjan väri kulkevat verkossa yhtenä pienenä kokonaislukuna (look 0..4095).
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
export const MANE_NAMES = ['Tumma', 'Musta', 'Vaalea', 'Valkoinen', 'Punaruskea', 'Harmaa'];

export const encodeLook = (o) => (o.breed | (o.face << 3) | (o.socks << 5) | (o.body << 7) | (o.mane << 9));
export function decodeLook(n) {
  n = Number.isInteger(n) ? n : parseInt(n, 10);
  if (!Number.isInteger(n) || n < 0 || n > 4095) n = 0;
  const o = { breed: n & 7, face: (n >> 3) & 3, socks: (n >> 5) & 3, body: (n >> 7) & 3, mane: (n >> 9) & 7 };
  if (o.breed >= BREEDS.length) o.breed = 0;
  if (o.socks > 2) o.socks = 0;
  if (o.mane >= MANES.length) o.mane = 0;
  return o;
}
export const DEFAULT_LOOK = encodeLook({ breed: 0, face: 2, socks: 1, body: 0, mane: 2 }); // suomenhevonen, raita, takasukat, vaalea harja
const ri = (n) => Math.floor(Math.random() * n);
export const randomLook = () => encodeLook({ breed: ri(BREEDS.length), face: ri(4), socks: ri(3), body: Math.random() < 0.25 ? 1 + ri(3) : 0, mane: ri(MANES.length) });

const WHITE = '#f4f1ea';

// Hevonen katsoo +z-suuntaan. Koko perusmalli on parametrien varassa (BREEDS).
export function createHorse({ coat = '#8b5a2b', look = DEFAULT_LOOK, mane, rider = '#3b6ea5', saddle = '#a0522d', withRider = true } = {}) {
  const L = decodeLook(look);
  const B = BREEDS[L.breed];
  const maneC = mane || MANES[L.mane];
  const dark = '#' + new THREE.Color(coat).multiplyScalar(0.45).getHexString();
  const muzzleC = '#' + new THREE.Color(coat).lerp(new THREE.Color('#d9cfc2'), 0.5).getHexString();
  const { bw, bh, bl, H, lw } = B;
  const bodyCY = H + bh * 0.41;
  const topY = bodyCY + bh / 2;

  const g = new THREE.Group();
  g.scale.setScalar(B.scale);
  const body = new THREE.Group();
  g.add(body);

  body.add(box(bw, bh, bl, coat, 0, bodyCY, 0));                              // vartalo
  body.add(box(bw * 0.64, bh * 0.65, 0.55, coat, 0, bodyCY + 0.08, bl * 0.42)); // rinta

  // Kaula
  const dir = new THREE.Vector3(0, Math.cos(B.nA), Math.sin(B.nA));
  const nb = new THREE.Vector3(0, bodyCY + bh * 0.265, bl * 0.415);
  const nc = nb.clone().addScaledVector(dir, B.nL / 2);
  const nt = nb.clone().addScaledVector(dir, B.nL);
  const neck = box(B.nw, B.nL, B.nw * 1.05, coat, nc.x, nc.y, nc.z);
  neck.rotation.x = B.nA;
  body.add(neck);

  // Pää (ryhmä: kaikki merkit ja korvat liikkuvat mukana)
  const k = B.hl / 0.78;
  const head = new THREE.Group();
  head.position.set(0, nt.y - 0.095 * k, nt.z + 0.19 * k);
  head.rotation.x = B.hA;
  head.add(box(B.hw, B.hh, B.hl, coat));
  head.add(box(B.hw * 0.68, B.hh * 0.5, 0.22, muzzleC, 0, -B.hh * 0.1, B.hl * 0.5)); // turpa
  for (const s of [-1, 1]) head.add(box(B.ear * 0.9, B.ear * 2.1, B.ear * 0.9, coat, s * B.hw * 0.4, B.hh / 2 + 0.06, -B.hl * 0.28)); // korvat
  head.add(box(0.07 + 0.06 * B.fore, 0.14 + 0.16 * B.fore, 0.09 + 0.05 * B.fore, maneC, 0, B.hh / 2 + 0.02, -B.hl * 0.2)); // otsatukka
  if (L.face === 1) head.add(box(B.hw * 0.5, 0.012, B.hw * 0.5, WHITE, 0, B.hh / 2 + 0.004, -B.hl * 0.1));
  if (L.face === 2) head.add(box(B.hw * 0.38, 0.012, B.hl * 0.72, WHITE, 0, B.hh / 2 + 0.004, B.hl * 0.05));
  if (L.face === 3) {
    head.add(box(B.hw * 0.72, 0.012, B.hl * 0.86, WHITE, 0, B.hh / 2 + 0.004, B.hl * 0.02));
    head.add(box(B.hw * 0.7, B.hh * 0.52, 0.225, WHITE, 0, -B.hh * 0.1, B.hl * 0.5));
  }
  body.add(head);

  // Harja ja häntä
  const mc = nc.clone().add(new THREE.Vector3(0, 0.1, -0.12));
  const maneM = box(B.mw, B.nL * B.ml, 0.16 + B.mw, maneC, 0, mc.y, mc.z);
  maneM.rotation.x = B.nA;
  body.add(maneM);
  const tail = box(B.tw, B.tl, 0.2 + B.tw * 0.3, maneC, 0, bodyCY + 0.15 * (bh / 0.85), -bl * 0.55);
  tail.rotation.x = B.tA;
  body.add(tail);

  // Satula
  body.add(box(bw + 0.04, 0.12, 0.7, saddle, 0, topY + 0.055, 0.05));
  body.add(box(bw + 0.02, bh * 0.58, 0.06, '#d8d2c4', 0, bodyCY + bh * 0.2, 0.05));

  // Kehon kuviot
  if (L.body === 1) { // laikut
    for (const s of [-1, 1]) {
      body.add(box(0.03, bh * 0.5, bl * 0.28, WHITE, s * bw / 2, bodyCY + s * 0.04, s * bl * 0.12 - 0.05));
      body.add(box(0.03, bh * 0.34, bl * 0.2, WHITE, s * bw / 2, bodyCY - s * bh * 0.1, -s * bl * 0.3 + 0.1));
    }
  } else if (L.body === 2) { // täpläpeitto
    body.add(box(bw + 0.014, bh * 0.52, bl * 0.34, '#efe9dc', 0, bodyCY + bh * 0.25, -bl * 0.3));
    const dots = [[-1, 0.12, -0.12], [1, 0.22, -0.32], [-1, 0.3, -0.28], [1, 0.05, -0.2], [-1, 0.4, -0.4], [1, 0.34, -0.1], [0, 0.5, -0.24], [0, 0.5, -0.38]];
    for (const [sx, dy, dz] of dots) {
      const top = sx === 0;
      body.add(box(top ? 0.12 : 0.03, top ? 0.012 : 0.1, 0.1, dark, sx * (bw / 2 + 0.008), top ? bodyCY + bh / 2 + 0.004 : bodyCY + bh * dy - 0.05, bl * dz * 1.0));
    }
  } else if (L.body === 3) { // selkäraita
    body.add(box(0.09, 0.012, bl * 0.98, dark, 0, topY + 0.004, 0));
    const ns = box(0.07, 0.012, B.nL * 0.4, dark, 0, nc.y + 0.02, nc.z - B.nL * 0.1);
    ns.rotation.x = B.nA;
    body.add(ns);
  }

  // Jalat: sukat tai karvatupsut alaosassa
  const legs = [];
  const legSpec = [[-bw * 0.33, bl * 0.38, true], [bw * 0.33, bl * 0.38, true], [-bw * 0.33, -bl * 0.38, false], [bw * 0.33, -bl * 0.38, false]];
  legSpec.forEach(([x, z, front]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, H, z);
    pivot.add(box(lw, H, lw, coat, 0, -H / 2, 0));
    const sock = L.socks === 2 || (L.socks === 1 && !front);
    const sh = H * (B.feather ? 0.34 : 0.3);
    if (sock || B.feather) {
      const wd = B.feather ? lw * 1.28 : lw + 0.02;
      pivot.add(box(wd, sh, wd + (B.feather ? 0.04 : 0), sock ? WHITE : maneC, 0, -(H - 0.07 - sh / 2), 0));
    }
    pivot.add(box(lw + 0.02, 0.12, lw + 0.04, '#2a2a2a', 0, -(H - 0.05), 0.01));
    g.add(pivot);
    legs.push({ pivot, front });
  });

  // Ratsastaja (pieni rotu = kevyempi ratsastaja)
  let riderG = null;
  if (withRider) {
    const rk = B.riderK / B.scale;
    const base = new THREE.Group();
    base.scale.setScalar(rk);
    base.position.set(0, topY + 0.055 - 1.78 * rk, 0);
    const r = new THREE.Group();
    r.add(box(0.46, 0.7, 0.3, rider, 0, 2.25, 0.02));          // vartalo
    const rh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lam('#f0c9a0'));
    rh.position.set(0, 2.85, 0.03);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam('#222831'));
    helmet.position.set(0, 2.88, 0.03);
    r.add(rh, helmet);
    for (const s of [-1, 1]) {
      const arm = box(0.12, 0.12, 0.6, rider, s * 0.28, 2.3, 0.4);
      arm.rotation.x = 0.4;
      r.add(box(0.18, 0.18, 0.55, '#e8e2d6', s * 0.34, 1.95, 0.2), box(0.16, 0.6, 0.16, '#3a2a20', s * 0.42, 1.65, 0.38), arm);
    }
    base.add(r);
    body.add(base);
    riderG = r;
  }

  let phase = 0;
  const w = { walk: 0, trot: 1, gallop: 0 };  // sulava siirtymä askellajien välillä
  return {
    group: g,
    body,
    breed: B.name,
    animate(speed, dt) {
      const sp = Math.abs(speed);
      const target = sp < 0.4 ? 'idle' : gaitOf(speed);
      for (const k of ['walk', 'trot', 'gallop']) w[k] += ((target === k ? 1 : 0) - w[k]) * Math.min(1, dt * 7);
      const idle = target === 'idle';
      const omega = idle ? 0 : clamp(5 + sp * 0.72, 5, 16);   // rad/s
      phase += dt * omega;

      const amp = idle ? 0 : AMP.walk * w.walk + AMP.trot * w.trot + AMP.gallop * w.gallop;
      legs.forEach((leg, i) => {
        const off = (PHASES.walk[i] * w.walk + PHASES.trot[i] * w.trot + PHASES.gallop[i] * w.gallop) * Math.PI * 2;
        // Laukassa etujalat ojentuvat eteen ja takajalat työntävät taakse
        const bias = (leg.front ? 0.28 : -0.18) * w.gallop;
        leg.pivot.rotation.x = Math.sin(phase + off) * amp + bias;
      });

      const gw = w.gallop, tw = w.trot;
      // Keinunta ja ilmassaolovaihe
      const bounce = idle ? 0 : 0.025 * w.walk * Math.abs(Math.sin(phase)) + 0.1 * tw * Math.abs(Math.sin(phase)) + 0.3 * gw * Math.max(0, Math.sin(phase + 1.1));
      body.position.y += (bounce - body.position.y) * Math.min(1, dt * 20);
      body.rotation.x = idle ? 0 : Math.sin(phase + 0.4) * (0.015 * w.walk + 0.035 * tw + 0.13 * gw);
      body.rotation.z = idle ? 0 : Math.sin(phase * 0.5) * 0.015 * w.walk;

      // Kaula, harja, häntä ja ratsastajan asento
      neck.rotation.x = B.nA + 0.3 * gw;
      head.rotation.x = B.hA + 0.28 * gw;
      maneM.rotation.x = B.nA + 0.35 * gw;
      tail.rotation.x = B.tA - 0.55 * gw - 0.1 * tw;
      if (riderG) {
        riderG.rotation.x = 0.28 * gw + 0.04 * tw;
        riderG.position.y = -0.05 * gw;
        riderG.position.z = 0.1 * gw;
      }
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
