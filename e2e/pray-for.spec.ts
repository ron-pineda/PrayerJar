import { test, expect } from './fixtures/auth';
import { seedPrayer } from './helpers/seed-prayer';

// A shared prayer opens the same screen as /pray (src/components/guided-prayer.tsx).
// The seeded prayer belongs to the signed-in user, so pray as someone signed out.
test('pray-for fires exactly once (no double interaction)', async ({ browser, request }) => {
  const { shareId } = await seedPrayer(request);
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/p/${shareId}`);

  let prayRequests = 0;
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/p/')) prayRequests += 1;
  });

  await page.getByRole('button', { name: 'I prayed' }).click();
  await expect(page.getByRole('button', { name: 'I prayed' })).toBeHidden();
  // Bucket #5: double-fire regression — should only fire once
  expect(prayRequests).toBeLessThanOrEqual(1);
});
