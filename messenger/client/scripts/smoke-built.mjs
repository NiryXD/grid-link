import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

// Run after `make build-client` with Phoenix listening on port 4000.
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const response = await page.goto('http://127.0.0.1:4000');
  assert.equal(response.status(), 200);
  assert.match(response.headers()['content-security-policy'], /script-src 'self'/);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page
    .getByRole('button', { name: 'Account menu', exact: true })
    .first()
    .waitFor({ timeout: 60000 });
  await page.getByLabel('New conversation', { exact: true }).click();
  await page.getByRole('button', { name: 'Share my contact', exact: true }).click();
  await page.getByRole('img', { name: 'Your contact QR code' }).waitFor();
  assert(
    await page
      .locator('.qr-code canvas')
      .evaluate((canvas) => canvas.width > 0 && canvas.height > 0),
  );
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Logout', exact: true }).click();
  await page.getByRole('button', { name: 'Login', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Built client: CSP, crypto worker, registration, authentication, QR sharing and logout passed.',
  );
} finally {
  await browser.close();
}
