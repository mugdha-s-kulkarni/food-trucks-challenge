import { test, expect } from '@playwright/test';
import { FoodTrucksApi, trucksFrom } from '../../support/api';

test.describe('Non-functional', () => {
  test('p95 response time stays under 500 ms for each endpoint', async ({ request }) => {
    const api = new FoodTrucksApi(request);
    const calls = {
      searchByName: () => api.searchByName({ name: 'grill' }),
      searchByStreet: () => api.searchByStreet({ street: 'MARKET ST' }),
      nearest: () => api.nearest({ latitude: 37.788, longitude: -122.4075 }),
    };

    for (const [name, call] of Object.entries(calls)) {
      await trucksFrom(await call()); // warm-up, so the first slow call doesn't skew the result
      const timings: number[] = [];
      for (let i = 0; i < 20; i++) {
        const start = performance.now();
        const response = await call();
        const elapsed = performance.now() - start;
        await trucksFrom(response); // a fast error must not count as a fast response
        timings.push(elapsed);
      }
      timings.sort((a, b) => a - b);
      const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
      test.info().annotations.push({ type: 'p95', description: `${name}: ${p95.toFixed(1)} ms` });
      expect(p95, `${name} p95`).toBeLessThan(500);
    }
  });

  test('50 concurrent requests all succeed', async ({ request }) => {
    const api = new FoodTrucksApi(request);

    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, i) => (i % 2 ? api.searchByName({ name: 'truck' }) : api.nearest({ latitude: 37.788, longitude: -122.4075 }))),
    );

    expect(responses.map((r) => r.status())).toEqual(Array(50).fill(200));
    for (const [i, response] of responses.entries()) {
      const trucks = await trucksFrom(response);
      if (i % 2) {
        expect(trucks.length).toBeGreaterThan(0);
        for (const t of trucks) expect(t.applicant?.toLowerCase()).toContain('truck');
      } else {
        expect(trucks).toHaveLength(5);
        for (const t of trucks) expect(t.status).toBe('APPROVED');
      }
    }
  });

  test('container should not expose Swagger UI @known-bug', async ({ request }) => {
    // BUG-008: the Dockerfile forces Development mode (Swagger UI and developer error pages are public).
    expect((await request.get('/swagger/index.html')).status()).toBe(404);
  });
});
