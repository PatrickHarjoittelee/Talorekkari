// Koordinaatit, OpenStreetMap-datan haku (Overpass) ja jäsennys pelin käyttämään muotoon.
// Kaikki pelin mitat ovat metrejä: x = itä, n = pohjoinen (maailmassa z = -n).

export const ORIGIN = { lat: 60.1695, lon: 25.0515 };
const M_LAT = 110574;
const M_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

export const project = (lat, lon) => ({ x: (lon - ORIGIN.lon) * M_LON, n: (lat - ORIGIN.lat) * M_LAT });
export const unproject = (x, n) => ({ lat: ORIGIN.lat + n / M_LAT, lon: ORIGIN.lon + x / M_LON });

// Pelialue (Laajasalon pääosa) ja suurempi alue rantaviivan hakuun.
export const BBOX = { s: 60.145, w: 25.010, n: 60.195, e: 25.095 };
export const COAST_BBOX = { s: 60.130, w: 24.990, n: 60.210, e: 25.115 };

const _a = project(BBOX.s, BBOX.w);
const _b = project(BBOX.n, BBOX.e);
export const WORLD = { minX: _a.x, maxX: _b.x, minN: _a.n, maxN: _b.n };

export function pip(x, n, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (yi > n !== yj > n && x < ((xj - xi) * (n - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Etumerkillinen ala: positiivinen = vastapäivään (CCW), kun n osoittaa ylös.
export function area(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return s / 2;
}

export function centroid(poly) {
  let x = 0, n = 0;
  for (const p of poly) { x += p[0]; n += p[1]; }
  return { x: x / poly.length, n: n / poly.length };
}

const bb = (b) => `${b.s},${b.w},${b.n},${b.e}`;

const HIGHWAYS =
  'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|footway|path|track|cycleway|bridleway';

export function mainQuery() {
  const b = bb(BBOX);
  return `[out:json][timeout:90];
(
  way["building"](${b});
  way["highway"~"^(${HIGHWAYS})$"](${b});
  way["natural"~"^(water|wood|scrub|grassland|heath|wetland|bare_rock)$"](${b});
  way["landuse"~"^(forest|grass|meadow|recreation_ground|village_green|cemetery|residential|industrial|commercial|retail|farmland|allotments|brownfield|construction)$"](${b});
  node["natural"="tree"](${b});
  node["highway"="street_lamp"](${b});
  way["leisure"~"^(park|garden|nature_reserve|pitch|playground|common)$"](${b});
  nwr["amenity"~"^(stables|cafe|ice_cream|fast_food|school|place_of_worship|library)$"](${b});
  nwr["shop"~"^(kiosk|convenience|supermarket|mall)$"](${b});
  nwr["leisure"~"^(horse_riding|marina|bathing_place|beach_resort)$"](${b});
  nwr["natural"="beach"](${b});
  nwr["amenity"="restaurant"]["cuisine"~"pizza|burger|kebab"](${b});
  nwr["name"~"Poikkilaakso|Tullisaar|Jollas|urheilupuisto",i][~"^(leisure|landuse|natural)$"~"."](${b});
);
out geom;`;
}

export function coastQuery() {
  return `[out:json][timeout:60];
way["natural"="coastline"](${bb(COAST_BBOX)});
out geom;`;
}

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export async function overpass(query) {
  let lastErr;
  for (const ep of ENDPOINTS) {
    try {
      const r = await fetch(ep, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(100000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Overpass ei vastaa');
}

const r1 = (v) => Math.round(v * 10) / 10;
const toLocal = (geometry) => geometry.map((g) => { const p = project(g.lat, g.lon); return [r1(p.x), r1(p.n)]; });
const closeOpen = (pts) => {
  if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  return pts;
};

const ROAD_KIND = {
  motorway: 'main', trunk: 'main', primary: 'main', secondary: 'main',
  tertiary: 'road', unclassified: 'road', residential: 'road', living_street: 'road',
  service: 'minor', pedestrian: 'path', footway: 'path', path: 'path', track: 'path', cycleway: 'path', bridleway: 'path',
};
const ROAD_W = { main: 9, road: 6.5, minor: 4.5, path: 2.4 };

function buildingHeight(t, id) {
  const h = parseFloat(t.height);
  if (h > 0) return Math.min(h, 70);
  const lv = parseFloat(t['building:levels']);
  if (lv > 0) return Math.min(lv * 3.1 + 0.8, 70);
  if (['shed', 'garage', 'garages', 'carport', 'roof', 'hut', 'stable'].includes(t.building)) return 3;
  return 5.5 + ((Math.abs(id) % 5) * 0.9);
}

const GREEN_LEISURE = new Set(['park', 'garden', 'nature_reserve', 'pitch', 'playground', 'common']);

function landmarkOf(t) {
  if (t.amenity === 'school') return 'school';
  if (t.amenity === 'place_of_worship' && (!t.religion || t.religion === 'christian')) return 'church';
  if (t.shop === 'mall') return 'mall';
  if (t.leisure === 'marina') return 'marina';
  if (t.natural === 'beach' || t.leisure === 'bathing_place' || t.leisure === 'beach_resort') return 'beach';
  if (t.amenity === 'library') return 'library';
  return null;
}

// Yhdistää rantaviivan pätkät renkaiksi (OSM: maa on rantaviivan vasemmalla puolella).
function stitchCoast(ways) {
  const key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);
  const byStart = new Map();
  ways.forEach((w, i) => { const k = key(w[0]); if (!byStart.has(k)) byStart.set(k, []); byStart.get(k).push(i); });
  const used = new Set();
  const rings = [];
  for (let i = 0; i < ways.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    let chain = ways[i].slice();
    for (;;) {
      if (chain.length > 3 && key(chain[0]) === key(chain[chain.length - 1])) { rings.push(chain); break; }
      const nexts = (byStart.get(key(chain[chain.length - 1])) || []).filter((j) => !used.has(j));
      if (!nexts.length) break;
      used.add(nexts[0]);
      chain = chain.concat(ways[nexts[0]].slice(1));
    }
  }
  return rings;
}

function simplify(ring, minDist = 2.5) {
  const out = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const p = out[out.length - 1];
    if (Math.hypot(ring[i][0] - p[0], ring[i][1] - p[1]) >= minDist) out.push(ring[i]);
  }
  return out;
}

const PLACE_RE = /poikkilaakso|tullisaar|jollas|urheilupuisto/i;

export function parse(main, coastJson) {
  const out = { v: 4, trees: [], lamps: [], landmarks: [], buildings: [], roads: [], water: [], wood: [], green: [], kiosks: [], stables: [], places: [], land: [], demo: false };

  for (const el of main.elements || []) {
    const t = el.tags || {};
    if (el.type === 'node') {
      if (t.natural === 'tree') { const q = project(el.lat, el.lon); out.trees.push([r1(q.x), r1(q.n)]); continue; }
      if (t.highway === 'street_lamp') { const q = project(el.lat, el.lon); out.lamps.push([r1(q.x), r1(q.n)]); continue; }
    }
    let poly = null;
    if (el.type === 'way' && el.geometry) poly = toLocal(el.geometry);

    if (t.name && PLACE_RE.test(t.name) && (t.leisure || t.landuse || t.natural)) {
      let bx = null;
      if (poly && poly.length > 2) {
        const xs = poly.map((q) => q[0]), ns = poly.map((q) => q[1]);
        bx = [Math.min(...xs), Math.min(...ns), Math.max(...xs), Math.max(...ns)];
      } else if (el.type === 'relation' && el.bounds) {
        const a0 = project(el.bounds.minlat, el.bounds.minlon), a1 = project(el.bounds.maxlat, el.bounds.maxlon);
        bx = [a0.x, a0.n, a1.x, a1.n];
      } else if (el.type === 'node') {
        const q = project(el.lat, el.lon); bx = [q.x - 30, q.n - 30, q.x + 30, q.n + 30];
      }
      if (bx) out.places.push({ name: t.name, kind: t.leisure || t.landuse || t.natural, cx: r1((bx[0] + bx[2]) / 2), cn: r1((bx[1] + bx[3]) / 2), w: r1(bx[2] - bx[0]), h: r1(bx[3] - bx[1]) });
    }
    const isKiosk = t.shop === 'kiosk' || t.shop === 'convenience' || t.shop === 'supermarket' || ['cafe', 'ice_cream', 'fast_food', 'restaurant'].includes(t.amenity);
    const lmCat = landmarkOf(t);
    if (lmCat) {
      let pos = null;
      if (el.type === 'node') pos = project(el.lat, el.lon);
      else if (poly) pos = centroid(poly);
      if (pos) out.landmarks.push({ cat: lmCat, x: r1(pos.x), n: r1(pos.n), name: t.name || null });
    }
    const isStable = t.amenity === 'stables' || t.leisure === 'horse_riding' || t.building === 'stable';
    if (isKiosk || isStable) {
      let pos = null;
      if (el.type === 'node') pos = project(el.lat, el.lon);
      else if (poly) pos = centroid(poly);
      if (pos) (isStable ? out.stables : out.kiosks).push({ x: r1(pos.x), n: r1(pos.n ?? pos.n), name: t.name || null, kind: /pizz/i.test((t.cuisine || '') + ' ' + (t.name || '')) ? 'pizza' : t.shop || t.amenity || t.leisure });
    }
    if (!poly || poly.length < 2) continue;

    if (t.building) {
      closeOpen(poly);
      if (poly.length >= 3) out.buildings.push({ pts: poly, h: buildingHeight(t, el.id || 0), id: el.id || 0 });
    } else if (t.highway && ROAD_KIND[t.highway]) {
      if (t.tunnel === 'yes' || t.indoor === 'yes') continue;
      const kind = ROAD_KIND[t.highway];
      out.roads.push({ pts: poly, kind, w: ROAD_W[kind] });
    } else if (t.natural === 'water') {
      closeOpen(poly); if (poly.length >= 3) out.water.push(poly);
    } else if (t.natural === 'wood' || t.landuse === 'forest') {
      closeOpen(poly); if (poly.length >= 3) out.wood.push(poly);
    } else if (['scrub', 'grassland', 'heath', 'wetland', 'bare_rock'].includes(t.natural)) {
      closeOpen(poly); if (poly.length >= 3) out.green.push({ pts: poly, kind: t.natural });
    } else if (t.natural === 'beach') {
      closeOpen(poly); if (poly.length >= 3) out.green.push({ pts: poly, kind: 'beach' });
    } else if (GREEN_LEISURE.has(t.leisure) || (t.landuse && !t.leisure)) {
      closeOpen(poly);
      if (poly.length >= 3) out.green.push({ pts: poly, kind: t.leisure || t.landuse });
    }
  }

  const LIM = { school: 8, church: 6, mall: 3, marina: 6, beach: 8, library: 3 };
  const kept = [];
  for (const l of out.landmarks) {
    if (kept.filter((k) => k.cat === l.cat).length >= LIM[l.cat]) continue;
    if (kept.some((k) => k.cat === l.cat && Math.hypot(k.x - l.x, k.n - l.n) < 90)) continue;
    kept.push(l);
  }
  out.landmarks = kept;
  out.trees = out.trees.slice(0, 9000);
  out.lamps = out.lamps.slice(0, 3500);

  const coastWays = ((coastJson && coastJson.elements) || [])
    .filter((e) => e.type === 'way' && e.geometry && e.geometry.length > 1)
    .map((e) => e.geometry.map((g) => [g.lat, g.lon]));
  out.land = stitchCoast(coastWays)
    .map((r) => simplify(r.map(([la, lo]) => { const p = project(la, lo); return [r1(p.x), r1(p.n)]; })))
    .filter((r) => r.length > 8 && area(r) > 0);
  return out;
}

const CACHE_MS = 7 * 24 * 3600 * 1000;
const DATA_V = 4;

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('laajasalon-ratsut', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function readCache() {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction('kv').objectStore('kv').get('osm-v4');
      q.onsuccess = () => { const c = q.result; res(c && Date.now() - c.t < CACHE_MS && c.data && c.data.v === DATA_V ? c.data : null); };
      q.onerror = () => res(null);
    });
  } catch { return null; }
}
async function writeCache(data) {
  try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').put({ t: Date.now(), data }, 'osm-v4'); } catch { /* ei haittaa */ }
}
// Valmiiksi haettu data (tools/fetch-osm.mjs) latautuu samasta osoitteesta ilman Overpassia.
async function readStatic() {
  try {
    const r = await fetch('./data/laajasalo.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const d = await r.json();
    return d && d.v === DATA_V ? d : null;
  } catch { return null; }
}

export async function loadData(setStatus, { forceDemo = false } = {}) {
  if (!forceDemo) {
    const cached = await readCache();
    if (cached) { setStatus('Kartta ladattu välimuistista'); return cached; }
    const baked = await readStatic();
    if (baked) { setStatus('Kartta ladattu'); writeCache(baked); return baked; }
    setStatus('Haetaan Laajasalon karttadataa OpenStreetMapista…');
    try {
      const [m, c] = await Promise.all([overpass(mainQuery()), overpass(coastQuery())]);
      const data = parse(m, c);
      if (data.buildings.length + data.roads.length < 20) throw new Error('Liian vähän dataa');
      writeCache(data);
      return data;
    } catch (e) {
      console.warn('Karttadatan haku epäonnistui:', e);
      setStatus('Karttadataa ei saatu — käytetään demoaluetta');
    }
  }
  const { makeDemo } = await import('./demo.js');
  const { main, coast } = makeDemo();
  const data = parse(main, coast);
  data.demo = true;
  return data;
}
