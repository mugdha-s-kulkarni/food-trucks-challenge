// Measures how often the API's "nearest" logic disagrees with real distance (BUG-002).
// Run from tests/api-tests:  node scripts/compare-nearest.mjs
// It reproduces the API's math (flat degrees) and compares it with haversine distance,
// on a grid of points across San Francisco, using the app's real CSV.
import { readFileSync } from 'fs';

const text = readFileSync(new URL('../../../api/csv/Mobile_Food_Facility_Permit.csv', import.meta.url), 'utf8').replace(/^﻿/, '');

// Minimal CSV parser (fields can contain quoted commas).
const rows = [];
let row = [], field = '', inQuotes = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (inQuotes) {
    if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
    else if (c === '"') inQuotes = false;
    else field += c;
  } else if (c === '"') inQuotes = true;
  else if (c === ',') { row.push(field); field = ''; }
  else if (c === '\n' || c === '\r') {
    if (c === '\r' && text[i + 1] === '\n') i++;
    row.push(field); field = '';
    if (row.some((f) => f !== '')) rows.push(row);
    row = [];
  } else field += c;
}
const [header, ...data] = rows;
const col = (n) => header.indexOf(n);
const approved = data
  .filter((r) => r[col('Status')] === 'APPROVED')
  .map((r, i) => ({ id: i, lat: Number(r[col('Latitude')]), lon: Number(r[col('Longitude')]) }));

const rad = (d) => (d * Math.PI) / 180;
const haversine = (a, b, c, d) => {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
};
const flat = (a, b, c, d) => (c - a) ** 2 + (d - b) ** 2; // what the API does

let points = 0, wrongOrder = 0, wrongSet = 0;
for (let i = 0; i <= 40; i++) {
  for (let j = 0; j <= 40; j++) {
    const lat = 37.71 + i * 0.003;
    const lon = -122.51 + j * 0.0035;
    const api = [...approved].sort((p, q) => flat(lat, lon, p.lat, p.lon) - flat(lat, lon, q.lat, q.lon)).slice(0, 5).map((t) => t.id);
    const truth = [...approved].sort((p, q) => haversine(lat, lon, p.lat, p.lon) - haversine(lat, lon, q.lat, q.lon)).slice(0, 5).map((t) => t.id);
    points++;
    if (api.join() !== truth.join()) wrongOrder++;
    if ([...api].sort().join() !== [...truth].sort().join()) wrongSet++;
  }
}
console.log(`Grid points checked: ${points}`);
console.log(`Wrong order of the 5 results: ${wrongOrder} (${Math.round((100 * wrongOrder) / points)}%)`);
console.log(`Different set of trucks:      ${wrongSet} (${Math.round((100 * wrongSet) / points)}%)`);
