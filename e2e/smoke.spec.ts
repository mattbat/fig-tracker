import { expect, test } from '@playwright/test';

test('renders Fig Tracker at iPhone viewport without horizontal overflow', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Fig Tracker' })).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});
