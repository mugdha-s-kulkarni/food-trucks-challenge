import { test, expect } from '@playwright/test';
import { FoodTrucksApi, trucksFrom } from '../../support/api';

test.describe('searchByStreet', () => {
  test('street name returns every truck on that street @smoke', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street: 'MARKET' }));

    expect(trucks.map((t) => t.address).sort()).toEqual(
      ['100 MARKET ST', '150 MARKET ST', '200 MARKET ST', '700 MARKET ST', '800 MARKET ST'],
    );
  });

  test('street match ignores case', async ({ request }) => {
    expect(await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street: 'market st' }))).toHaveLength(5);
  });

  test('full address returns the single truck at that address', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street: '100 MARKET ST' }));

    expect(trucks.map((t) => t.applicant)).toEqual(['Taco Loco']);
  });

  test('no match returns an empty list', async ({ request }) => {
    expect(await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street: 'NOWHERE BLVD' }))).toEqual([]);
  });

  test('missing street is rejected with 400', async ({ request }) => {
    expect((await new FoodTrucksApi(request).searchByStreet()).status()).toBe(400);
  });

  for (const street of ['', ' ']) {
    test(`blank street ${JSON.stringify(street)} is rejected with 400`, async ({ request }) => {
      expect((await new FoodTrucksApi(request).searchByStreet({ street })).status()).toBe(400);
    });
  }

  for (const street of ["' OR 1=1 --", '%', '_']) {
    test(`injection and wildcard characters do not widen the search: ${street}`, async ({ request }) => {
      expect(await trucksFrom(await new FoodTrucksApi(request).searchByStreet({ street }))).toEqual([]);
    });
  }

  test('should be able to exclude inactive permits @known-bug', async ({ request }) => {
    // BUG-005: there is no status filter, so the status parameter is silently ignored.
    const trucks = await trucksFrom(
      await new FoodTrucksApi(request).searchByStreet({ street: 'MARKET', status: 'APPROVED' }),
    );

    for (const truck of trucks) expect(truck.status).toBe('APPROVED');
  });
});
