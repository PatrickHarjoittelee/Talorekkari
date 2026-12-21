// Hakee Laajasalon OpenStreetMap-datan ja tallentaa sen tiedostoon data/laajasalo.json.
// Käyttö (Node 22+, tarvitsee verkkoyhteyden):  node tools/fetch-osm.mjs
// Jos ympäristö käyttää välityspalvelinta: NODE_USE_ENV_PROXY=1 node tools/fetch-osm.mjs
// Peli lataa tämän tiedoston ensisijaisesti, jolloin selaimen ei tarvitse kutsua Overpassia.
import { writeFile, mkdir } from 'node:fs/promises';
import { mainQuery, coastQuery, overpass, parse } from '../js/geo.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(name, query, tries = 6) {
  for (let i = 1; i <= tries; i++) {
    try {
      const j = await overpass(query);
      console.log(`${name}: ok (${(j.elements || []).length} elementtiä)`);
      return j;
    } catch (e) {
      console.log(`${name}: yritys ${i}/${tries} epäonnistui (${e.message}), odotetaan…`);
      await sleep(Math.min(90000, 15000 * i));
    }
  }
  throw new Error(`${name}: haku epäonnistui`);
}

// Peräkkäin, jotta Overpass ei rajoita (HTTP 429)
const coast = await withRetry('rantaviiva', coastQuery());
await sleep(5000);
const main = await withRetry('pääkysely', mainQuery());

const data = parse(main, coast);
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/laajasalo.json', import.meta.url), JSON.stringify(data));
console.log(`Tallennettu: ${data.buildings.length} rakennusta, ${data.roads.length} tietä, ${data.trees.length} puuta, ${data.lamps.length} lamppua, ${data.landmarks.length} maamerkkiä, ${data.kiosks.length} kioskia/kauppaa, ${data.stables.length} tallia, ${data.land.length} rantarengasta`);
