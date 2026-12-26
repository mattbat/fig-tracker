import { expect, test } from '@playwright/test';

test('full orchard workflow: add trees, log figs, view stats, share card, and backup', async ({ page }) => {
  await page.goto('./');

  // Add first tree from empty Garden Walk (verify Cancel + Add to Orchard, no Done button, no horizontal overflow)
  await page.getByRole('button', { name: '+ Add Your First Tree' }).click();
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  const sheetFits = await page.evaluate(() => {
    const body = document.querySelector('.sheet-body');
    return !!body && body.scrollWidth <= body.clientWidth + 1;
  });
  expect(sheetFits).toBe(true);
  await page.getByLabel('Tree Name').fill('Celeste');
  await page.getByLabel('Variety').fill('Celeste');
  await page.getByRole('button', { name: 'Add to Orchard' }).click();
  await expect(page.getByRole('heading', { name: 'Celeste' })).toBeVisible();

  // Log +5 figs and +1 fig on Garden Walk (verify single Undo button in basket only)
  await page.getByRole('button', { name: 'Add 5 figs to Celeste' }).click();
  await page.getByRole('button', { name: 'Add 1 fig to Celeste' }).click();
  await expect(page.getByLabel('Edit count for Celeste, currently 6')).toBeVisible();
  await expect(page.getByRole('button', { name: /Undo/ })).toHaveCount(1);

  // Open Mini Harvest Calendar picker on Garden Walk and verify today's pick count is shown
  await page.getByRole('button', { name: 'Choose harvest date' }).click();
  await expect(page.getByRole('region', { name: 'Harvest date calendar' })).toBeVisible();
  await expect(page.getByRole('button', { name: /6 figs, today/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Harvest date calendar' })).toHaveCount(0);

  // Open daily share card preview
  await page.getByRole('button', { name: 'Share Card' }).click();
  await expect(page.getByAltText('Shareable harvest card preview')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Check Orchard, Bulk Event Logging, Cuttings tab (right of Orchard), & Tree Detail
  await page.getByRole('button', { name: /Orchard/ }).click();
  await expect(page.getByText('Celeste')).toBeVisible();
  await page.getByRole('button', { name: '+ Log Event', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Log Orchard Event' })).toBeVisible();
  const bulkSheetFits = await page.evaluate(() => {
    const body = document.querySelector('.sheet-body');
    return !!body && body.scrollWidth <= body.clientWidth + 1;
  });
  expect(bulkSheetFits).toBe(true);
  await expect(page.getByRole('radio', { name: /Planted/i })).toHaveCount(0);
  await page.getByLabel('Shared Notes (optional)').fill('Spring fish emulsion');
  await page.getByRole('button', { name: 'Save for 1 Tree' }).click();
  await expect(page.getByText(/Logged .*Fertilized/)).toBeVisible();
  await page.getByRole('button', { name: 'Cuttings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cuttings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
  await expect(page.getByText('0 / 50', { exact: true })).toBeVisible();
  const cuttingsFits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(cuttingsFits).toBe(true);
  // Check Fig Spots view and Add Spot sheet fit cleanly on mobile
  await page.getByRole('radio', { name: 'Fig Spots (0)' }).click();
  await expect(page.getByText('No fig spots saved yet')).toBeVisible();
  await page.getByRole('button', { name: '+ Add Your First Fig Spot' }).click();
  await expect(page.getByRole('heading', { name: 'Add Fig Spot' })).toBeVisible();
  const spotSheetFits = await page.evaluate(() => {
    const body = document.querySelector('.sheet-body');
    return !!body && body.scrollWidth <= body.clientWidth + 1;
  });
  expect(spotSheetFits).toBe(true);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Orchard', exact: true }).click();
  await page.getByText('Celeste').click();
  await expect(page.getByText('Tree History & Care Log')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Local Photos' })).toBeVisible();
  // Verify Back button and TopBar action buttons have consistent single-line height
  const topbarHeightsConsistent = await page.evaluate(() => {
    const back = document.querySelector('.back-btn');
    const actions = [...document.querySelectorAll('.topbar-action .btn')];
    if (!back || actions.length === 0) return false;
    const backH = Math.round(back.getBoundingClientRect().height);
    return backH <= 40 && actions.every((btn) => Math.abs(Math.round(btn.getBoundingClientRect().height) - backH) <= 1);
  });
  expect(topbarHeightsConsistent).toBe(true);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // Check Stats charts, By Tree mode, full-screen chart lightbox with Share button, and Past Records page
  await page.getByRole('button', { name: /Stats/ }).click();
  await expect(page.getByRole('heading', { name: 'Harvest Analytics' })).toBeVisible();
  await page.getByRole('radio', { name: 'Daily' }).click();
  await page.getByRole('radiogroup', { name: 'Timeline breakdown' }).getByRole('radio', { name: 'By Tree' }).click();
  await expect(page.getByRole('img', { name: 'Daily harvest stacked by tree' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Orchard Yield Timeline full screen' }).click();
  await expect(page.getByRole('dialog', { name: 'Daily Harvest by Tree' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Filter by season').selectOption('all');
  const pastRecordsBtn = page.getByRole('button', { name: /Past Records/ });
  await pastRecordsBtn.scrollIntoViewIfNeeded();
  const statsScrollBeforeRecords = await page.evaluate(() => window.scrollY);
  expect(statsScrollBeforeRecords).toBeGreaterThan(200);
  await pastRecordsBtn.click();
  await expect(page.getByRole('heading', { name: /Past Records & Milestones/ })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Top Producers')).toBeVisible();
  await expect(page.getByLabel('Filter by season')).toHaveValue('all');
  const restoredStatsScroll = await page.evaluate(() => window.scrollY);
  expect(Math.abs(restoredStatsScroll - statsScrollBeforeRecords)).toBeLessThanOrEqual(2);
  await expect(page.getByText('Ripening Windows')).toBeVisible();
  await expect(page.getByText(/Climate & Weather Insights/)).toBeVisible();

  // Open Share Card on Stats and verify toggle between Season Summary and Fig Wrapped
  await expect(page.getByRole('button', { name: 'Fig Wrapped' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Share Card' }).click();
  await expect(page.getByRole('dialog', { name: 'Share Season Summary Card' })).toBeVisible();
  await expect(page.getByAltText('Shareable harvest card preview')).toBeVisible();
  await page.getByRole('radio', { name: 'Fig Wrapped' }).click();
  await expect(page.getByRole('dialog', { name: 'Share Fig Wrapped Card' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Check Settings & Backup + Tempest setup sheet fits cleanly on mobile
  await page.getByRole('button', { name: /Settings/ }).click();
  await expect(page.getByRole('heading', { name: /Settings & Backup/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back Up Orchard' })).toBeVisible();
  await page.getByRole('radio', { name: 'Tempest' }).click();
  await expect(page.getByRole('heading', { name: 'Connect Tempest Station' })).toBeVisible();
  const tempestSheetFits = await page.evaluate(() => {
    const body = document.querySelector('.sheet-body');
    return !!body && body.scrollWidth <= body.clientWidth + 1;
  });
  expect(tempestSheetFits).toBe(true);
  await page.getByRole('button', { name: 'Done' }).click();

  // Ensure no horizontal overflow on iPhone viewport
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});
