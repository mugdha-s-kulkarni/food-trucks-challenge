import * as fs from 'fs';
import * as path from 'path';
import { distanceKm } from './api';

/** One row of the app's real CSV, with the columns the tests need. */
export interface CsvTruck {
  Applicant: string;
  Address: string;
  Status: string;
  FacilityType: string;
  FoodItems: string;
  Latitude: number;
  Longitude: number;
}

const REAL_CSV = path.resolve(__dirname, '../../../api/csv/Mobile_Food_Facility_Permit.csv');

/** Splits CSV text into rows of fields. Handles quoted fields that contain commas or quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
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
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

let cache: CsvTruck[] | undefined;

/** Reads the real CSV once and returns every permit. */
export function realTrucks(): CsvTruck[] {
  if (cache) return cache;
  const [header, ...rows] = parseCsv(fs.readFileSync(REAL_CSV, 'utf8').replace(/^﻿/, ''));
  const col = (name: string) => header.indexOf(name);
  cache = rows.map((r) => ({
    Applicant: r[col('Applicant')],
    Address: r[col('Address')],
    Status: r[col('Status')],
    FacilityType: r[col('FacilityType')],
    FoodItems: r[col('FoodItems')],
    Latitude: Number(r[col('Latitude')]),
    Longitude: Number(r[col('Longitude')]),
  }));
  return cache;
}

/** The correct answer: the nearest trucks by real distance, ignoring rows with no location. */
export function trueNearest(lat: number, lon: number, status = 'APPROVED', take = 5): CsvTruck[] {
  return realTrucks()
    .filter((t) => t.Status === status && !(t.Latitude === 0 && t.Longitude === 0))
    .sort((a, b) => distanceKm(lat, lon, a.Latitude, a.Longitude) - distanceKm(lat, lon, b.Latitude, b.Longitude))
    .slice(0, take);
}
