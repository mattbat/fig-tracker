import { expect, test } from '@playwright/test';

test('full orchard workflow: add trees, log figs, view stats, share card, and backup', async ({ page }) => {
  await page.goto('./');

  // Add first tree from empty Garden Walk
  await page.getByRole('button', { name: '+ Add Your First Tree' }).click();
  await page.getByLabel('Tree Name').fill('Celeste');
  await page.getByLabel('Variety').fill('Celeste');
  await page.getByRole('button', { name: 'Add to Orchard' }).click();
  await expect(page.getByRole('heading', { name: 'Celeste' })).toBeVisible();

  // Log +5 figs and +1 fig on Garden Walk
  await page.getByRole('button', { name: 'Add 5 figs to Celeste' }).click();
  await page.getByRole('button', { name: 'Add 1 fig to Celeste' }).click();
  await expect(page.getByLabel('Edit count for Celeste, currently 6')).toBeVisible();

  // Open daily share card preview
  await page.getByRole('button', { name: 'Share Card' }).click();
  await expect(page.getByAltText('Shareable harvest card preview')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Check Orchard & Tree Detail
  await page.getByRole('button', { name: /Orchard/ }).click();
  await expect(page.getByText('Celeste')).toBeVisible();
  await page.getByText('Celeste').click();
  await expect(page.getByText('Tree History & Care Log')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // Check Stats charts and season notes
  await page.getByRole('button', { name: /Stats/ }).click();
  await expect(page.getByRole('heading', { name: 'Harvest Analytics' })).toBeVisible();
  await expect(page.getByText('Top Producers')).toBeVisible();
  await expect(page.getByText('Variety Ripening Windows')).toBeVisible();

  // Check Settings & Backup
  await page.getByRole('button', { name: /Settings/ }).click();
  await expect(page.getByRole('heading', { name: /Settings & Backup/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back Up JSON' })).toBeVisible();

  // Ensure no horizontal overflow on iPhone viewport
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});
