import { test, expect } from '@playwright/test';
import { FoodTrucksApi, trucksFrom, Truck } from '../../support/api';
import { realTrucks, trueNearest, CsvTruck } from '../../support/oracle';

/** Compares API results with CSV rows field by field. Order is ignored; duplicates still count. */
function expectSameRecords(actual: Truck[], expected: CsvTruck[]): void {
  const fromApi = actual.map((t) => JSON.stringify({
    applicant: t.applicant, address: t.address, status: t.status, facilityType: t.facilityType,
    foodItems: t.foodItems, latitude: t.latitude, longitude: t.longitude,
  })).sort();
  const fromCsv = expected.map((t) => JSON.stringify({
    applicant: t.Applicant, address: t.Address, status: t.Status, facilityType: t.FacilityType,
    foodItems: t.FoodItems, latitude: t.Latitude, longitude: t.Longitude,
  })).sort();
  expect(fromApi).toEqual(fromCsv);
}

// The app here is loaded with the real CSV. The oracle reads the same CSV to compute the right answers.
const UNION_SQUARE = { latitude: 37.788, longitude: -122.4075 };
const SF = { minLat: 37.7, maxLat: 37.84, minLon: -122.53, maxLon: -122.35 };

test.describe('Real data', () => {
  test('name search returns exactly the matching permits from the CSV @smoke', async ({ request }) => {
    const expected = realTrucks().filter((t) => t.Applicant.toLowerCase().includes('brazuca'));

    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'brazuca' }));

    expectSameRecords(trucks, expected);
  });

  for (const status of ['APPROVED', 'EXPIRED', 'REQUESTED', 'SUSPEND']) {
    test(`name search with status ${status} matches the CSV`, async ({ request }) => {
      const expected = realTrucks().filter((t) => t.Applicant.toLowerCase().includes('catering') && t.Status === status);

      const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'catering', status }));

      expectSameRecords(trucks, expected);
    });
  }

  test('street search returns exactly the matching permits from the CSV', async ({ request }) => {
    const expected = realTrucks().filter((t) => t.Address.toLowerCase().includes('market st'));

    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street: 'market st' }));

    expectSameRecords(trucks, expected);
  });

  test('a known record is imported with every field intact', async ({ request }) => {
    const source = realTrucks().find((t) => t.Applicant === 'The Geez Freeze')!;

    const [truck] = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'The Geez Freeze' }));

    expect(truck).toMatchObject({
      applicant: source.Applicant,
      address: source.Address,
      status: source.Status,
      facilityType: source.FacilityType,
      foodItems: source.FoodItems,
      latitude: source.Latitude,
      longitude: source.Longitude,
    });
  });

  test('nearest from Union Square returns 5 approved trucks inside San Francisco @smoke', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(UNION_SQUARE));

    expect(trucks).toHaveLength(5);
    for (const t of trucks) {
      expect(t.status).toBe('APPROVED');
      expect(t.latitude).toBeGreaterThanOrEqual(SF.minLat);
      expect(t.latitude).toBeLessThanOrEqual(SF.maxLat);
      expect(t.longitude).toBeGreaterThanOrEqual(SF.minLon);
      expect(t.longitude).toBeLessThanOrEqual(SF.maxLon);
    }
  });

  test('nearest from Union Square matches the true nearest, in order @known-bug', async ({ request }) => {
    // BUG-002: right trucks, wrong order.
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(UNION_SQUARE));
    const expected = trueNearest(UNION_SQUARE.latitude, UNION_SQUARE.longitude);

    expect(trucks.map((t) => t.address)).toEqual(expected.map((t) => t.Address));
  });

  test('nearest from Dogpatch does not skip a closer truck @known-bug', async ({ request }) => {
    // BUG-002: the API skips a truck 426 m away and returns one 437 m away instead.
    const point = { latitude: 37.7577, longitude: -122.388 };
    const trucks = await trucksFrom(await new FoodTrucksApi(request).nearest(point));
    const expected = trueNearest(point.latitude, point.longitude);

    const key = (lat: number, lon: number) => `${lat},${lon}`;
    expect(trucks.map((t) => key(t.latitude, t.longitude)).sort())
      .toEqual(expected.map((t) => key(t.Latitude, t.Longitude)).sort());
  });
});
