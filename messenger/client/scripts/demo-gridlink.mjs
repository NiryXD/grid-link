// Drives two browsers through the Grid Link scenarios and saves screenshots to ../docs/img.
// Needs: node scripts/mock-api.mjs (or the real Phoenix server), node ../qkd-sim/server.ts,
// and npm run dev. Run: node scripts/demo-gridlink.mjs
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = 'http://127.0.0.1:5173';
const out = new URL('../../docs/img/', import.meta.url);
await mkdir(out, { recursive: true });
const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name + '.png', out)) });
const fiber = (spy) =>
  fetch('http://127.0.0.1:4100/qkd/sim/fiber', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ spy }),
  });

const browser = await chromium.launch();
const viewport = { width: 1280, height: 800 };
const alice = await (await browser.newContext({ viewport })).newPage();
const bob = await (await browser.newContext({ viewport })).newPage();
for (const [name, page] of [
  ['alice', alice],
  ['bob', bob],
])
  page.on('pageerror', (e) => console.log(name, 'page error', e.message));

async function create(page, url) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const menu = page.getByRole('button', { name: 'Account menu' });
  await expect(menu).toBeVisible({ timeout: 120000 });
  return menu.getAttribute('data-fingerprint');
}
async function gridModal(page) {
  await page.locator('.gridlink-chip').click();
  await expect(page.getByRole('dialog', { name: 'Grid Link' })).toBeVisible();
}
const close = (page) => page.getByRole('button', { name: 'Close', exact: true }).click();
async function send(page, text) {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
}
async function establish(expected) {
  await gridModal(alice);
  await alice.getByRole('button', { name: 'Establish new session' }).click();
  await expect(alice.getByRole('dialog')).toHaveCount(0, { timeout: 30000 });
  // Bob answers on his next sync (WebSocket hint with Phoenix, 15-second polling with the mock).
  await expect(alice.locator('.gridlink-chip')).toContainText(expected, { timeout: 60000 });
}

try {
  await fiber(0);
  const aliceFp = await create(alice, base + '/');
  console.log('control center', aliceFp);
  await create(bob, base + '/?contact=' + aliceFp);
  await bob.getByRole('button', { name: 'Start conversation', exact: true }).click();
  await send(bob, 'Substation 12 online.');
  await expect(alice.locator('.contact')).toHaveCount(1, { timeout: 30000 });
  await alice.locator('.contact').click();

  // Commission the link: both ends get the same pre-shared key and a saved policy.
  await gridModal(alice);
  await alice.getByRole('button', { name: 'Generate' }).click();
  const psk = await alice.getByPlaceholder('No pre-shared key').inputValue();
  await alice.getByRole('button', { name: 'Save policy' }).click();
  await close(alice);
  await gridModal(bob);
  await bob.getByPlaceholder('No pre-shared key').fill(psk);
  await bob.getByRole('button', { name: 'Save policy' }).click();
  await close(bob);

  // 1. Normal day: three families.
  await establish('secure · 3');
  await send(alice, 'Open breaker 7 at 14:00.');
  await expect(bob.locator('.bubble').getByText('Open breaker 7 at 14:00.')).toBeVisible({
    timeout: 30000,
  });
  await shot(bob, '1-normal-day-substation');
  await gridModal(alice);
  await shot(alice, '1-normal-day-panel');
  await close(alice);

  // 2. Fiber tapped: the QKD alarm drops the physics family, ML-KEM + PSK carry on.
  await fiber(0.6);
  await establish('secure · 2');
  await send(alice, 'Fiber alarm acknowledged, still running.');
  await expect(bob.locator('.bubble').getByText('Fiber alarm acknowledged')).toBeVisible({
    timeout: 30000,
  });
  await gridModal(alice);
  await shot(alice, '2-fiber-tapped-panel');
  await close(alice);

  // 3. Lattice break announced while the fiber is still tapped: one family left, DEGRADED.
  await gridModal(alice);
  await alice.getByRole('group').getByLabel('ML-KEM-768').check();
  await alice.getByRole('button', { name: 'Save policy' }).click();
  await close(alice);
  await establish('degraded · 1');
  await send(alice, 'Running on the pre-shared key only.');
  await expect(bob.locator('.bubble').getByText('pre-shared key only')).toBeVisible({
    timeout: 30000,
  });
  await shot(alice, '3-degraded-conversation');

  // 4. Fiber repaired: back to two families without ML-KEM.
  await fiber(0);
  await establish('secure · 2');
  await gridModal(alice);
  await shot(alice, '4-lattice-revoked-panel');
  await close(alice);
  await shot(bob, '4-substation-history');
  console.log('all scenarios passed');
} catch (error) {
  console.log('FAILED:', error.message.split('\n')[0]);
  await shot(alice, 'fail-alice');
  await shot(bob, 'fail-bob');
  process.exitCode = 1;
}
await browser.close();
