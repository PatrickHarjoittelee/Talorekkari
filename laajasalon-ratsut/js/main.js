// Laajasalon Ratsut — pelin pääsilmukka, hoito, kioskit, kaverit ja käyttöliittymä.
import * as THREE from 'three';
import { loadData, loadElevation, WORLD, project, unproject, BBOX } from './geo.js';
import { buildWorld } from './world.js';
import { createHorse, gaitOf, GAIT_NAME, BREEDS, FACE_NAMES, SOCK_NAMES, BODY_NAMES, PAT_NAMES, MANES, MANE_NAMES, DEFAULT_LOOK, decodeLook, encodeLook, randomLook } from './horse.js';
import { makeStable, makeKiosk, makeHome, makeLabel, makeHorseshoe, makeBeacon, makeFlag } from './models.js';
import { createCourses, fmtTime } from './courses.js';
import { api, syncEnabled, getApiUrl, setApiUrl, newIdentity, randomAlias, isAlias, PRESETS } from './sync.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);

// ---------- Tallennus (vain selaimessa) ----------
const SAVE_KEY = 'laajasalon-ratsut-v1';
const COATS = ['#a8582a', '#8b5a2b', '#3b2a22', '#1d1b1b', '#d8d0c0', '#b9783a', '#6f6a66', '#e6c27a'];
let S = {
  started: false, name: 'Salama', coat: COATS[0], look: DEFAULT_LOOK, coins: 12,
  stats: { food: 80, water: 80, clean: 70, energy: 100, mood: 70 },
  home: null, bonds: {}, shoes: [], dist: 0, alwaysDay: false,
  found: [], best: {}, shadows: null, share: true, meet: {}, invite: null, msg: null, alias: null, id: null, secret: null,
};
try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* uusi peli */ }
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* ei haittaa */ } };
if (!Number.isInteger(S.look)) S.look = DEFAULT_LOOK;
if (!S.best || typeof S.best !== 'object') S.best = {};
if (!S.id) Object.assign(S, newIdentity());
if (!isAlias(S.alias)) S.alias = randomAlias(); // vanhat numeroidut aliakset uusitaan
save();
const isTouch = matchMedia('(pointer: coarse)').matches;
const esc = (t) => String(t).replace(/[<>&"]/g, '');

// ---------- Renderöinti ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.25 : 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if (S.shadows === null) S.shadows = !isTouch; // varjot oletuksena vain tietokoneella
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 1, 3500);
const hemi = new THREE.HemisphereLight('#cfe8ff', '#6b7d5a', 1);
const sun = new THREE.DirectionalLight('#fff4dd', 1);
sun.position.set(0.5, 0.9, 0.35);
scene.add(hemi, sun);
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// Aurinko: korkeus ja ilmansuunta Helsingin oikean ajan mukaan
function sunState(d = new Date()) {
  const lat = (60.17 * Math.PI) / 180;
  const doy = Math.floor((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 0))) / 86400000);
  const dec = (-23.44 * Math.cos(((2 * Math.PI) / 365) * (doy + 10)) * Math.PI) / 180;
  const solarH = d.getUTCHours() + d.getUTCMinutes() / 60 + 25.05 / 15;
  const ha = ((solarH - 12) * 15 * Math.PI) / 180;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI; // pohjoisesta myötäpäivään
  return { el, az };
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Taivaskupu (liukuväri) ja aurinko
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color('#5a9ad0') }, bottom: { value: new THREE.Color('#bfe0f2') } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float t = clamp(vP.y * 1.5, 0.0, 1.0); gl_FragColor = linearToOutputTexel(vec4(mix(bottom, top, pow(t, 0.65)), 1.0)); }',
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 12), skyMat);
skyDome.renderOrder = -2; skyDome.frustumCulled = false;
scene.add(skyDome);
const sunSprite = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(0.18, 'rgba(255,235,170,0.95)'); g.addColorStop(0.5, 'rgba(255,215,140,0.25)'); g.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false }));
  m.scale.set(420, 420, 1); m.renderOrder = -1;
  return m;
})();
scene.add(sunSprite);
scene.add(sun.target);

const SKY = {
  nightH: new THREE.Color('#162441'), nightT: new THREE.Color('#050a16'),
  dayH: new THREE.Color('#cfe6f2'), dayT: new THREE.Color('#4f90cf'),
  duskH: new THREE.Color('#f0a878'), duskT: new THREE.Color('#5b6fa6'),
};
const lightDir = new THREE.Vector3(0.5, 0.8, 0.3);
function updateLighting() {
  const st = sunState();
  const el = S.alwaysDay ? 0.62 : st.el;
  const elDeg = (el * 180) / Math.PI;
  const d = smooth(-7, 8, elDeg);
  const dusk = Math.max(0, 1 - Math.abs(elDeg - 2) / 9);
  const horizon = SKY.nightH.clone().lerp(SKY.dayH, d).lerp(SKY.duskH, dusk * 0.6);
  const top = SKY.nightT.clone().lerp(SKY.dayT, d).lerp(SKY.duskT, dusk * 0.3);
  skyMat.uniforms.bottom.value.copy(horizon); skyMat.uniforms.top.value.copy(top);
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, isTouch ? 180 : 250, isTouch ? 900 : 1400);
  const sd = new THREE.Vector3(Math.sin(st.az) * Math.cos(el), Math.sin(el), -Math.cos(st.az) * Math.cos(el));
  lightDir.copy(sd); lightDir.y = Math.max(lightDir.y, 0.3); lightDir.normalize();
  sunSprite.userData.dir = sd;
  sunSprite.visible = sd.y > -0.02;
  sunSprite.material.opacity = clamp(0.4 + d, 0, 1);
  hemi.intensity = 0.8 + 0.5 * d;
  hemi.color.set('#9fb6e8').lerp(new THREE.Color('#d8ecff'), d);
  sun.color.set('#9bb4ff').lerp(new THREE.Color('#fff1d6'), d).lerp(new THREE.Color('#ffc58a'), dusk * 0.5);
  sun.intensity = 0.25 + 1.0 * d;
  const t = new Date().toLocaleTimeString('fi-FI', { timeZone: 'Europe/Helsinki', hour: '2-digit', minute: '2-digit' });
  $('#clock').textContent = S.alwaysDay ? 'Valo: aina päivä' : `Helsingin aika ${t} · aurinko ${Math.round(elDeg)}°`;
}
function applyShadows() {
  renderer.shadowMap.enabled = !!S.shadows;
  sun.castShadow = !!S.shadows;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -150; cam.right = 150; cam.top = 150; cam.bottom = -150; cam.near = 20; cam.far = 600;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.35;
  cam.updateProjectionMatrix();
  scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
}

// ---------- Käyttöliittymä ----------
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const modal = $('#modal'), card = $('#card');
let menuBuild = null, menuLive = false;
function openMenu(build, opts = {}) { menuBuild = build; menuLive = !!opts.live; renderMenu(); modal.classList.add('open'); }
function closeMenu() { menuBuild = null; menuLive = false; modal.classList.remove('open'); for (const k in keys) keys[k] = false; }
function renderMenu() {
  if (!menuBuild) return;
  const m = menuBuild();
  card.innerHTML = '';
  const h = document.createElement('h2'); h.textContent = m.title; card.append(h);
  if (m.sub) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = m.sub; card.append(p); }
  if (m.node) card.append(m.node);
  for (const it of m.items || []) {
    const b = document.createElement('button');
    b.className = 'item'; b.disabled = !!it.disabled;
    const l = document.createElement('span');
    l.textContent = it.label;
    if (it.note) { const s = document.createElement('small'); s.textContent = it.note; l.append(s); }
    b.append(l);
    if (it.cost) { const c = document.createElement('span'); c.className = 'cost'; c.textContent = `🪙 ${it.cost}`; b.append(c); }
    b.onclick = () => { it.run(); if (menuBuild) renderMenu(); };
    card.append(b);
  }
  if (m.closable !== false) { const c = document.createElement('div'); c.className = 'close'; c.textContent = 'Esc sulkee'; card.append(c); }
}
modal.addEventListener('pointerdown', (e) => { if (e.target === modal && menuBuild && menuBuild().closable !== false) closeMenu(); });

const statEls = {};
document.querySelectorAll('.stat').forEach((el) => { statEls[el.dataset.k] = el; });
function refreshHud() {
  $('#hGait').textContent = Math.abs(player.v) < 0.4 ? 'Seisoo' : GAIT_NAME[gaitOf(player.v)];
  $('#hName').textContent = S.name;
  $('#hCoins').textContent = Math.floor(S.coins);
  for (const k in statEls) {
    const v = clamp(S.stats[k], 0, 100);
    statEls[k].querySelector('i').style.width = v + '%';
    statEls[k].classList.toggle('low', v < 20);
  }
}
const addStat = (k, v) => { S.stats[k] = clamp(S.stats[k] + v, 0, 100); };
function pay(cost) {
  if (S.coins < cost) { toast('Ei tarpeeksi kolikoita 🪙'); return false; }
  S.coins -= cost; return true;
}

