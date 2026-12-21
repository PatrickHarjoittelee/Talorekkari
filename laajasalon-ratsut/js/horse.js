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

// Hevonen katsoo +z-suuntaan.
export function createHorse({ coat = '#8b5a2b', mane = '#2b1b10', rider = '#3b6ea5', saddle = '#a0522d', withRider = true } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  body.add(box(0.78, 0.85, 1.9, coat, 0, 1.3, 0));            // vartalo
  body.add(box(0.5, 0.55, 0.55, coat, 0, 1.38, 0.8));         // rinta
  const neck = box(0.36, 1.0, 0.4, coat, 0, 1.95, 1.05);
  neck.rotation.x = 0.55;
  body.add(neck);
  const head = box(0.3, 0.38, 0.78, coat, 0, 2.28, 1.5);
  head.rotation.x = 0.35;
  body.add(head);
  body.add(box(0.2, 0.2, 0.22, '#d9cfc2', 0, 2.1, 1.82));    // turpa
  body.add(box(0.1, 0.22, 0.1, coat, -0.12, 2.6, 1.28));      // korvat
  body.add(box(0.1, 0.22, 0.1, coat, 0.12, 2.6, 1.28));
  const maneM = box(0.1, 0.95, 0.2, mane, 0, 2.05, 0.93);
  maneM.rotation.x = 0.55;
  body.add(maneM);
  const tail = box(0.16, 0.9, 0.2, mane, 0, 1.45, -1.05);
  tail.rotation.x = -0.35;
  body.add(tail);
  body.add(box(0.82, 0.12, 0.7, saddle, 0, 1.78, 0.05));      // satula
  body.add(box(0.8, 0.5, 0.06, '#d8d2c4', 0, 1.58, 0.05));    // satulahuopa

  const legs = [];
  const legSpec = [[-0.26, 0.72, true], [0.26, 0.72, true], [-0.26, -0.72, false], [0.26, -0.72, false]];
  legSpec.forEach(([x, z, front]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.95, z);
    pivot.add(box(0.18, 0.95, 0.18, coat, 0, -0.47, 0), box(0.2, 0.12, 0.22, '#2a2a2a', 0, -0.94, 0.01));
    g.add(pivot);
    legs.push({ pivot, front });
  });

  let riderG = null;
  if (withRider) {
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
    body.add(r);
    riderG = r;
  }

  let phase = 0;
  const w = { walk: 0, trot: 1, gallop: 0 };  // sulava siirtymä askellajien välillä
  return {
    group: g,
    body,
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
      neck.rotation.x = 0.55 + 0.3 * gw;
      head.rotation.x = 0.35 + 0.28 * gw;
      maneM.rotation.x = 0.55 + 0.35 * gw;
      tail.rotation.x = -0.35 - 0.55 * gw - 0.1 * tw;
      if (riderG) {
        riderG.rotation.x = 0.28 * gw + 0.04 * tw;
        riderG.position.y = -0.05 * gw;
        riderG.position.z = 0.1 * gw;
      }
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
