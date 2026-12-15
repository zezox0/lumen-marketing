import { test, expect } from '@playwright/test';
import { as } from './helpers.js';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('lang', 'en')); });

test.describe('employee', () => {
  test.use(as('employee'));

  test('cannot open admin-only pages', async ({ page }) => {
    await page.goto('/activity');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('link', { name: 'Activity Logs' })).toHaveCount(0);
  });

  test('sees only their own campaigns, not the whole company', async ({ page, request }) => {
    await page.goto('/campaigns');
    await expect(page.getByRole('heading', { name: 'Campaigns' })).toBeVisible();
    const mine = await (await page.request.get('/api/campaigns', { params: { pageSize: 200 } })).json();
    expect(mine.total ?? mine.items.length).toBeLessThan(14);
  });
});

test.describe('admin', () => {
  test.use(as('admin'));

  test('switching to Arabic turns the whole interface right-to-left', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Switch language' }).first().click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  });

  test('a report downloads as a PDF', async ({ page }) => {
    await page.goto('/reports');
    await page.getByRole('button', { name: 'Export' }).first().click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('PDF report').click()]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  });
});
