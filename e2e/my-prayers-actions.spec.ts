import { test, expect } from './fixtures/auth';
import { seedPrayer } from './helpers/seed-prayer';

// Actions are plain buttons on src/components/your-prayer.tsx, not a hidden menu.
test('own prayer shows what its author can do', async ({ authedPage: page, request }) => {
  await seedPrayer(request);
  await page.goto('/my-prayers');
  for (const name of ['Share how you are now', 'It was answered', 'Edit', 'Delete']) {
    await expect(page.getByRole('button', { name, exact: true }).first()).toBeVisible();
  }
});

test('edit dialog opens and closes cleanly', async ({ authedPage: page, request }) => {
  await seedPrayer(request);
  await page.goto('/my-prayers');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
