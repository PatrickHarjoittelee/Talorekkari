// Pelin rakennukset: talli, kioski, koti sekä tekstikyltit. Kaikki omia, yksinkertaisia malleja.
import * as THREE from 'three';

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
  m.position.set(x, y, z);
  return m;
}
// Kolmioprisma harjakattoa varten; harja kulkee z-akselin suuntaan.
function gable(width, length, height, color, y) {
  const R = width / Math.sqrt(3);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, length, 3), lam(color));
  m.rotation.x = -Math.PI / 2;
  m.scale.z = height / (1.5 * R);
  m.position.y = y + (R / 2) * (height / (1.5 * R));
  return m;
}

export function makeLabel(text, { bg = 'rgba(18,28,38,0.82)', fg = '#ffffff', accent = '#f2b84b' } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 112;
  const x = c.getContext('2d');
  x.font = '600 46px system-ui, sans-serif';
  const w = Math.min(500, x.measureText(text).width + 56);
  const left = (512 - w) / 2;
  x.fillStyle = bg;
  x.beginPath(); x.roundRect(left, 12, w, 78, 22); x.fill();
  x.fillStyle = accent;
  x.fillRect(left + 14, 62, w - 28, 4);
  x.fillStyle = fg;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 256, 40, 460);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(14, 3.06, 1);
  s.renderOrder = 10;
  return s;
}

export function makeStable({ wall = '#9c3b2e', roof = '#2f3a44' } = {}) {
  const g = new THREE.Group();
  g.add(box(6.4, 3.2, 10, wall, 0, 1.6, 0));
  g.add(gable(7.4, 10.6, 2.4, roof, 3.2));
  g.add(box(2.2, 2.4, 0.15, '#2a1f1a', 0, 1.2, 5.05));       // ovi
  g.add(box(0.15, 1.1, 2.3, '#e9e1d0', -3.22, 1.9, -1.5));    // ikkunat
  g.add(box(0.15, 1.1, 2.3, '#e9e1d0', 3.22, 1.9, -1.5));
  // Aitaus
  const post = '#7a5a3a';
  for (let i = -3; i <= 3; i++) {
    g.add(box(0.2, 1.4, 0.2, post, 6 + 0.01, 0.7, i * 2.2));
    g.add(box(0.2, 1.4, 0.2, post, 13, 0.7, i * 2.2));
  }
  for (const y of [0.6, 1.1]) {
    g.add(box(7, 0.1, 0.1, post, 9.5, y, -6.6));
    g.add(box(7, 0.1, 0.1, post, 9.5, y, 6.6));
    g.add(box(0.1, 0.1, 13.2, post, 6, y, 0));
    g.add(box(0.1, 0.1, 13.2, post, 13, y, 0));
  }
  const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.1, 14), lam('#d9b84a'));
  hay.rotation.z = Math.PI / 2;
  hay.position.set(4.2, 0.8, 6.5);
  g.add(hay);
  const trough = box(0.8, 0.5, 2.4, '#4a6b7c', 3.7, 0.4, 2.5);
  g.add(trough);
  return g;
}

export function makeKiosk(color = '#f2c14e') {
  const g = new THREE.Group();
  g.add(box(3.4, 2.4, 2.6, color, 0, 1.2, 0));
  g.add(box(3.8, 0.2, 3.0, '#355c7d', 0, 2.5, 0));
  const aw = box(4.0, 0.12, 1.7, '#d64550', 0, 2.1, 2.0);
  aw.rotation.x = 0.28;
  g.add(aw);
  const aw2 = box(0.5, 0.13, 1.72, '#f6f1e6', -1.2, 2.11, 2.0);
  aw2.rotation.x = 0.28;
  g.add(aw2);
  const aw3 = box(0.5, 0.13, 1.72, '#f6f1e6', 0.0, 2.11, 2.0);
  aw3.rotation.x = 0.28;
  g.add(aw3);
  const aw4 = box(0.5, 0.13, 1.72, '#f6f1e6', 1.2, 2.11, 2.0);
  aw4.rotation.x = 0.28;
  g.add(aw4);
  g.add(box(2.6, 0.9, 0.12, '#1d2b36', 0, 1.35, 1.32));      // luukku
  g.add(box(2.8, 0.1, 0.8, '#d8d2c4', 0, 0.95, 1.7));        // tiski
  // Pöytä ja penkit ulkona
  g.add(box(1.6, 0.1, 1.6, '#e9e1d0', 4.5, 0.8, 1.5));
  g.add(box(0.15, 0.8, 0.15, '#555', 4.5, 0.4, 1.5));
  g.add(box(1.6, 0.1, 0.5, '#7a5a3a', 4.5, 0.45, 0.3));
  g.add(box(1.6, 0.1, 0.5, '#7a5a3a', 4.5, 0.45, 2.7));
  return g;
}

export function makeHome() {
  const g = new THREE.Group();
  g.add(box(7, 3.6, 6, '#f1ece0', 0, 1.8, 0));
  const roof = gable(8.2, 7.4, 2.6, '#7a2e2e', 3.6);
  roof.rotation.z = Math.PI / 2 * 0;
  g.add(roof);
  g.add(box(1.2, 2.2, 0.15, '#3b6ea5', 0, 1.1, 3.05));
  g.add(box(1.4, 1.1, 0.15, '#9ccbe6', -2.2, 1.9, 3.05));
  g.add(box(1.4, 1.1, 0.15, '#9ccbe6', 2.2, 1.9, 3.05));
  g.add(box(0.7, 1.6, 0.7, '#8b5a4a', 2, 5.1, -1.2));
  // lippu-/viirinsalko
  g.add(box(0.12, 9, 0.12, '#cfd6dc', -5, 4.5, 3));
  g.add(box(2.2, 1.3, 0.05, '#f6c445', -3.9, 8.3, 3));
  return g;
}

export function makeFlag(color = '#f6c445') {
  const g = new THREE.Group();
  g.add(box(0.1, 3, 0.1, '#cfd6dc', 0, 1.5, 0));
  g.add(box(1.4, 0.8, 0.05, color, 0.7, 2.6, 0));
  return g;
}

export function makeHorseshoe() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 8, 20, Math.PI * 1.6), new THREE.MeshLambertMaterial({ color: '#f2c14e', emissive: '#6b4a00' }));
  m.rotation.z = Math.PI / 2 + Math.PI * 0.2;
  const g = new THREE.Group();
  m.position.y = 1.4;
  g.add(m);
  return g;
}

// Kaukaa näkyvä majakka maamerkin kohdalla
export function makeBeacon(color = '#f2b84b') {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 26, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }));
  beam.position.y = 13;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.5 }));
  gem.position.y = 27.5;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.25, 6, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.4;
  g.add(beam, gem, ring);
  g.userData.gem = gem;
  return g;
}
