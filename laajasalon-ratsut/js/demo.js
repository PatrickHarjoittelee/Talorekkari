// Demoalue: tuottaa Overpass-muotoista dataa, kun oikeaa karttadataa ei saada haettua
// (esim. ei verkkoyhteyttä). Käytetään myös jäsentimen testaukseen.
import { unproject } from './geo.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDemo() {
  const r = rng(7);
  let id = 1;
  const way = (pts, tags) => ({
    type: 'way', id: id++, tags,
    geometry: pts.map(([x, n]) => { const g = unproject(x, n); return { lat: g.lat, lon: g.lon }; }),
  });
  const node = (x, n, tags) => { const g = unproject(x, n); return { type: 'node', id: id++, lat: g.lat, lon: g.lon, tags }; };

  const RX = 1250, RN = 1650;
  const inside = (x, n) => (x / RX) ** 2 + (n / RN) ** 2 < 0.82;

  // Saari: rantaviiva vastapäivään
  const coast = [];
  for (let i = 0; i <= 140; i++) {
    const a = (i / 140) * Math.PI * 2;
    const wob = 1 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11 + 1);
    coast.push([Math.cos(a) * RX * wob, Math.sin(a) * RN * wob]);
  }
  coast[coast.length - 1] = coast[0];
  const coastWay = way(coast, { natural: 'coastline' });

  const els = [];
  // Katuverkko
  const roads = [];
  for (let gx = -1100; gx <= 1100; gx += 180) {
    const line = [];
    for (let n = -1600; n <= 1600; n += 40) if (inside(gx, n)) line.push([gx, n]);
    if (line.length > 1) { roads.push(line); els.push(way(line, { highway: gx % 360 === 0 ? 'tertiary' : 'residential' })); }
  }
  for (let gn = -1500; gn <= 1500; gn += 200) {
    const line = [];
    for (let x = -1200; x <= 1200; x += 40) if (inside(x, gn)) line.push([x, gn]);
    if (line.length > 1) { roads.push(line); els.push(way(line, { highway: 'residential' })); }
  }
  // Pururata ja polku
  els.push(way([[-900, -700], [-600, -500], [-300, -560], [0, -300], [200, -100]], { highway: 'path' }));
  els.push(way([[300, 900], [500, 700], [700, 500], [900, 520]], { highway: 'cycleway' }));

  // Metsä, puisto ja lampi
  const blob = (cx, cn, rx, rn) => Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2; const k = 0.85 + r() * 0.3;
    return [cx + Math.cos(a) * rx * k, cn + Math.sin(a) * rn * k];
  });
  const woodA = blob(-550, 450, 260, 330); woodA.push(woodA[0]);
  const woodB = blob(520, -800, 300, 240); woodB.push(woodB[0]);
  const park = blob(80, 150, 150, 120); park.push(park[0]);
  const pond = blob(-120, -950, 70, 50); pond.push(pond[0]);
  els.push(way(woodA, { natural: 'wood' }), way(woodB, { landuse: 'forest' }), way(park, { leisure: 'park' }), way(pond, { natural: 'water' }));

  // Rakennukset katujen varsille
  for (const line of roads) {
    for (let i = 1; i < line.length - 1; i += 2) {
      for (const side of [-1, 1]) {
        if (r() < 0.35) continue;
        const [px, pn] = line[i];
        const horiz = Math.abs(line[i + 1][0] - px) > Math.abs(line[i + 1][1] - pn);
        const off = 16 + r() * 8;
        const cx = horiz ? px : px + side * off;
        const cn = horiz ? pn + side * off : pn;
        if (!inside(cx, cn)) continue;
        const w = 9 + r() * 10, d = 8 + r() * 8;
        if ([woodA, woodB, pond].some((poly) => Math.hypot(cx - poly[0][0], cn - poly[0][1]) < 220)) continue;
        const pts = [[cx - w / 2, cn - d / 2], [cx + w / 2, cn - d / 2], [cx + w / 2, cn + d / 2], [cx - w / 2, cn + d / 2], [cx - w / 2, cn - d / 2]];
        els.push(way(pts, { building: r() < 0.5 ? 'house' : 'apartments', 'building:levels': String(1 + Math.floor(r() * 4)) }));
      }
    }
  }

  // Puita ja katulamppuja katujen varsille, asuinalue ja pensaikko
  for (const line of roads) {
    for (let i = 0; i < line.length; i += 2) {
      const [px, pn] = line[i];
      if (r() < 0.5) els.push(node(px + 7 + r() * 3, pn + 6 + r() * 3, { natural: 'tree' }));
      if (r() < 0.25) els.push(node(px - 6, pn - 5, { highway: 'street_lamp' }));
    }
  }
  const resid = blob(-100, 300, 700, 600); resid.push(resid[0]);
  els.push(way(resid, { landuse: 'residential' }));
  const scrub = blob(800, 600, 160, 120); scrub.push(scrub[0]);
  els.push(way(scrub, { natural: 'scrub' }));

  // Kioskit ja talli
  els.push(node(150, 400, { shop: 'kiosk', name: 'Demokioski Keskusta' }));
  els.push(node(-380, -200, { amenity: 'cafe', name: 'Demokahvila Ranta' }));
  els.push(node(600, 200, { shop: 'convenience', name: 'Demomarket' }));
  els.push(node(-200, 700, { amenity: 'stables', name: 'Demotalli' }));
  els.push(node(250, 100, { amenity: 'school', name: 'Demokoulu' }));
  els.push(node(-600, 150, { amenity: 'place_of_worship', religion: 'christian', name: 'Demokirkko' }));
  els.push(node(50, -300, { shop: 'mall', name: 'Demokauppakeskus' }));
  els.push(node(-1050, -300, { leisure: 'marina', name: 'Demovenesatama' }));
  els.push(node(900, -400, { leisure: 'bathing_place', name: 'Demouimaranta' }));
  els.push(node(-450, -650, { amenity: 'restaurant', cuisine: 'pizza', name: 'Demopizzeria' }));

  return { main: { elements: els }, coast: { elements: [coastWay] } };
}
