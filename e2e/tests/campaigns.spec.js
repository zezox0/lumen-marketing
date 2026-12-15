import { test, expect } from '@playwright/test';
import { as } from './helpers.js';

test.use(as('admin'));
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('lang', 'en')); });

const NAME = `E2E campaign ${Date.now()}`;

test.afterAll(async ({ browser }) => {
  // Remove what the test created, through the API with the same admin session.
  const ctx = await browser.newContext(as('admin'));
  const csrf = (await ctx.cookies()).find((c) => c.name === 'mm_csrf')?.value;
  const list = await (await ctx.request.get('/api/campaigns', { params: { search: NAME } })).json();
  for (const c of list.items ?? []) await ctx.request.delete(`/api/campaigns/${c.id}`, { headers: { 'X-CSRF-Token': csrf } });
  await ctx.close();
});

test('an admin creates a campaign and finds it in the list', async ({ page }) => {
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'New campaign' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Campaign name').fill(NAME);
  await dialog.getByLabel('Budget').fill('2500');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Campaign created')).toBeVisible();

  await page.goto(`/campaigns?search=${encodeURIComponent(NAME)}`);
  await expect(page.getByText(NAME).first()).toBeVisible();
});

test('the campaign form refuses an end date before the start date', async ({ page }) => {
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'New campaign' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Campaign name').fill(`${NAME} bad dates`);
  await dialog.getByLabel('Start date').fill('2027-03-10');
  await dialog.getByLabel('End date').fill('2027-03-01');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByText('Campaign created')).toHaveCount(0);
});