// ---------- Näppäimet ----------
const keys = {};
let jumpReq = -1e9;
const GAIT_SEL = ['Kävely', 'Ravi', 'Laukka', 'Kiitolaukka'];
let gaitSel = 1; // 0 kävely, 1 ravi, 2 laukka, 3 kiitolaukka
function cycleGait() {
  gaitSel = (gaitSel + 1) % 4;
  const b = document.querySelector('#tGallop');
  if (b) { b.textContent = GAIT_SEL[gaitSel]; b.style.background = gaitSel >= 2 ? '#f2b84bcc' : ''; }
  toast('Vauhti: ' + GAIT_SEL[gaitSel]);
}
let camDrag = false, camOffYaw = 0, camPitch = 0.38, camDist = 9;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') { if (e.code === 'Escape') closeMenu(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') { if (menuBuild && menuBuild().closable !== false) closeMenu(); else if (!menuBuild && big.open) closeBigMap(); return; }
  if (menuBuild) return;
  keys[e.code] = true;
  if (!started) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'Space') jumpReq = performance.now();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) cycleGait();
  if (e.code === 'KeyH') setHomeHere();
  if (e.code === 'KeyT' || e.code === 'Tab') openMainMenu();
  if (e.code === 'KeyF') friendsMenu();
  if (e.code === 'KeyC') chatMenu();
  if (e.code === 'KeyM') { if (big.open) closeBigMap(); else openBigMap(); }
  if (e.code === 'KeyL') { S.alwaysDay = !S.alwaysDay; updateLighting(); save(); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
let lastPX = 0, lastPY = 0;
canvas.addEventListener('pointerdown', (e) => { camDrag = true; lastPX = e.clientX; lastPY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!camDrag) return;
  camOffYaw -= (e.clientX - lastPX) * 0.006;
  camPitch = clamp(camPitch + (e.clientY - lastPY) * 0.004, 0.08, 1.2);
  lastPX = e.clientX; lastPY = e.clientY;
});
canvas.addEventListener('pointerup', () => { camDrag = false; });
canvas.addEventListener('pointercancel', () => { camDrag = false; });
canvas.addEventListener('wheel', (e) => { camDist = clamp(camDist + e.deltaY * 0.01, 5, 24); e.preventDefault(); }, { passive: false });

