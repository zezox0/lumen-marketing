import { chromium } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'node:fs';

/** Signs in once per role and saves the session, so tests don't hit the login rate limit. */
dotenv.config({ path: new URL('../server/.env', import.meta.url), quiet: true });

export const ACCOUNTS = {
  admin: { identifier: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD },
  employee: { identifier: 'liam.ortiz', password: process.env.SEED_DEMO_PASSWORD },
};

export default async function globalSetup(config) {
  const { baseURL, channel } = config.projects[0].use;
  if (!ACCOUNTS.admin.password || !ACCOUNTS.employee.password) throw new Error('SEED_ADMIN_PASSWORD and SEED_DEMO_PASSWORD must be set in server/.env');
  fs.mkdirSync(new URL('./.auth/', import.meta.url), { recursive: true });
  const browser = await chromium.launch({ channel });
  for (const [role, acc] of Object.entries(ACCOUNTS)) {
    const page = await browser.newPage({ locale: 'en-US' });
    await page.addInitScript(() => localStorage.setItem('lang', 'en'));
    await page.goto(`${baseURL}/login`);
    await page.getByLabel('Email or username').fill(acc.identifier);
    await page.getByLabel('Password', { exact: true }).fill(acc.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 });
    await page.context().storageState({ path: new URL(`./.auth/${role}.json`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1') });
    await page.close();
  }
  await browser.close();
}
