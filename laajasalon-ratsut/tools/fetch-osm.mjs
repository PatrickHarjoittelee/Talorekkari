// Hakee Laajasalon OpenStreetMap-datan ja tallentaa sen tiedostoon data/laajasalo.json.
// Käyttö (Node 18+, tarvitsee verkkoyhteyden):  node tools/fetch-osm.mjs
// Peli lataa tämän tiedoston ensisijaisesti, jolloin selaimen ei tarvitse kutsua Overpassia.
import { writeFile, mkdir } from 'node:fs/promises';
import { mainQuery, coastQuery, overpass, parse } from '../js/geo.js';

const [m, c] = await Promise.all([overpass(mainQuery()), overpass(coastQuery())]);
const data = parse(m, c);
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/laajasalo.json', import.meta.url), JSON.stringify(data));
console.log(`Tallennettu: ${data.buildings.length} rakennusta, ${data.roads.length} tietä, ${data.trees.length} puuta, ${data.landmarks.length} maamerkkiä, ${data.land.length} rantarengasta`);
