import { test, expect } from '@playwright/test';
import { ACCOUNTS } from '../global-setup.js';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('lang', 'en')); });

test('wrong password shows an error and stays on the sign-in page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email or username').fill('liam.ortiz');
  await page.getByLabel('Password', { exact: true }).fill('definitely-wrong-123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid credentials');
  await expect(page).toHaveURL(/\/login/);
});

test('an employee signs in and lands on the dashboard', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email or username').fill(ACCOUNTS.employee.identifier);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNTS.employee.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByText(/Good (morning|afternoon|evening), Liam/)).toBeVisible();
});

test('pages that need sign-in send you to the sign-in page', async ({ page }) => {
  await page.goto('/campaigns');
  await expect(page).toHaveURL(/\/(login|welcome)/);
});