// Kosketusohjaus
const touch = { x: 0, y: 0, gallop: false };
{
  const stick = $('#stick'), knob = stick.querySelector('i');
  let id = null;
  const move = (e) => {
    const r = stick.getBoundingClientRect();
    const dx = clamp((e.clientX - (r.left + r.width / 2)) / 50, -1, 1), dy = clamp((e.clientY - (r.top + r.height / 2)) / 50, -1, 1);
    touch.x = dx; touch.y = dy;
    knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
  };
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = () => { id = null; touch.x = touch.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
  $('#tGallop').addEventListener('pointerdown', () => cycleGait());
  $('#tJump').addEventListener('pointerdown', () => { jumpReq = performance.now(); });
  $('#tAct').addEventListener('pointerdown', () => interact());
  $('#tMenu').addEventListener('pointerdown', () => openMainMenu());
}

// ---------- Pelitila ----------
let started = false, world = null, data = null;
const player = { x: 0, n: 0, h: Math.PI, v: 0, dist: 0, y: 0, vy: 0 };
let horse = null;
const pois = [];            // { type, name, x, n, r, group, label }
const shoes = [];           // { id, x, n, group }
let friends = [];           // paikalla olevat kaverit
let followUntil = 0, lastFriendSpawn = -99;
const miniZoom = 1;
let nearest = null;
let homeGroup = null, homePoi = null;
let courses = null;

const gh = (x, n) => (world ? world.heightAt(x, n) : 0);           // maanpinnan korkeus
const toWorld = (obj, x, n, h = 0, y = 0) => { obj.position.set(x, 0.05 + y + gh(x, n), -n); obj.rotation.y = h; };
const rand = (a, b) => a + Math.random() * (b - a);

const LM = {
  school: { name: 'Koulu', emoji: '🏫', color: '#e5a13a' },
  church: { name: 'Kirkko', emoji: '⛪', color: '#b89be0' },
  mall: { name: 'Kauppakeskus', emoji: '🛍️', color: '#4aa3df' },
  beach: { name: 'Uimaranta', emoji: '🏖️', color: '#f2d16b' },
  marina: { name: 'Venesatama', emoji: '⛵', color: '#2f9d9d' },
  library: { name: 'Kirjasto', emoji: '📚', color: '#9bd17a' },
};
const FOOD = { pizza: ['🍕', 'Pizzeria', '#e0793a'], cafe: ['☕', 'Kahvila', '#a97c50'], ice_cream: ['🍦', 'Jäätelökioski', '#f08fb0'], fast_food: ['🍔', 'Pikaruoka', '#d9534f'], restaurant: ['🍽️', 'Ravintola', '#c0475a'], supermarket: ['🛒', 'Kauppa', '#4aa36a'], convenience: ['🛒', 'Kauppa', '#4aa36a'], kiosk: ['🍦', 'Kioski', '#f2c14e'] };

function addPoi(type, name, x, n, group, extra = {}) {
  toWorld(group, x, n, extra.h ?? 0);
  scene.add(group);
  const emoji = extra.emoji || (type === 'stable' || type === 'homestable' ? '🐴' : type === 'home' ? '🏠' : '🍦');
  const label = makeLabel(emoji + ' ' + name);
  label.position.set(x, gh(x, n) + (type === 'home' ? 12 : type === 'landmark' ? 33 : 9), -n);
  scene.add(label);
  const p = { type, name, x, n, r: extra.r ?? 13, group, label, emoji, color: extra.color, key: extra.key || `${type}|${name}`, cat: extra.cat };
  pois.push(p);
  return p;
}
function facing(x, n, tx, tn) { return Math.atan2(tx - x, -(tn - n)); }

function placePois() {
  const spots = (arr, min) => {
    const out = [];
    for (const s of arr) {
      if (out.some((o) => Math.hypot(o.x - s.x, o.n - s.n) < min)) continue;
      const f = world.findFree(s.x, s.n, 120, 5);
      if (f) out.push({ ...f, name: s.name, kind: s.kind, cat: s.cat, key: `${s.tag || 'x'}|${s.name}|${Math.round(s.x / 25)},${Math.round(s.n / 25)}` });
    }
    return out;
  };
  const defSpot = (name, la, lo, clear, tag) => {
    const p = project(la, lo);
    const f = world.findFree(p.x, p.n, 500, clear);
    return f ? { ...f, name, key: `${tag}|${name}|${Math.round(p.x / 25)},${Math.round(p.n / 25)}` } : null;
  };
  // Tallit: OpenStreetMapin tallit + omat pelitallit
  const osmStables = spots(data.stables.map((s) => ({ ...s, name: s.name || 'Laajasalon talli', tag: 'stable' })), 150).slice(0, 3);
  const stables = [...osmStables];
  for (const [name, la, lo] of [['Pohjoistalli', 60.1805, 25.0585], ['Keskustalli', 60.1695, 25.0505], ['Rantatalli', 60.1585, 25.0465]]) {
    if (stables.length >= 3) break;
    const f = defSpot(name, la, lo, 8, 'stable');
    if (f && !stables.some((o) => Math.hypot(o.x - f.x, o.n - f.n) < 200)) stables.push(f);
  }
  for (const s of stables) addPoi('stable', s.name, s.x, s.n, makeStable(), { r: 14, key: s.key });

  // Kioskit, kaupat ja pizzeriat (oikeat OSM-paikat ensin)
  const prio = ['kiosk', 'pizza', 'ice_cream', 'convenience', 'fast_food', 'cafe', 'supermarket', 'restaurant'];
  const sorted = [...data.kiosks].sort((a, b) => prio.indexOf(a.kind) - prio.indexOf(b.kind));
  const osmKiosks = spots(sorted.map((s) => ({ ...s, name: s.name || (FOOD[s.kind] || FOOD.kiosk)[1], tag: 'kiosk' })), 60).slice(0, 12);
  const kiosks = [...osmKiosks];
  for (const [name, la, lo] of [['Rantakioski', 60.1745, 25.0525], ['Puistokioski', 60.1655, 25.0565], ['Satamakioski', 60.1615, 25.0425]]) {
    if (kiosks.length >= 3) break;
    const f = defSpot(name, la, lo, 6, 'kiosk');
    if (f && !kiosks.some((o) => Math.hypot(o.x - f.x, o.n - f.n) < 80)) kiosks.push({ ...f, kind: 'kiosk' });
  }
  for (const k of kiosks) {
    const [emoji, , color] = FOOD[k.kind] || FOOD.kiosk;
    addPoi('kiosk', k.name, k.x, k.n, makeKiosk(color), { r: 11, emoji, key: k.key });
  }

  // Maamerkit: koulut, kirkot, kauppakeskus, rannat, venesatamat
  for (const l of data.landmarks || []) {
    const def = LM[l.cat]; if (!def) continue;
    const f = world.findFree(l.x, l.n, 150, 5);
    if (!f) continue;
    addPoi('landmark', l.name || def.name, f.x, f.n, makeBeacon(def.color), { r: 18, emoji: def.emoji, color: def.color, cat: l.cat, key: `lm|${l.cat}|${l.name || ''}|${Math.round(l.x / 25)},${Math.round(l.n / 25)}` });
  }
  // Esteradat ja maastoradat
  courses = createCourses(scene, world, data, { makeLabel, makeFlag, toast, onFinish: courseFinished });
  for (const c of courses.list) {
    const p = addPoi('course', c.name, c.start.x, c.start.n, c.gate, { emoji: c.emoji, color: c.color, r: 11, h: c.start.h, key: 'course|' + c.id });
    p.course = c;
  }
  if (data.demo) toast('Demoalue: oikeaa karttaa ei saatu ladattua');
}

function courseFinished({ c, time, faults, total }) {
  const prev = S.best[c.id];
  const record = prev == null || total < prev;
  if (record) S.best[c.id] = Math.round(total * 10) / 10;
  const reward = 20 + (faults === 0 ? 15 : 0) + (record ? 10 : 0);
  S.coins += reward; addStat('mood', 15); save(); refreshHud();
  const lines = document.createElement('div');
  lines.innerHTML = `<p>Aika ${fmtTime(time)} + ${faults} virhettä × ${courses.PENALTY} s = <b>${fmtTime(total)}</b></p><p>${record ? '🏆 Uusi ennätys!' : 'Ennätys ' + fmtTime(prev)}</p><p>🪙 +${reward}</p>`;
  openMenu(() => ({ title: faults === 0 ? 'Virheetön rata! 🎉' : 'Rata suoritettu', sub: c.name, node: lines, items: [{ label: 'Uusi yritys', run: () => { closeMenu(); courses.start(c); } }, { label: 'Sulje', run: () => closeMenu() }] }));
}

function courseMenu(c) {
  const best = S.best[c.id];
  const node = document.createElement('div');
  node.innerHTML = `<p>${c.kind === 'show' ? 'Esterata: hyppää numeroidut esteet järjestyksessä. Pudonnut rima tai pysähdys = +4 s.' : 'Maastorata: seuraa polkua, hyppää tukit, kiviaidat ja pensasaidat ja kierrä liput.'}</p>
    <p class="note">Hyppy: Väli-näppäin tai Hyppy-nappi. Korkeampi vauhti = pidempi hyppy.</p>
    <p>${best != null ? '🏆 Ennätys ' + fmtTime(best) : 'Ei vielä aikaa'}</p>${c.found ? '' : '<p class="note">Rata sijaitsee arvioidussa paikassa (OSM-nimeä ei löytynyt).</p>'}`;
  openMenu(() => ({ title: c.emoji + ' ' + c.name, sub: 'Rata', node, items: [{ label: 'Aloita rata', run: () => { closeMenu(); courses.start(c); } }, ...(courses.active === c ? [{ label: 'Keskeytä', run: () => { closeMenu(); courses.cancel('Rata keskeytetty'); } }] : []), { label: 'Sulje', run: () => closeMenu() }] }));
}

function placeHome() {
  if (homeGroup) { scene.remove(homeGroup.group, homeGroup.label, homeGroup.stable.group, homeGroup.stable.label); }
  pois.splice(0, pois.length, ...pois.filter((p) => p.type !== 'home' && p.type !== 'homestable'));
  homeGroup = null; homePoi = null;
  if (!S.home) return;
  const hg = makeHome();
  const home = addPoi('home', 'Koti', S.home.x, S.home.n, hg, { r: 12 });
  const sg = makeStable({ wall: '#3d6f8f' });
  const st = addPoi('homestable', 'Kotitalli', S.home.sx, S.home.sn, sg, { r: 14 });
  st.label.element = null;
  homePoi = home;
  homeGroup = { group: hg, label: home.label, stable: st };
}

function setHomeAt(x, n) {
  const f = world.findFree(x, n, 80, 8);
  if (!f) { toast('Tähän ei mahdu kotia — kokeile aukeammassa paikassa'); return false; }
  let sf = null;
  for (const [dx, dn] of [[22, 0], [-22, 0], [0, 22], [0, -22], [30, 12], [-30, -12]]) {
    sf = world.findFree(f.x + dx, f.n + dn, 18, 8);
    if (sf && Math.hypot(sf.x - f.x, sf.n - f.n) > 14) break; else sf = null;
  }
  if (!sf) { toast('Kotitallille ei löytynyt tilaa tästä'); return false; }
  S.home = { x: f.x, n: f.n, sx: sf.x, sn: sf.n };
  placeHome(); save();
  toast('Koti ja kotitalli asetettu 🏠');
  return true;
}
function setHomeHere() { setHomeAt(player.x, player.n); }

// ---------- Keräiltävät hevosenkengät ----------
function placeShoes() {
  let seed = 99;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let tries = 0;
  while (shoes.length < 24 && tries++ < 600) {
    const x = WORLD.minX + 40 + r() * (WORLD.maxX - WORLD.minX - 80), n = WORLD.minN + 40 + r() * (WORLD.maxN - WORLD.minN - 80);
    if (!world.walkable(x, n, 3)) continue;
    const id = shoes.length;
    const g = makeHorseshoe(); toWorld(g, x, n); scene.add(g);
    if (S.shoes.includes(id)) g.visible = false;
    shoes.push({ id, x, n, group: g });
  }
}

// ---------- Hoito ----------
function stableMenu(poi) {
  const own = poi.type === 'homestable';
  const price = (c) => (own ? 0 : c);
  openMenu(() => ({
    title: own ? 'Kotitalli' : poi.name,
    sub: `${S.name} · ${own ? 'Oman tallin hoito on ilmaista' : 'Hoitopalvelut maksavat kolikoita'}`,
    items: [
      { label: 'Ruoki', note: 'Heinää ja kauraa', cost: price(3), run: () => { if (pay(price(3))) { addStat('food', 45); addStat('mood', 3); toast('Nam! Ruokatilanne parani 🌾'); save(); refreshHud(); } } },
      { label: 'Juota', note: 'Raikasta vettä', run: () => { addStat('water', 60); toast('Vesi maistui 💧'); save(); refreshHud(); } },
      { label: 'Harjaa ja putsaa kaviot', cost: price(2), run: () => { if (pay(price(2))) { addStat('clean', 55); addStat('mood', 8); toast('Hevonen kiiltää ✨'); save(); refreshHud(); } } },
      { label: 'Anna levätä', note: 'Palauttaa energiaa', cost: price(2), run: () => { if (pay(price(2))) { addStat('energy', 50); addStat('mood', 4); toast('Hyvä lepo 😴'); save(); refreshHud(); } } },
    ],
  }));
}

// ---------- Kioski ja kaverit ----------
const FRIEND_NAMES = ['Aino', 'Veeti', 'Ellen', 'Onni', 'Sofia', 'Eetu', 'Helmi', 'Aaro', 'Siiri', 'Leevi'];
const FRIEND_LINES = [
  'Moi! Mihin ratsastetaan tänään?',
  'Mun hevonen tykkää ihan hurjasti rantareiteistä.',
  'Tää on paras paikka istua hetkeksi.',
  'Kävitkö jo keräämässä ne kultaiset hevosenkengät?',
  'Pidetään huoli, että hevoset saavat vettä ennen lähtöä.',
  'Laukataanko kisa seuraavaan kioskiin?',
];
const RIDER_COLORS = ['#c0475a', '#4a7dbf', '#e0a23c', '#5aa05a', '#8a5fb0', '#2f9d9d'];

function spawnFriends(poi) {
  clearFriends();
  const count = 2 + Math.floor(Math.random() * 2);
  const names = [...FRIEND_NAMES].sort(() => Math.random() - 0.5).slice(0, count);
  names.forEach((name, i) => {
    const a = (i / count) * Math.PI * 1.2 + 0.4 + Math.random() * 0.3;
    const f = world.findFree(poi.x + Math.cos(a) * 9, poi.n + Math.sin(a) * 9, 14, 2) || { x: poi.x + 8, n: poi.n };
    const h = createHorse({ coat: COATS[Math.floor(Math.random() * COATS.length)], look: randomLook(), rider: RIDER_COLORS[i % RIDER_COLORS.length] });
    const fr = { name, horse: h, x: f.x, n: f.n, h: facing(f.x, f.n, poi.x, poi.n), v: 0, home: poi, following: false, stuck: 0 };
    toWorld(h.group, fr.x, fr.n, fr.h);
    scene.add(h.group);
    fr.label = makeLabel(name); fr.label.scale.set(6, 1.3, 1);
    scene.add(fr.label);
    friends.push(fr);
  });
  lastFriendSpawn = performance.now() / 1000;
  toast(`${friends.map((f) => f.name).join(', ')} odottaa kioskilla 👋`);
}
function clearFriends() {
  for (const f of friends) { scene.remove(f.horse.group, f.label); }
  friends = [];
}

function discoveredCount() { return S.found.length; }
function discoverTotal() { return pois.filter((p) => p.type === 'kiosk' || p.type === 'landmark').length; }

function hangoutMenu(poi) {
  const isKiosk = poi.type === 'kiosk';
  if (!friends.length || friends[0].home !== poi) spawnFriends(poi);
  openMenu(() => {
    const real = [...remote.values()].filter((r) => Math.hypot(r.x - poi.x, r.n - poi.n) < 40).map((r) => r.name);
    const sub = [
      isKiosk ? 'Pysähdyspaikka' : 'Maamerkki',
      friends.length ? `Paikalla: ${friends.map((f) => f.name).join(', ')}` : null,
      real.length ? `Oikeat kaverit täällä: ${real.join(', ')}` : null,
    ].filter(Boolean).join(' · ');
    const items = [];
    if (isKiosk) {
      items.push(
        { label: 'Osta herkku 🍦', note: 'Mieliala nousee', cost: 3, run: () => { if (pay(3)) { addStat('mood', 14); toast('Maistuu! 🍦'); save(); refreshHud(); } } },
        { label: 'Tarjoa kavereille ☕', note: 'Vahvistaa ystävyyttä', cost: 6, run: () => { if (pay(6)) { friends.forEach((f) => { S.bonds[f.name] = (S.bonds[f.name] || 0) + 1; }); addStat('mood', 18); toast('Kaverit tykkäsivät! 💛'); save(); refreshHud(); } } },
      );
    }
    items.push(
      { label: 'Juttele kavereiden kanssa 💬', run: () => { const f = friends[Math.floor(Math.random() * friends.length)]; if (f) { S.bonds[f.name] = (S.bonds[f.name] || 0) + 1; addStat('mood', 4); toast(`${f.name}: "${FRIEND_LINES[Math.floor(Math.random() * FRIEND_LINES.length)]}"`); save(); refreshHud(); } } },
      { label: 'Kutsu paikalliset kaverit mukaan ratsastamaan 🐎', note: 'He seuraavat sinua pari minuuttia', run: () => { friends.forEach((f) => { f.following = true; }); followUntil = performance.now() / 1000 + 150; closeMenu(); toast('Kaverit lähtevät mukaan!'); } },
    );
    if (syncEnabled()) items.push({ label: '📣 Kutsu oikeat kaverit tänne', note: 'He näkevät kutsun ja suunnan kartalla', run: () => sendInvite(poi) });
    items.push({ label: `🗺️ Löydetyt paikat ${discoveredCount()}/${discoverTotal()}`, run: () => {} });
    return { title: `${poi.emoji} ${poi.name}`, sub, items };
  }, { live: true });
}

function updateFriends(dt) {
  const now = performance.now() / 1000;
  if (followUntil && now > followUntil) { followUntil = 0; friends.forEach((f) => { f.following = false; }); toast('Kaverit lähtivät kotiin'); }
  friends.forEach((f, i) => {
    let tx = f.x, tn = f.n, speed = 0;
    if (f.following) {
      const side = (i % 2 ? 1 : -1) * (2.8 + Math.floor(i / 2) * 2.6);
      const back = 5 + i * 1.6;
      const fx = Math.sin(player.h), fn = -Math.cos(player.h);
      tx = player.x - fx * back + (-fn) * side * -1; tn = player.n - fn * back + fx * side * -1;
      const d = Math.hypot(tx - f.x, tn - f.n);
      speed = clamp(d * 1.1, 0, Math.max(8, Math.abs(player.v) * 1.05));
      if (d < 1.5) speed = 0;
      if (Math.hypot(player.x - f.x, player.n - f.n) > 90) { const nf = world.findFree(player.x - fx * 8, player.n - fn * 8, 30, 2); if (nf) { f.x = nf.x; f.n = nf.n; } }
      const want = Math.atan2(tx - f.x, -(tn - f.n));
      let dh = want - f.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      if (speed > 0.5) f.h += clamp(dh, -3 * dt, 3 * dt);
    } else {
      const want = facing(f.x, f.n, f.home.x, f.home.n);
      let dh = want - f.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      f.h += clamp(dh, -2 * dt, 2 * dt);
    }
    f.v += (speed - f.v) * Math.min(1, dt * 3);
    const nx = f.x + Math.sin(f.h) * f.v * dt, nn = f.n - Math.cos(f.h) * f.v * dt;
    if (world.walkable(nx, nn, 1.0)) { f.x = nx; f.n = nn; f.stuck = 0; }
    else if (world.walkable(nx, f.n, 1.0)) f.x = nx;
    else if (world.walkable(f.x, nn, 1.0)) f.n = nn;
    else if (f.following && speed > 1 && (f.stuck += dt) > 2) { const nf = world.findFree(player.x, player.n, 30, 2); if (nf) { f.x = nf.x + 3; f.n = nf.n; } f.stuck = 0; }
    toWorld(f.horse.group, f.x, f.n, f.h);
    f.horse.animate(f.v, dt);
    f.label.position.set(f.x, gh(f.x, f.n) + 4.6, -f.n);
  });
  // Poista kaverit, kun pelaaja on kaukana
  if (friends.length && !friends.some((f) => f.following) && friends[0].home && Math.hypot(player.x - friends[0].home.x, player.n - friends[0].home.n) > 140) clearFriends();
}

// ---------- Oikeat kaverit (Google Sheets / Apps Script) ----------
const remote = new Map(); // koodi -> { horse, label, x, n, h, v, tx, tn, th, name, inv }
const net = { code: null, friends: [], incoming: [], outgoing: [], ok: false, err: '' };
let netBusy = false;
const seenInv = {}, seenMsg = {};
let lastMsgSent = 0;

async function netTick() {
  if (!syncEnabled() || netBusy || !started || document.hidden) return;
  netBusy = true;
  try {
    const inv = S.invite && Date.now() - S.invite.t < 600000 ? S.invite : null;
    const msg = S.msg && Date.now() - S.msg.t < 60000 ? S.msg : null;
    const res = await api('sync', { id: S.id, secret: S.secret, name: S.alias, msg, coat: S.coat, look: S.look, x: player.x, n: player.n, h: player.h, v: player.v, share: S.share, inv });
    net.code = res.code; net.friends = res.friends || []; net.incoming = res.incoming || []; net.outgoing = res.outgoing || [];
    net.ok = true; net.err = '';
    applyRemote(net.friends);
  } catch (e) { net.ok = false; net.err = String(e.message || e).slice(0, 60); }
  netBusy = false;
}

function applyRemote(list) {
  const live = new Set();
  for (const f of list) {
    if (f.x == null || f.age > 90000) continue;
    live.add(f.code);
    let r = remote.get(f.code);
    if (!r) {
      const h = createHorse({ coat: /^#[0-9a-f]{6}$/i.test(f.coat) ? f.coat : '#8b5a2b', look: f.look, rider: '#2f9d9d' });
      scene.add(h.group);
      const label = makeLabel('👤 ' + f.name); label.scale.set(7, 1.5, 1); scene.add(label);
      r = { horse: h, label, x: f.x, n: f.n, h: f.h, v: 0, tx: f.x, tn: f.n, th: f.h, name: f.name, code: f.code };
      remote.set(f.code, r);
      toast(`👤 ${f.name} on paikalla`);
    }
    r.tx = f.x; r.tn = f.n; r.th = f.h; r.name = f.name; r.inv = f.inv;
    r.invPoi = f.inv ? nearestPoi(f.inv.x, f.inv.n) : null;
    if (f.msg && PRESETS[f.msg.i] && seenMsg[f.code] !== f.msg.t) {
      seenMsg[f.code] = f.msg.t;
      showBubble(r, PRESETS[f.msg.i]);
      toast(`💬 ${f.name}: ${PRESETS[f.msg.i]}`);
    }
    if (f.inv && seenInv[f.code] !== f.inv.t) { seenInv[f.code] = f.inv.t; toast(`📣 ${f.name} kutsuu: ${r.invPoi ? r.invPoi.name : 'tapaamispaikalle'}`); }
  }
  for (const [c, r] of remote) if (!live.has(c)) { dropRemote(c, r); }
}
// Kutsun kohde haetaan omasta datasta koordinaattien perusteella, joten verkossa ei kulje tekstiä.
function nearestPoi(x, n) {
  let best = null, bd = 80;
  for (const p of pois) { const d = Math.hypot(p.x - x, p.n - n); if (d < bd) { bd = d; best = p; } }
  return best;
}
function dropRemote(c, r) { scene.remove(r.horse.group, r.label); if (r.bubble) scene.remove(r.bubble); remote.delete(c); }
function showBubble(r, text) {
  if (r.bubble) scene.remove(r.bubble);
  const b = makeLabel(text, { accent: '#35d0ff' }); b.scale.set(10, 2.2, 1);
  r.bubble = b; r.bubbleUntil = Date.now() + 7000;
  scene.add(b);
}

function updateRemote(dt) {
  const now = Date.now();
  for (const r of remote.values()) {
    const dx = r.tx - r.x, dn = r.tn - r.n, d = Math.hypot(dx, dn);
    if (d > 150) { r.x = r.tx; r.n = r.tn; }
    else if (d > 0.4) {
      const sp = Math.min(d * 1.2, 18), st = Math.min(d, sp * dt);
      r.x += (dx / d) * st; r.n += (dn / d) * st; r.v += (sp - r.v) * Math.min(1, dt * 4);
    } else r.v *= 0.9;
    const wantH = d > 1.5 ? Math.atan2(dx, -dn) : r.th;
    let dh = wantH - r.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); r.h += dh * Math.min(1, dt * 4);
    toWorld(r.horse.group, r.x, r.n, r.h);
    r.horse.animate(r.v, dt);
    r.label.position.set(r.x, gh(r.x, r.n) + 4.6, -r.n);
    if (r.bubble) { if (now > r.bubbleUntil) { scene.remove(r.bubble); r.bubble = null; } else r.bubble.position.set(r.x, gh(r.x, r.n) + 7.2, -r.n); }
    // Tapaamisbonus: lähelle ratsastaneet kaverit (30 min välein)
    if (Math.hypot(r.x - player.x, r.n - player.n) < 12 && now - (S.meet[r.code] || 0) > 1800000) {
      S.meet[r.code] = now; S.coins += 5; addStat('mood', 10); save();
      toast(`Tapasit kaverin: ${r.name}! +5 🪙`);
    }
  }
}

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
function drawFriendsHud() {
  const el = $('#friendsHud');
  const lines = [];
  const heading = Math.atan2(Math.sin(player.h), -Math.cos(player.h));
  for (const r of remote.values()) {
    const dx = r.x - player.x, dn = r.n - player.n, d = Math.hypot(dx, dn);
    let rel = Math.atan2(dx, dn) - heading; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const arrow = ARROWS[(Math.round(rel / (Math.PI / 4)) + 8) % 8];
    lines.push(`<div><b>${esc(r.name)}</b> ${arrow} ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}${r.inv ? ' 📣 ' + esc(r.invPoi ? r.invPoi.name : 'kutsu') : ''}</div>`);
  }
  el.innerHTML = lines.length ? '<div class="ttl">Kaverit kartalla</div>' + lines.join('') : '';
  el.style.display = lines.length && started ? 'block' : 'none';
}

function sendInvite(poi) {
  S.invite = { x: poi.x, n: poi.n, t: Date.now() }; // vain koordinaatit, ei tekstiä
  save(); netTick();
  toast(`📣 Kutsu lähetetty: ${poi.name}`);
}

async function addByCode(code) {
  try {
    await api('addFriend', { id: S.id, secret: S.secret, code });
    toast('Pyyntö lähetetty. Jos koodi on voimassa, näette toisenne, kun kaveri lisää sinut takaisin.');
    netTick();
  } catch (e) { toast(String(e.message || e)); }
}

function friendsMenu() {
  if (!syncEnabled()) return connectMenu();
  netTick();
  openMenu(() => {
    const items = [];
    for (const f of net.incoming) items.push({ label: `🔔 Kaveripyyntö: ${f.name}`, note: 'Hyväksy vain, jos tunnet hänet ja hän on kertonut aliaksensa', run: () => incomingMenu(f) });
    for (const f of net.friends) {
      const on = f.age < 45000;
      items.push({
        label: `${on ? '🟢' : '⚪'} ${f.name}`,
        note: on ? (f.x == null ? 'Sijainti ei jaossa' : `${Math.round(Math.hypot(f.x - player.x, f.n - player.n))} m päässä`) : `Viimeksi nähty ${Math.max(1, Math.round(f.age / 60000))} min sitten`,
        run: () => friendMenu(f),
      });
    }
    for (const f of net.outgoing) items.push({ label: `⏳ ${f.name}`, note: 'Odottaa, että hän lisää sinut takaisin', run: () => {}, disabled: true });
    if (!items.length) items.push({ label: 'Ei vielä kavereita', note: 'Lisää kaveri koodilla alta', run: () => {}, disabled: true });
    items.push(
      { label: '💬 Pikaviestit (C)', run: () => chatMenu() },
      { label: '➕ Lisää kaveri koodilla', run: () => addFriendMenu() },
      { label: S.share ? '📍 Sijainnin jako: päällä' : '🙈 Sijainnin jako: pois', note: 'Vain molemminpuolin lisätyt kaverit näkevät sinut', run: () => { S.share = !S.share; save(); netTick(); } },
      { label: '🎲 Arvo uusi alias', note: `Nykyinen: ${S.alias}. Kaverit näkevät muutoksen.`, run: () => { S.alias = randomAlias(); save(); netTick(); toast('Uusi alias: ' + S.alias); } },
      { label: '⚙️ Yhteysosoite', run: () => connectMenu() },
      { label: '← Takaisin', run: () => openMainMenu() },
    );
    return { title: 'Kaverit', sub: `Aliasisi: ${S.alias} · kaverikoodisi: ${net.code || (net.err ? '—' : 'haetaan…')}${net.err ? ' · ' + net.err : ''}`, items };
  }, { live: true });
}

function incomingMenu(f) {
  openMenu(() => ({
    title: f.name,
    sub: 'Kaveripyyntö. Näet toisenne vasta, kun hyväksyt.',
    items: [
      { label: '✅ Hyväksy', run: async () => { await addByCode(f.code); friendsMenu(); } },
      { label: '🚫 Hylkää', run: async () => { try { await api('removeFriend', { id: S.id, secret: S.secret, code: f.code }); } catch (e) { toast(String(e.message || e)); } await netTick(); friendsMenu(); } },
      { label: '← Takaisin', run: () => friendsMenu() },
    ],
  }));
}

function sendPreset(i) {
  if (Date.now() - lastMsgSent < 3000) { toast('Odota hetki ennen seuraavaa viestiä'); return; }
  lastMsgSent = Date.now();
  S.msg = { i, t: Date.now() }; save(); netTick();
  toast('💬 Lähetetty: ' + PRESETS[i]);
  closeMenu();
}
function chatMenu() {
  if (!syncEnabled()) { toast('Pikaviestit vaativat yhteyden kavereihin'); return friendsMenu(); }
  openMenu(() => ({
    title: 'Pikaviestit', sub: 'Valmiita viestejä. Vapaata kirjoitusta ei ole.',
    items: [...PRESETS.map((t, i) => ({ label: t, run: () => sendPreset(i) })), { label: '← Takaisin', run: () => friendsMenu() }],
  }));
}

function friendMenu(f) {
  openMenu(() => ({
    title: f.name,
    sub: f.age < 45000 ? 'Paikalla' : 'Ei paikalla juuri nyt',
    items: [
      { label: '🧭 Pikamatka kaverin luo', disabled: f.x == null || f.age > 90000, note: f.x == null ? 'Sijainti ei jaossa' : undefined, run: () => teleport(f.x, f.n, f.name) },
      { label: '🗑️ Poista kaveri', run: async () => { try { await api('removeFriend', { id: S.id, secret: S.secret, code: f.code }); } catch (e) { toast(String(e.message || e)); } await netTick(); friendsMenu(); } },
      { label: '← Takaisin', run: () => friendsMenu() },
    ],
  }));
}

function addFriendMenu() {
  const node = document.createElement('div');
  node.innerHTML = `<input type="text" id="fc" maxlength="10" placeholder="Kaverin koodi" autocapitalize="characters" autocomplete="off"><p class="note">Sinun koodisi: <b>${esc(net.code || '…')}</b>. Anna koodisi ja aliaksesi (<b>${esc(S.alias)}</b>) vain sellaiselle kaverille, jonka kanssa muutenkin viestit tai soitat, ja pyydä hänen koodinsa samalla tavalla. Pelissä ei ole vapaata chattia, vain valmiita viestejä.</p>`;
  const go = document.createElement('button');
  go.className = 'item'; go.textContent = 'Lähetä kaveripyyntö';
  go.onclick = async () => { const c = node.querySelector('#fc').value.trim(); if (c) { await addByCode(c); friendsMenu(); } };
  node.append(go);
  openMenu(() => ({ title: 'Lisää kaveri', sub: 'Syötä kaverin koodi', node, items: [{ label: '← Takaisin', run: () => friendsMenu() }] }));
}

function connectMenu() {
  const node = document.createElement('div');
  node.innerHTML = `<input type="text" id="au" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(getApiUrl())}" autocomplete="off"><p class="note">Kavereiden löytäminen vaatii Google Sheets -pohjaisen palvelun (ohje tiedostossa README.md, koodi kansiossa apps-script/). Ilman osoitetta peli toimii yksin. Palveluun lähetetään vain nimi, hevosen väri ja pelimaailman sijainti, ja vain jos sijainnin jako on päällä.</p>`;
  openMenu(() => ({
    title: 'Yhteys kavereihin', sub: syncEnabled() ? 'Yhteysosoite on asetettu' : 'Ei yhteysosoitetta', node,
    items: [
      { label: 'Tallenna ja yhdistä', run: () => { setApiUrl(node.querySelector('#au').value); toast(syncEnabled() ? 'Yhdistetään…' : 'Yhteys katkaistu'); closeMenu(); if (syncEnabled()) { netT = 5; setTimeout(friendsMenu, 400); } } },
      { label: 'Katkaise yhteys', disabled: !syncEnabled(), run: () => { setApiUrl(''); for (const [c, r] of remote) dropRemote(c, r); toast('Yhteys katkaistu'); closeMenu(); } },
      { label: '← Takaisin', run: () => openMainMenu() },
    ],
  }));
}

// ---------- Valikot ----------
function interact() {
  if (menuBuild || !nearest) return;
  if (nearest.type === 'stable' || nearest.type === 'homestable') stableMenu(nearest);
  else if (nearest.type === 'kiosk' || nearest.type === 'landmark') hangoutMenu(nearest);
  else if (nearest.type === 'home') openMainMenu();
  else if (nearest.type === 'course') courseMenu(nearest.course);
}

function teleport(x, n, label) {
  const f = world.findFree(x + 12, n + 6, 40, 1.5) || { x, n };
  player.x = f.x; player.n = f.n; player.v = 0;
  player.h = facing(f.x, f.n, x, n) + Math.PI;
  camOffYaw = 0;
  closeMenu();
  toast('Perillä: ' + label);
}

function travelMenu() {
  openMenu(() => ({
    title: 'Pikamatka',
    sub: 'Valitse määränpää',
    items: [
      ...(S.home ? [{ label: '🏠 Koti', run: () => teleport(S.home.x, S.home.n, 'koti') }, { label: '🐴 Kotitalli', run: () => teleport(S.home.sx, S.home.sn, 'kotitalli') }] : []),
      ...pois.filter((p) => p.type === 'stable').map((p) => ({ label: '🐴 ' + p.name, run: () => teleport(p.x, p.n, p.name) })),
      ...pois.filter((p) => p.type === 'course').map((p) => ({ label: p.emoji + ' ' + p.name, run: () => teleport(p.x, p.n, p.name) })),
      ...pois.filter((p) => p.type === 'kiosk' || p.type === 'landmark').map((p) => ({ label: p.emoji + ' ' + p.name, run: () => teleport(p.x, p.n, p.name) })),
      { label: '← Takaisin', run: () => openMainMenu() },
    ],
  }));
}

function addressMenu() {
  const node = document.createElement('div');
  node.innerHTML = `<input type="text" id="addr" placeholder="Esim. Laajasalontie 10" autocomplete="off"><p class="note">Osoite haetaan OpenStreetMapin Nominatim-hausta suoraan selaimestasi. Pelin tallennukseen jää vain koordinaatit, ja ne pysyvät tässä selaimessa.</p>`;
  const go = document.createElement('button');
  go.className = 'item'; go.textContent = 'Hae ja aseta kodiksi';
  go.onclick = async () => {
    const q = node.querySelector('#addr').value.trim();
    if (!q) return;
    go.textContent = 'Haetaan…';
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fi&viewbox=${BBOX.w},${BBOX.n},${BBOX.e},${BBOX.s}&bounded=1&q=${encodeURIComponent(q + ', Helsinki')}`;
      const res = await (await fetch(url)).json();
      if (!res.length) { toast('Osoitetta ei löytynyt Laajasalon alueelta'); go.textContent = 'Hae ja aseta kodiksi'; return; }
      const p = project(parseFloat(res[0].lat), parseFloat(res[0].lon));
      if (setHomeAt(p.x, p.n)) { teleport(S.home.x, S.home.n, 'koti'); }
    } catch { toast('Haku epäonnistui — kokeile H-näppäintä paikan päällä'); }
    go.textContent = 'Hae ja aseta kodiksi';
  };
  node.append(go);
  openMenu(() => ({ title: 'Kotiosoite', sub: 'Rakennetaan koti ja kotitalli sen lähelle', node, items: [{ label: '← Takaisin', run: () => openMainMenu() }] }));
  setTimeout(() => node.querySelector('#addr')?.focus(), 50);
}

// ---------- Hevosen muokkaus: rotu, merkit, värit + esikatselu ----------
let prev = null;
function renderPreview(cv, coat, look) {
  const W = 320, Hh = 200;
  if (!prev) {
    const sc = new THREE.Scene();
    sc.background = new THREE.Color('#bcd6e6');
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.5));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(4, 7, 5); sc.add(d);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24), new THREE.MeshLambertMaterial({ color: '#7f9a62' }));
    ground.rotation.x = -Math.PI / 2; sc.add(ground);
    const cam = new THREE.PerspectiveCamera(34, W / Hh, 0.1, 50);
    cam.position.set(-5.4, 2.4, 5.2); cam.lookAt(0, 1.35, 0.3);
    const rt = new THREE.WebGLRenderTarget(W, Hh, { samples: 4 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    prev = { sc, cam, rt, buf: new Uint8Array(W * Hh * 4), horse: null };
  }
  if (prev.horse) { prev.sc.remove(prev.horse.group); prev.horse.group.traverse((o) => { o.geometry?.dispose(); }); }
  prev.horse = createHorse({ coat, look, withRider: false });
  prev.horse.group.rotation.y = 0;
  prev.sc.add(prev.horse.group);
  renderer.setRenderTarget(prev.rt);
  renderer.render(prev.sc, prev.cam);
  renderer.setRenderTarget(null);
  renderer.readRenderTargetPixels(prev.rt, 0, 0, W, Hh, prev.buf);
  cv.width = W; cv.height = Hh;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(W, Hh);
  for (let y = 0; y < Hh; y++) img.data.set(prev.buf.subarray((Hh - 1 - y) * W * 4, (Hh - y) * W * 4), y * W * 4);
  ctx.putImageData(img, 0, 0);
}

function horseEditor(withName) {
  const st = { coat: S.coat, ...decodeLook(S.look) };
  const node = document.createElement('div');
  node.innerHTML = (withName ? `<input type="text" id="hn" maxlength="14" value="${esc(S.name)}">` : '') +
    '<canvas class="hprev"></canvas><p class="note" id="binfo"></p><div id="rows"></div>';
  const cv = node.querySelector('canvas'), rows = node.querySelector('#rows'), info = node.querySelector('#binfo');
  const refresh = () => { info.textContent = `${BREEDS[st.breed].name}: ${BREEDS[st.breed].info}`; renderPreview(cv, st.coat, encodeLook(st)); };
  const row = (title, opts, key, color) => {
    const h = document.createElement('div'); h.className = 'rlabel'; h.textContent = title;
    const box = document.createElement('div'); box.className = color ? 'swatches' : 'chips';
    opts.forEach((o, i) => {
      const el = document.createElement(color ? 'span' : 'button');
      if (color) { el.style.background = o; el.title = MANE_NAMES[i] || ''; } else el.textContent = o;
      const val = color && key === 'coat' ? o : i;
      const sel = () => (st[key] === val);
      el.className = sel() ? 'sel' : '';
      el.onclick = () => { st[key] = val; box.querySelectorAll(':scope > *').forEach((x, j) => x.classList.toggle('sel', (color && key === 'coat' ? opts[j] : j) === val)); refresh(); };
      box.append(el);
    });
    rows.append(h, box);
  };
  const build = () => {
    rows.textContent = '';
    row('Rotu', BREEDS.map((b) => b.name), 'breed');
    row('Turkin väri', COATS, 'coat', true);
    row('Otsa', FACE_NAMES, 'face');
    row('Jalat', SOCK_NAMES, 'socks');
    row('Kuvio', BODY_NAMES, 'body');
    row('Väritys', PAT_NAMES, 'pat');
    row('Harjan ja hännän väri', MANES, 'mane', true);
    refresh();
  };
  build();
  const rnd = document.createElement('button'); rnd.className = 'chips'; rnd.style.cssText = 'margin-top:10px';
  rnd.innerHTML = '<button type="button">🎲 Arvo uusi hevonen</button>';
  rnd.firstChild.onclick = () => { Object.assign(st, decodeLook(randomLook()), { coat: COATS[Math.floor(Math.random() * COATS.length)] }); build(); };
  node.append(rnd);
  return { node, st, get look() { return encodeLook(st); } };
}

function horseMenu() {
  const ed = horseEditor(true);
  openMenu(() => ({
    title: 'Oma hevonen', sub: 'Nimi, rotu ja merkit', node: ed.node,
    items: [{ label: 'Tallenna', run: () => { S.name = (ed.node.querySelector('#hn').value.trim() || 'Salama').slice(0, 14); S.coat = ed.st.coat; S.look = ed.look; rebuildHorse(); save(); refreshHud(); closeMenu(); } }],
  }));
}

function openMainMenu() {
  openMenu(() => ({
    title: 'Valikko',
    sub: `${S.name} · 🪙 ${Math.floor(S.coins)} · hevosenkenkiä ${S.shoes.length}/${shoes.length}`,
    items: [
      { label: '💬 Pikaviestit (C)', run: () => chatMenu() },
      { label: '👥 Kaverit (F)', note: syncEnabled() ? 'Löydä oikeat kaverit kartalta' : 'Ota käyttöön yhteysosoitteella', run: () => friendsMenu() },
      { label: '🧭 Pikamatka', run: () => travelMenu() },
      { label: '🏠 Aseta koti tähän (H)', note: 'Rakentaa kodin ja oman tallin tähän lähelle', run: () => { setHomeHere(); } },
      { label: '📍 Hae kotiosoite', run: () => addressMenu() },
      { label: '🐴 Hevonen: nimi, rotu ja merkit', run: () => horseMenu() },
      { label: S.shadows ? '🌗 Varjot: päällä' : '🌗 Varjot: pois', note: 'Pois päältä, jos peli nykii', run: () => { S.shadows = !S.shadows; applyShadows(); save(); } },
      { label: S.alwaysDay ? '🌙 Käytä oikeaa valoa' : '☀️ Aina päivä', run: () => { S.alwaysDay = !S.alwaysDay; updateLighting(); save(); } },
    ],
  }));
}

function startMenu() {
  const ed = horseEditor(true);
  const note = document.createElement('p'); note.className = 'note';
  note.textContent = 'Ratsasta Laajasalon oikeilla kaduilla, hoida hevostasi talleilla ja tapaa kaverit kioskeilla. Peli on täysin selaimessa.';
  ed.node.append(note);
  openMenu(() => ({
    title: 'Laajasalon Ratsut', sub: 'Valitse hevosesi rotu ja merkit', node: ed.node, closable: false,
    items: [{ label: 'Aloita ratsastus', run: () => { S.name = (ed.node.querySelector('#hn').value.trim() || 'Salama').slice(0, 14); S.coat = ed.st.coat; S.look = ed.look; S.started = true; save(); closeMenu(); beginGame(); } }],
  }));
}

// ---------- Pelaaja ----------
function rebuildHorse() {
  if (horse) scene.remove(horse.group);
  horse = createHorse({ coat: S.coat, look: S.look });
  scene.add(horse.group);
}

let gallopCharge = 0;
function updatePlayer(dt) {
  const locked = !!menuBuild || big.open;
  const fwd = locked ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) || (touch.y < -0.2 ? -touch.y : touch.y > 0.2 ? -touch.y * 0.4 : 0);
  const steer = locked ? 0 : (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) || -touch.x;
  const tired = 0.55 + 0.45 * (S.stats.energy / 100);
  // Vauhti valitaan yhdellä napilla (Shift / Vauhti-nappi): kävely, ravi, laukka, kiitolaukka
  gallopCharge = gaitSel === 3 && fwd > 0 ? Math.min(1, gallopCharge + dt / 2.6) : Math.max(0, gallopCharge - dt * 0.8);
  const base = [3, 7.5, 12.5, 12.5 + 11.5 * gallopCharge][gaitSel];
  const target = fwd > 0 ? fwd * base * tired : fwd * 2.5;
  player.v += (target - player.v) * Math.min(1, dt * (Math.abs(target) > Math.abs(player.v) ? 1.6 : 3));
  if (Math.abs(player.v) < 0.05 && !target) player.v = 0;
  const turnRate = (steer * (2.4 - Math.min(1.5, Math.abs(player.v) / 9))) * (Math.abs(player.v) > 0.3 ? 1 : 0.7);
  player.h += turnRate * dt;

  // Hyppy: Väli / Hyppy-nappi. Korkeus kasvaa vauhdin mukana.
  if (!locked && player.y <= 0.001 && performance.now() - jumpReq < 220) {
    player.vy = clamp(6.2 + 0.2 * Math.abs(player.v), 6.2, 8.8); jumpReq = -1e9; addStat('energy', -1.2);
  }
  if (player.y > 0 || player.vy > 0) {
    player.vy -= 22 * dt; player.y += player.vy * dt;
    if (player.y <= 0) { player.y = 0; player.vy = 0; }
  }

  let nx = player.x + Math.sin(player.h) * player.v * dt, nn = player.n - Math.cos(player.h) * player.v * dt;
  // Esteet: ylitys vaatii riittävän korkeuden, muuten hevonen pysähtyy (ja rima putoaa)
  const cr = courses && Math.abs(player.v) > 0.05 ? courses.collide(player.x, player.n, nx, nn, player.y) : null;
  if (cr && cr.hit) { player.v *= 0.2; nx = player.x; nn = player.n; }
  if (world.walkable(nx, nn)) { player.dist += Math.hypot(nx - player.x, nn - player.n); player.x = nx; player.n = nn; }
  else if (world.walkable(nx, player.n)) { player.x = nx; player.v *= 0.8; }
  else if (world.walkable(player.x, nn)) { player.n = nn; player.v *= 0.8; }
  else player.v *= 0.3;

  // Kolikot matkasta
  if (player.dist >= 60) { const c = Math.floor(player.dist / 60); S.coins += c; player.dist -= c * 60; }

  // Tilat
  const s = S.stats, sp = Math.abs(player.v);
  s.food -= dt * 0.1; s.water -= dt * (0.13 + sp * 0.008); s.clean -= dt * (0.04 + sp * 0.004);
  s.energy -= dt * (sp > 15 ? 1.1 : sp > 9.5 ? 0.55 : sp > 2 ? 0.12 : -0.12);
  s.mood -= dt * (0.04 + (Math.min(s.food, s.water, s.clean) < 20 ? 0.12 : 0)) - (sp > 2 ? dt * 0.03 : 0);
  for (const k in s) s[k] = clamp(s[k], 0, 100);

  toWorld(horse.group, player.x, player.n, player.h, player.y);
  horse.animate(player.v, dt, player.y > 0.04 ? 1 : 0, player.vy);
  if (courses) {
    courses.update(dt, player);
    const hud = courses.hud(player), el = $('#courseHud');
    if (el.textContent !== hud) { el.textContent = hud; el.hidden = !hud; }
  }
}

let camGround = 0;
function updateCamera(dt) {
  if (!camDrag) camOffYaw *= Math.max(0, 1 - dt * (Math.abs(player.v) > 1 ? 1.5 : 0.3));
  const yaw = player.h + camOffYaw;
  const d = camDist;
  const tx = player.x, tz = -player.n;
  const cx = tx - Math.sin(yaw) * d * Math.cos(camPitch), cz = tz - Math.cos(yaw) * d * Math.cos(camPitch);
  const g0 = gh(player.x, player.n);
  camGround += (g0 - camGround) * Math.min(1, dt * 5);
  const cy = Math.max(camGround + 2.6 + Math.sin(camPitch) * d + player.y * 0.55, gh(cx, -cz) + 1.4);
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 6));
  camera.lookAt(tx, camGround + 2.2 + player.y * 0.5, tz);
  const fov = 60 + 13 * clamp((Math.abs(player.v) - 7) / 17, 0, 1);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  skyDome.position.copy(camera.position);
  if (sunSprite.userData.dir) sunSprite.position.copy(camera.position).addScaledVector(sunSprite.userData.dir, 2500);
  sun.target.position.set(tx, camGround, tz);
  sun.position.set(tx, camGround, tz).addScaledVector(lightDir, 260);
}

function updatePois() {
  nearest = null;
  let best = 1e9;
  for (const p of pois) {
    const d = Math.hypot(p.x - player.x, p.n - player.n);
    p.label.visible = d < (p.type === 'landmark' ? 420 : 260);
    if (p.group.userData.gem) p.group.userData.gem.rotation.y += 0.02;
    if ((p.type === 'kiosk' || p.type === 'landmark') && d < p.r * 1.3 && !S.found.includes(p.key)) {
      S.found.push(p.key); S.coins += 8; save();
      toast(`${p.emoji} Löysit paikan: ${p.name} +8 🪙 (${S.found.length}/${discoverTotal()})`);
    }
    if (d < p.r && d < best) { best = d; nearest = p; }
  }
  const el = $('#prompt');
  if (nearest && !menuBuild) {
    const what = nearest.type === 'kiosk' || nearest.type === 'landmark' ? 'tapaa kaverit' : nearest.type === 'home' ? 'avaa valikko' : nearest.type === 'course' ? 'aloita rata' : 'hoida hevosta';
    el.innerHTML = `<kbd>E</kbd> ${nearest.name} — ${what}`;
    el.style.display = 'block';
  } else el.style.display = 'none';

  for (const s of shoes) {
    if (!s.group.visible) continue;
    s.group.rotation.y += 0.03;
    if (Math.hypot(s.x - player.x, s.n - player.n) < 3) {
      s.group.visible = false; S.shoes.push(s.id); S.coins += 5; addStat('mood', 6);
      toast(`Kultainen hevosenkenkä! +5 🪙 (${S.shoes.length}/${shoes.length})`); save();
    }
  }
  // Kioskin lähellä kaverit saapuvat itsestään
  if (!friends.length) {
    for (const p of pois) {
      if (p.type === 'kiosk' && Math.hypot(p.x - player.x, p.n - player.n) < 45 && performance.now() / 1000 - lastFriendSpawn > 30) { spawnFriends(p); break; }
    }
  }
}

// Minikartta
const mctx = $('#miniCanvas').getContext('2d');
function drawMini() {
  const W = 184, c = mctx, { canvas: base, S: ms } = world.mini;
  const px = (player.x - WORLD.minX) / ms, py = (WORLD.maxN - player.n) / ms;
  c.fillStyle = '#3f86b0'; c.fillRect(0, 0, W, W);
  c.save();
  c.translate(W / 2, W / 2); c.scale(miniZoom, miniZoom);
  c.drawImage(base, -px, -py);
  const pt = (x, n) => [(x - WORLD.minX) / ms - px, (WORLD.maxN - n) / ms - py];
  for (const p of pois) {
    const [x, y] = pt(p.x, p.n);
    c.fillStyle = p.color || (p.type === 'kiosk' ? '#f2b84b' : p.type === 'home' ? '#4aa3df' : '#d6453d');
    c.beginPath(); c.arc(x, y, 5 / miniZoom, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 1.5 / miniZoom; c.stroke();
  }
  c.fillStyle = '#f2c14e';
  for (const s of shoes) if (s.group.visible) { const [x, y] = pt(s.x, s.n); c.fillRect(x - 1.5, y - 1.5, 3 / miniZoom + 1, 3 / miniZoom + 1); }
  c.fillStyle = '#5ad06a';
  for (const f of friends) { const [x, y] = pt(f.x, f.n); c.beginPath(); c.arc(x, y, 3 / miniZoom, 0, 7); c.fill(); }
  // Oikeat kaverit ja kutsut
  const pulse = 7 + 3 * Math.sin(performance.now() / 250);
  for (const r of remote.values()) {
    const [x, y] = pt(r.x, r.n);
    c.fillStyle = '#35d0ff'; c.strokeStyle = '#fff'; c.lineWidth = 2 / miniZoom;
    c.beginPath(); c.arc(x, y, 5.5 / miniZoom, 0, 7); c.fill(); c.stroke();
    if (r.inv) {
      const t = r.invPoi;
      if (t) { const [tx, ty] = pt(t.x, t.n); c.strokeStyle = '#ff5ea8'; c.lineWidth = 3 / miniZoom; c.beginPath(); c.arc(tx, ty, pulse / miniZoom, 0, 7); c.stroke(); }
    }
  }
  c.restore();
  // Pelaajan nuoli (pohjoinen ylhäällä)
  c.save(); c.translate(W / 2, W / 2); c.rotate(player.h - Math.PI);
  c.fillStyle = '#fff'; c.strokeStyle = '#1b2a38'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, 9); c.lineTo(6.5, -7); c.lineTo(0, -3); c.lineTo(-6.5, -7); c.closePath(); c.stroke(); c.fill();
  c.restore();
}

// ---------- Iso kartta ----------
const big = { open: false, s: 0.2, vx: 0, vn: 0 };
const bigEl = $('#bigmap'), bigCv = $('#bigCanvas'), bctx = bigCv.getContext('2d');
let bigFitS = 0.2;
function bigResize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  bigCv.width = Math.round(innerWidth * dpr); bigCv.height = Math.round(innerHeight * dpr);
}
function bigFit() {
  const ww = WORLD.maxX - WORLD.minX, wh = WORLD.maxN - WORLD.minN;
  bigFitS = Math.min(innerWidth / ww, innerHeight / wh) * 0.95;
  big.s = bigFitS; big.vx = (WORLD.minX + WORLD.maxX) / 2; big.vn = (WORLD.minN + WORLD.maxN) / 2;
}
function openBigMap() {
  if (!started || !world || menuBuild) return;
  big.open = true; bigEl.hidden = false; bigResize(); bigFit(); drawBig();
}
function closeBigMap() { big.open = false; bigEl.hidden = true; }
const toScr = (x, n) => [(x - big.vx) * big.s + innerWidth / 2, (big.vn - n) * big.s + innerHeight / 2];
const POI_COLOR = { course: '#e8504a', stable: '#d6453d', homestable: '#3d6f8f', kiosk: '#f2b84b', home: '#4aa3df', landmark: '#9bd17a' };

function drawBig() {
  const c = bctx, W = innerWidth, H = innerHeight, dpr = bigCv.width / W;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#3f86b0'; c.fillRect(0, 0, W, H);
  c.save();
  c.translate(W / 2, H / 2); c.scale(big.s, big.s); c.translate(-big.vx, big.vn);
  c.imageSmoothingEnabled = true;
  c.drawImage(world.mini.canvas, WORLD.minX, -WORLD.maxN, WORLD.maxX - WORLD.minX, WORLD.maxN - WORLD.minN);
  c.restore();

  const showAll = big.s > bigFitS * 1.8;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const drawMarker = (p, sx, sy, forceLabel) => {
    if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) return;
    const color = p.color || POI_COLOR[p.type] || '#fff';
    c.beginPath(); c.arc(sx, sy, 13, 0, 7); c.fillStyle = color; c.fill();
    c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
    c.font = '14px system-ui, sans-serif'; c.fillStyle = '#000'; c.fillText(p.emoji || '•', sx, sy + 1);
    if (forceLabel || showAll) {
      c.font = '600 12px system-ui, sans-serif';
      const w = c.measureText(p.name).width + 10;
      c.fillStyle = 'rgba(14,24,34,0.82)'; c.beginPath(); c.roundRect(sx - w / 2, sy + 16, w, 18, 6); c.fill();
      c.fillStyle = '#fff'; c.fillText(p.name, sx, sy + 25);
    }
  };
  // Kioskit ensin (alle), sitten tallit ja maamerkit päälle
  for (const p of pois) if (p.type === 'kiosk') { const [x, y] = toScr(p.x, p.n); drawMarker(p, x, y, false); }
  for (const p of pois) if (p.type !== 'kiosk') { const [x, y] = toScr(p.x, p.n); drawMarker(p, x, y, true); }
  // Kaverit
  for (const r of remote.values()) {
    const [x, y] = toScr(r.x, r.n);
    c.beginPath(); c.arc(x, y, 9, 0, 7); c.fillStyle = '#35d0ff'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
    c.font = '600 12px system-ui, sans-serif'; c.fillStyle = '#fff'; c.fillText(r.name, x, y - 18);
    if (r.invPoi) { const [tx, ty] = toScr(r.invPoi.x, r.invPoi.n); c.strokeStyle = '#ff5ea8'; c.lineWidth = 3; c.beginPath(); c.arc(tx, ty, 20 + 3 * Math.sin(performance.now() / 250), 0, 7); c.stroke(); }
  }
  // Pelaaja
  const [px, py] = toScr(player.x, player.n);
  c.save(); c.translate(px, py); c.rotate(player.h - Math.PI);
  c.fillStyle = '#fff'; c.strokeStyle = '#1b2a38'; c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(0, 14); c.lineTo(10, -11); c.lineTo(0, -5); c.lineTo(-10, -11); c.closePath(); c.stroke(); c.fill();
  c.restore();
  c.font = '600 12px system-ui, sans-serif'; c.fillStyle = '#fff'; c.fillText('Sinä', px, py - 20);
}

function bigZoom(f, cx = innerWidth / 2, cy = innerHeight / 2) {
  const ns = clamp(big.s * f, bigFitS * 0.7, bigFitS * 12);
  // Pidä kohdistuskohta paikallaan
  const wx = (cx - innerWidth / 2) / big.s + big.vx, wn = big.vn - (cy - innerHeight / 2) / big.s;
  big.s = ns;
  big.vx = wx - (cx - innerWidth / 2) / ns; big.vn = wn + (cy - innerHeight / 2) / ns;
  drawBig();
}
{
  const ptrs = new Map();
  let startT = 0, moved = 0, pinch = 0;
  bigCv.addEventListener('pointerdown', (e) => {
    bigCv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { startT = performance.now(); moved = 0; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  bigCv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { big.vx -= dx / big.s; big.vn += dy / big.s; moved += Math.abs(dx) + Math.abs(dy); drawBig(); }
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) bigZoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d; moved += 99;
    }
  });
  const up = (e) => {
    const wasSingle = ptrs.size === 1;
    ptrs.delete(e.pointerId); pinch = 0;
    if (wasSingle && moved < 8 && performance.now() - startT < 400) bigTap(e.clientX, e.clientY);
  };
  bigCv.addEventListener('pointerup', up);
  bigCv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); pinch = 0; });
  bigCv.addEventListener('wheel', (e) => { e.preventDefault(); bigZoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
}
function bigTap(sx, sy) {
  let best = null, bd = 24;
  for (const p of pois) { const [x, y] = toScr(p.x, p.n); const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = p; } }
  if (!best) return;
  openMenu(() => ({
    title: `${best.emoji} ${best.name}`,
    sub: best.type === 'landmark' ? 'Maamerkki' : best.type === 'kiosk' ? 'Pysähdyspaikka' : best.type === 'stable' || best.type === 'homestable' ? 'Talli' : 'Koti',
    items: [
      { label: '🧭 Pikamatka tänne', run: () => { closeBigMap(); teleport(best.x, best.n, best.name); } },
      { label: 'Sulje', run: () => closeMenu() },
    ],
  }));
}
$('#bmPlus').addEventListener('click', () => bigZoom(1.5));
$('#bmMinus').addEventListener('click', () => bigZoom(1 / 1.5));
$('#bmMe').addEventListener('click', () => { big.vx = player.x; big.vn = player.n; if (big.s < bigFitS * 2.5) big.s = bigFitS * 2.5; drawBig(); });
$('#bmClose').addEventListener('click', closeBigMap);
$('#mini').addEventListener('click', openBigMap);
addEventListener('resize', () => { if (big.open) { bigResize(); drawBig(); } });

// ---------- Käynnistys ----------
function beginGame() {
  started = true;
  rebuildHorse();
  let sx, sn;
  if (S.home) { sx = S.home.sx; sn = S.home.sn; }
  else { const st = pois.find((p) => p.type === 'stable'); sx = st ? st.x : 0; sn = st ? st.n : 0; }
  const f = world.findFree(sx + 8, sn, 80, 2) || { x: sx, n: sn };
  player.x = f.x; player.n = f.n; player.h = Math.PI;
  camera.position.set(player.x, 6, -player.n + 10);
  ['#hud', '#mini', '#clock', '#help'].forEach((s) => { $(s).hidden = false; });
  refreshHud();
  if (!S.home) setTimeout(() => toast('Vinkki: paina H, niin saat oman kodin ja kotitallin'), 3000);
}

let last = performance.now(), saveT = 0, hudT = 0, netT = 5;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started) {
    updatePlayer(dt); updateCamera(dt); updatePois(); updateFriends(dt); updateRemote(dt);
    hudT += dt; saveT += dt;
    if (hudT > 0.25) { hudT = 0; refreshHud(); drawMini(); drawFriendsHud(); if (big.open) drawBig(); if (menuLive && menuBuild) renderMenu(); }
    netT += dt; if (netT > 6) { netT = 0; netTick(); }
    if (saveT > 8) { saveT = 0; save(); }
    if (!(updatePois.warned) && Math.min(...Object.values(S.stats)) < 15) { updatePois.warned = true; toast(`${S.name} tarvitsee hoitoa — käy tallilla`); setTimeout(() => { updatePois.warned = false; }, 60000); }
  }
  renderer.render(scene, camera);
}

(async function init() {
  const status = (t) => { $('#status').textContent = t; };
  try {
    data = await loadData(status, { forceDemo: params.has('demo') });
    if (!data.demo || params.has('elev')) { status('Ladataan korkeusmallia…'); data.elev = await loadElevation(); }
    status(`Rakennetaan maailmaa (${data.buildings.length} rakennusta)…`);
    await new Promise((r) => setTimeout(r, 30));
    world = buildWorld(scene, data);
    placePois(); placeShoes(); placeHome();
    updateLighting(); applyShadows(); setInterval(updateLighting, 60000);
    $('#loading').style.display = 'none';
    requestAnimationFrame(loop);
    if (S.started) beginGame(); else startMenu();
    window.__game = { get courses() { return courses; }, player, S, world, pois, shoes, remote, net, netTick, get friends() { return friends; }, scene, camera, renderer, keys };
  } catch (e) {
    console.error(e);
    status('Virhe: ' + e.message);
  }
})();

// Android/selaimen Takaisin-nappi ei saa sulkea peliä: se sulkee ensin kartan tai valikon, muuten vain muistuttaa.
(() => {
  history.pushState({ game: 1 }, '');
  let lastBack = 0;
  addEventListener('popstate', () => {
    history.pushState({ game: 1 }, '');
    if (big.open) { closeBigMap(); return; }
    if (modal.classList.contains('open') && S.started) { closeMenu(); return; }
    const now = Date.now();
    if (now - lastBack > 2500) { toast('Takaisin ei sulje peliä – sulje välilehti jos haluat poistua'); lastBack = now; }
  });
})();
