import { test, expect } from '@playwright/test';
import { FoodTrucksApi, trucksFrom, distanceKm } from '../../support/api';

// Reference point the designed data is built around, and a second point for the distance-accuracy pair.
const REF = { latitude: 37.7749, longitude: -122.4194 };
const GEO = { latitude: 37.7, longitude: -122.5 };

test.describe('nearestFoodTrucks', () => {
  test('returns the 5 nearest approved trucks, nearest first @smoke', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(REF));

    expect(trucks.map((t) => t.applicant)).toEqual(
      ['Taco Loco', 'Curry Up Now', 'Burger Barn', 'Pizza Planet Cart', 'Sushi Roll'],
    );
  });

  test('closer trucks that are not approved are excluded', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(REF));

    for (const truck of trucks) expect(truck.status).toBe('APPROVED');
  });

  test('results are capped at 5', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(REF));

    expect(trucks).toHaveLength(5);
    expect(trucks.map((t) => t.applicant)).not.toContain('Far Away Falafel');
  });

  test('results are sorted by increasing real distance', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(REF));

    const distances = trucks.map((t) => distanceKm(REF.latitude, REF.longitude, t.latitude, t.longitude));
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  for (const [status, count] of [['EXPIRED', 2], ['REQUESTED', 1], ['SUSPEND', 1]] as const) {
    test(`status ${status} returns only ${count} ${status} truck(s)`, async ({ request }) => {
      const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest({ ...REF, status }));

      expect(trucks).toHaveLength(count);
      for (const truck of trucks) expect(truck.status).toBe(status);
    });
  }

  test('unknown status returns an empty list', async ({ request }) => {
    expect(await trucksFrom(await new FoodTrucksApi(request).nearest({ ...REF, status: 'NOT_A_STATUS' }))).toEqual([]);
  });

  test('non-numeric latitude is rejected with 400', async ({ request }) => {
    const response = await new FoodTrucksApi(request).nearest({ latitude: 'abc', longitude: -122.4 });

    expect(response.status()).toBe(400);
  });

  test('non-numeric longitude is rejected with 400', async ({ request }) => {
    const response = await new FoodTrucksApi(request).nearest({ latitude: 37.7749, longitude: 'abc' });

    expect(response.status()).toBe(400);
  });

  test('default status gives the same result as explicit APPROVED', async ({ request }) => {
    const api = new FoodTrucksApi(request);

    const byDefault = await trucksFrom(await api.nearest(REF));
    const explicit = await trucksFrom(await api.nearest({ ...REF, status: 'APPROVED' }));

    expect(byDefault).toEqual(explicit);
  });

  test('a truck at exactly the requested point comes first', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest({ latitude: 37.7759, longitude: -122.4194 }));

    expect(trucks[0]).toMatchObject({ applicant: 'Taco Loco', address: '100 MARKET ST', status: 'APPROVED' });
  });

  for (const [missing, params] of [['latitude', { longitude: -122.4194 }], ['longitude', { latitude: 37.7749 }]] as const) {
    test(`missing ${missing} alone is rejected with 400 @known-bug`, async ({ request }) => {
      // BUG-001: the missing coordinate silently defaults to 0.
      expect((await new FoodTrucksApi(request).nearest(params)).status()).toBe(400);
    });
  }

  test('missing coordinates are rejected with 400 @known-bug', async ({ request }) => {
    // BUG-001: latitude/longitude silently default to 0, so the API answers "nearest to (0, 0)".
    expect((await new FoodTrucksApi(request).nearest()).status()).toBe(400);
  });

  for (const [latitude, longitude] of [[200, -122.4], [-91, -122.4], [37.7, 181], [37.7, -500]]) {
    test(`out-of-range coordinates (${latitude}, ${longitude}) are rejected with 400 @known-bug`, async ({ request }) => {
      // BUG-003: no range validation.
      expect((await new FoodTrucksApi(request).nearest({ latitude, longitude })).status()).toBe(400);
    });
  }

  test('ranking uses real distance, not raw degrees @known-bug', async ({ request }) => {
    // BUG-002: East Empanadas is ~1.01 km away, North Nachos ~1.11 km. Flat degree math ranks North first.
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(GEO));

    expect(trucks.slice(0, 2).map((t) => t.applicant)).toEqual(['East Empanadas', 'North Nachos']);
  });

  test('trucks with no location are never returned @known-bug', async ({ request }) => {
    // BUG-006: rows stored as (0, 0) are ranked as real places.
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest({ latitude: 0.1, longitude: 0.1 }));

    expect(trucks.filter((t) => t.latitude === 0 && t.longitude === 0)).toEqual([]);
  });

  test('lowercase status should match @known-bug', async ({ request }) => {
    // BUG-004
    expect(await trucksFrom(await new FoodTrucksApi(request).nearest({ ...REF, status: 'approved' }))).toHaveLength(5);
  });
});
