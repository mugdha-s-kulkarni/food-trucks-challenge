import { test, expect } from '@playwright/test';
import { FoodTrucksApi, trucksFrom } from '../../support/api';

test.describe('searchByName', () => {
  test('partial name returns every matching truck, across statuses @smoke', async ({ request }) => {
    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'taco' }));

    expect(trucks.map((t) => t.applicant).sort()).toEqual(['Taco Loco', 'Taco Loco', 'Taco Truck Express']);
  });

  for (const name of ['TACO LOCO', 'taco loco', 'TaCo LoCo']) {
    test(`name match ignores case: "${name}"`, async ({ request }) => {
      const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name }));

      expect(trucks.map((t) => ({ applicant: t.applicant, address: t.address, status: t.status }))
        .sort((a, b) => (a.address ?? '').localeCompare(b.address ?? ''))).toEqual([
        { applicant: 'Taco Loco', address: '100 MARKET ST', status: 'APPROVED' },
        { applicant: 'Taco Loco', address: '150 MARKET ST', status: 'EXPIRED' },
      ]);
    });
  }

  for (const [status, address] of [['APPROVED', '100 MARKET ST'], ['EXPIRED', '150 MARKET ST']]) {
    test(`status ${status} returns only that permit`, async ({ request }) => {
      const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'Taco Loco', status }));

      expect(trucks).toHaveLength(1);
      expect(trucks[0]).toMatchObject({ status, address });
    });
  }

  for (const [query, expected] of [['Café', 'Café Olé'], ["Joe's", "Joe's Hot Dogs"], ['Bánh Mì & Co', 'Bánh Mì & Co']]) {
    test(`special characters are matched literally: ${query}`, async ({ request }) => {
      const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: query }));

      expect(trucks.map((t) => t.applicant)).toEqual([expected]);
    });
  }

  for (const query of ["' OR 1=1 --", '%', '_']) {
    test(`injection and wildcard characters do not widen the search: ${query}`, async ({ request }) => {
      expect(await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: query }))).toEqual([]);
    });
  }

  test('no match returns an empty list, not an error', async ({ request }) => {
    expect(await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'no-such-truck' }))).toEqual([]);
  });

  test('very long input is handled safely', async ({ request }) => {
    const response = await new FoodTrucksApi(request).searchByName({ name: 'x'.repeat(5000) });

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual([]);
  });

  test('missing name is rejected with 400', async ({ request }) => {
    expect((await new FoodTrucksApi(request).searchByName()).status()).toBe(400);
  });

  for (const name of ['', ' ']) {
    test(`blank name ${JSON.stringify(name)} is rejected with 400`, async ({ request }) => {
      expect((await new FoodTrucksApi(request).searchByName({ name })).status()).toBe(400);
    });
  }

  test('unknown status returns an empty list', async ({ request }) => {
    expect(await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'Taco Loco', status: 'NOT_A_STATUS' }))).toEqual([]);
  });

  test('lowercase status should match, like the name does @known-bug', async ({ request }) => {
    // BUG-004: status uses exact, case-sensitive equality.
    const trucks = await trucksFrom(await new FoodTrucksApi(request).searchByName({ name: 'Taco Loco', status: 'approved' }));

    expect(trucks).toHaveLength(1);
  });
});
