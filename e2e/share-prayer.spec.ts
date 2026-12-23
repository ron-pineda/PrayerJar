import { test, expect } from './fixtures/auth';
import { seedPrayer } from './helpers/seed-prayer';

test('asking someone to pray copies the public link', async ({ authedPage: page, request }) => {
  const { shareId } = await seedPrayer(request);
  // Phones open their own share sheet. Without one, the link is copied.
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/my-prayers');
  await page.getByRole('button', { name: 'Ask someone you know to pray' }).first().click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`/p/${shareId}`);
});

test('shared prayer page is publicly accessible', async ({ page: unauthPage, request }) => {
  const { shareId } = await seedPrayer(request);
  await unauthPage.goto(`/p/${shareId}`);
  await expect(unauthPage.getByRole('button', { name: 'I prayed' })).toBeVisible();
});
