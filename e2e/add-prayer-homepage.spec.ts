import { test, expect } from './fixtures/auth';

// The sharing form is on Home itself, with no dialog in the way.
test('home opens with a place to type', async ({ authedPage: page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /what can we pray about with you/i })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /your prayer request/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /put it in the jar/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /in crisis/i })).toBeVisible();
});

test('/#share puts the cursor in the form', async ({ authedPage: page }) => {
  await page.goto('/#share');
  await expect(page.getByRole('textbox', { name: /your prayer request/i })).toBeFocused();
});
