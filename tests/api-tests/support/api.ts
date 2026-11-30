import { APIRequestContext, APIResponse, expect } from '@playwright/test';

export interface Truck {
  id: number;
  applicant: string | null;
  facilityType: string | null;
  status: string | null;
  foodItems: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
}

const BASE = '/api/MobileFoodTrucks';

type Params = Record<string, string | number>;

export class FoodTrucksApi {
  constructor(private readonly request: APIRequestContext) {}

  searchByName(params: Params = {}): Promise<APIResponse> {
    return this.request.get(`${BASE}/searchByName`, { params });
  }

  searchByStreet(params: Params = {}): Promise<APIResponse> {
    return this.request.get(`${BASE}/searchByStreet`, { params });
  }

  nearest(params: Params = {}): Promise<APIResponse> {
    return this.request.get(`${BASE}/nearestFoodTrucks`, { params });
  }
}

/** Asserts a 200 JSON list and returns it as trucks. On failure the message shows the response body. */
export async function trucksFrom(response: APIResponse): Promise<Truck[]> {
  expect(response.status(), await response.text()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');
  const body = await response.json();
  expect(Array.isArray(body), 'response body should be a list').toBe(true);
  return body as Truck[];
}

/** Real distance in km between two points on Earth (haversine formula). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Runtime check that a truck has every field with the right type. Returns a list of problems. */
export function schemaErrors(truck: Record<string, unknown>): string[] {
  const expected: Record<string, string[]> = {
    id: ['number'],
    applicant: ['string', 'null'],
    facilityType: ['string', 'null'],
    status: ['string', 'null'],
    foodItems: ['string', 'null'],
    address: ['string', 'null'],
    latitude: ['number'],
    longitude: ['number'],
  };
  const errors: string[] = [];
  for (const [field, types] of Object.entries(expected)) {
    const actual = truck[field] === null ? 'null' : typeof truck[field];
    if (!(field in truck)) errors.push(`${field}: missing`);
    else if (!types.includes(actual)) errors.push(`${field}: expected ${types.join(' or ')}, got ${actual}`);
  }
  const extra = Object.keys(truck).filter((k) => !(k in expected));
  if (extra.length) errors.push(`unexpected fields: ${extra.join(', ')}`);
  return errors;
}
