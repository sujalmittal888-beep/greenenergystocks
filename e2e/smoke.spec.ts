import { expect, test } from '@playwright/test';

const PAGES: [string, string][] = [
  ['overview', 'Who drives whom'], ['explorer', 'Data Explorer'], ['country', 'Country Lens'], ['correlation', 'Correlation Lab'], ['network', 'Dependency Network'],
  ['mst', 'MST & Centrality'], ['time', 'Time Machine'], ['communities', 'Communities & Roles'], ['path', 'Shock Path Finder'], ['ml', 'ML Forecast Lab'], ['methods', 'Methods & Papers'],
];

for (const [id, heading] of PAGES) {
  test(`page "${id}" renders without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`/#/${id}`);
    await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: heading })).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(1500);
    expect(errors, errors.join('\n')).toHaveLength(0);
  });
}

test('network page shows computed numbers and the URL carries the view', async ({ page }) => {
  await page.goto('/#/network?c=Vietnam&from=2010&to=2023');
  await expect(page.getByText('Advanced / low-n view: Vietnam')).toBeVisible();
  await expect(page.getByText('To / From / Net table')).toBeVisible();
  await page.goto('/#/network');
  await expect(page.getByRole('cell', { name: 'Net = To − From' })).toBeVisible();
  await page.getByLabel('Top 50% of edges').click();
  await expect(page).toHaveURL(/top=1/);
});

test('ML lab shows the honesty banner immediately', async ({ page }) => {
  await page.goto('/#/ml');
  await expect(page.getByText('Treat results as exploratory.')).toBeVisible();
});

test('command palette understands "show network for Vietnam 2015–2023"', async ({ page }) => {
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Jump to a page/).fill('show network for Vietnam 2015–2023');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/network\?c=Vietnam&from=2015/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dependency Network' })).toBeVisible();
});

test('presentation mode steps through the key views with speaker notes', async ({ page }) => {
  await page.goto('/#/explorer');
  await expect(page.getByRole('heading', { level: 1, name: 'Data Explorer' })).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByRole('complementary', { name: 'Speaker notes' })).toBeVisible();
  await expect(page.getByText('1 / 8')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('3 / 8 · The dependency network')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('complementary', { name: 'Speaker notes' })).toHaveCount(0);
});

test('a workbook with the wrong columns is rejected with a clear message', async ({ page }) => {
  await page.goto('/#/explorer');
  await expect(page.getByRole('heading', { level: 1, name: 'Data Explorer' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'wrong.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a workbook') });
  await expect(page.getByText('That file was not loaded')).toBeVisible();
});
