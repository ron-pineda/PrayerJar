import { test, expect } from './fixtures/auth';

test('My Prayers opens for its owner instead of redirecting', async ({ authedPage: page }) => {
  await page.goto('/my-prayers');
  await expect(page).toHaveURL(/\/my-prayers/);
  await expect(page.getByRole('heading', { level: 1, name: 'My prayers' })).toBeVisible();
});
