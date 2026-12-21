// Matalapolygoninen hevonen ja ratsastaja (oma malli, rakennettu laatikoista).
import * as THREE from 'three';

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
  m.position.set(x, y, z);
  return m;
}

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
  const legSpec = [[-0.26, 0.72, 0], [0.26, 0.72, Math.PI], [-0.26, -0.72, Math.PI], [0.26, -0.72, 0]];
  for (const [x, z, off] of legSpec) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.95, z);
    const leg = box(0.18, 0.95, 0.18, coat, 0, -0.47, 0);
    const hoof = box(0.2, 0.12, 0.22, '#2a2a2a', 0, -0.94, 0.01);
    pivot.add(leg, hoof);
    g.add(pivot);
    legs.push({ pivot, off });
  }

  if (withRider) {
    const r = new THREE.Group();
    r.add(box(0.46, 0.7, 0.3, rider, 0, 2.25, 0.02));          // vartalo
    const rh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lam('#f0c9a0'));
    rh.position.set(0, 2.85, 0.03);
    r.add(rh);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam('#222831'));
    helmet.position.set(0, 2.88, 0.03);
    r.add(helmet);
    for (const s of [-1, 1]) {
      const thigh = box(0.18, 0.18, 0.55, '#e8e2d6', s * 0.34, 1.95, 0.2);
      const shin = box(0.16, 0.6, 0.16, '#3a2a20', s * 0.42, 1.65, 0.38);
      r.add(thigh, shin);
      const arm = box(0.12, 0.12, 0.6, rider, s * 0.28, 2.3, 0.4);
      arm.rotation.x = 0.4;
      r.add(arm);
    }
    body.add(r);
  }

  let phase = 0;
  return {
    group: g,
    body,
    animate(speed, dt) {
      const sp = Math.abs(speed);
      phase += dt * (2 + sp * 0.9);
      const amp = Math.min(0.85, sp / 11);
      for (const { pivot, off } of legs) pivot.rotation.x = Math.sin(phase + off) * amp;
      body.position.y = Math.abs(Math.sin(phase * (sp > 9 ? 1 : 2))) * Math.min(0.14, sp * 0.012);
      body.rotation.x = Math.sin(phase * 1) * Math.min(0.05, sp * 0.004);
    },
  };
}
