import { test, expect } from '@playwright/test';
import { schemaErrors } from '../../support/api';

const BASE = '/api/MobileFoodTrucks';

const endpoints = [
  `${BASE}/searchByName?name=taco`,
  `${BASE}/searchByStreet?street=MARKET`,
  `${BASE}/nearestFoodTrucks?latitude=37.7749&longitude=-122.4194`,
];

test.describe('Response contract', () => {
  for (const url of endpoints) {
    test(`${url.split('?')[0].split('/').pop()} returns a JSON array of correctly shaped trucks`, async ({ request }) => {
      const response = await request.get(url);

      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/json');
      const body = await response.json();
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
      for (const truck of body) expect(schemaErrors(truck)).toEqual([]);
    });
  }

  test('validation errors use the standard problem format and name the field', async ({ request }) => {
    const response = await request.get(`${BASE}/searchByName`);

    expect(response.status()).toBe(400);
    expect(response.headers()['content-type']).toContain('application/problem+json');
    expect(await response.text()).toContain('name');
  });

  test('OpenAPI document lists all three endpoints', async ({ request }) => {
    const paths = Object.keys((await (await request.get('/swagger/v1/swagger.json')).json()).paths);

    expect(paths).toEqual(expect.arrayContaining([
      `${BASE}/searchByName`, `${BASE}/searchByStreet`, `${BASE}/nearestFoodTrucks`,
    ]));
  });
});
