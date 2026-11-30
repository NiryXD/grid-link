import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import * as pgp from 'openpgp';
import jsQR from 'jsqr';
import { readFile } from 'node:fs/promises';
const passphrase = 'a-long-test-passphrase';
async function create(page: Page, url = '/') {
  await page.goto(url);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const identity = page.getByRole('button', { name: 'Account menu' });
  await expect(identity).toBeVisible();
  const fingerprint = (await identity.getAttribute('data-fingerprint'))!;
  expect(fingerprint).toMatch(/^[A-F0-9]{40}$/);
  const profile = await (await page.request.get('/api/profiles/' + fingerprint)).json();
  expect(JSON.parse(profile.document)).toMatchObject({
    username: null,
    displayName: null,
    status: null,
    avatar: null,
  });
  await expect(page.locator('.account-trigger .avatar svg')).toBeVisible();
  return fingerprint;
}
async function setProfile(page: Page, username: string, displayName: string) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Edit profile', exact: true }).click();
  await page.getByRole('textbox', { name: 'Username', exact: true }).fill(username);
  await page.getByLabel('Display name', { exact: true }).fill(displayName);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function lock(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Logout', exact: true }).click();
}
async function add(page: Page, name: string) {
  await page.getByLabel('New conversation', { exact: true }).click();
  await page.getByLabel('Search people').fill(name);
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(page.locator('.person-result')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/people-search.png', fullPage: true });
  await page.locator('.person-result').click();
}
async function exportFile(page: Page, format: 'backup' | 'key' | 'public', password = passphrase) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Export account', exact: true }).click();
  await page.getByLabel('Export format').selectOption(format);
  if (format !== 'public')
    await page.getByLabel('Export password (optional)', { exact: true }).fill(password);
  else await expect(page.getByLabel('Export password (optional)')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const path = (await (await download).path())!;
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return path;
}
async function importFile(page: Page, path: string, password = passphrase) {
  await page.goto('/');
  if (await page.getByRole('button', { name: 'Use another account', exact: true }).count())
    await page.getByRole('button', { name: 'Use another account', exact: true }).click();
  await page.getByRole('button', { name: 'Import account', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(path);
  await page.getByLabel('File password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Import account', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
}
test('one-click identities, optional profiles, offline delivery, key import and history restore', async ({
  browser,
}) => {
  const suffix = Date.now().toString(36);
  const a = await browser.newContext({
      acceptDownloads: true,
      permissions: ['clipboard-read', 'clipboard-write'],
    }),
    b = await browser.newContext();
  const alice = await a.newPage(),
    bob = await b.newPage();
  const errors: string[] = [],
    syncFrames: string[] = [];
  alice.on('websocket', (socket) =>
    socket.on('framereceived', (frame) => {
      if (String(frame.payload).includes('sync')) syncFrames.push(String(frame.payload));
    }),
  );
  alice.on('pageerror', (e) => errors.push(e.message));
  bob.on('pageerror', (e) => errors.push(e.message));
  await alice.goto('/');
  await alice.screenshot({ path: 'test-results/login-desktop.png', fullPage: true });
  const aliceFingerprint = await create(alice);
  const aliceLabel = `${aliceFingerprint.slice(0, 8)}…${aliceFingerprint.slice(-8)}`.toLowerCase();
  await alice.getByRole('button', { name: 'Account menu' }).click();
  await alice.keyboard.press('ArrowUp');
  await expect(alice.getByRole('menuitem', { name: 'Logout', exact: true })).toBeFocused();
  await alice.screenshot({ path: 'test-results/account-menu.png', fullPage: true });
  await alice.keyboard.press('Escape');
  await expect(alice.getByRole('menu')).toHaveCount(0);
  await alice.getByLabel('New conversation', { exact: true }).click();
  await alice.getByRole('button', { name: 'Share my contact', exact: true }).click();
  await expect(alice.getByRole('img', { name: 'Your contact QR code' })).toBeVisible();
  const qr = await alice.locator('.qr-code canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    return {
      width: canvas.width,
      height: canvas.height,
      data: Array.from(
        canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data,
      ),
    };
  });
  const decoded = jsQR(new Uint8ClampedArray(qr.data), qr.width, qr.height);
  expect(decoded).not.toBeNull();
  await alice.getByRole('button', { name: 'Copy contact link', exact: true }).click();
  await expect(alice.getByRole('button', { name: 'Copy contact link' })).toHaveText('Copied');
  const link = await alice.evaluate(() => navigator.clipboard.readText());
  expect(decoded!.data).toBe(link);
  expect(new URL(link).searchParams.get('contact')).toBe(aliceFingerprint);
  await alice.screenshot({ path: 'test-results/contact-share.png', fullPage: true });
  await alice.getByRole('button', { name: 'Close', exact: true }).click();
  const bobFingerprint = await create(bob, link);
  const bobLabel = `${bobFingerprint.slice(0, 8)}…${bobFingerprint.slice(-8)}`.toLowerCase();
  await expect(bob.getByRole('dialog', { name: 'New conversation' })).toBeVisible();
  await expect(bob.locator('.contact')).toHaveCount(0);
  await bob.getByRole('button', { name: 'Start conversation', exact: true }).click();
  await expect(bob.locator('.bubble')).toHaveCount(0);

  await expect(bob.locator('.conversation-title strong')).toHaveText(aliceLabel);
  await expect(bob.locator('.contact-summary strong')).toHaveText(aliceLabel);
  await setProfile(alice, 'alice_' + suffix, 'Alice');
  await setProfile(bob, '', 'Bob ' + suffix);
  const bobOriginal = await (await alice.request.get('/api/profiles/' + bobFingerprint)).json();
  await add(alice, 'Bob ' + suffix);
  await expect(alice.locator('.contact .message-preview')).toHaveText('');
  await expect(alice.getByText('Connected', { exact: true })).toHaveCount(0);
  await expect(alice.getByRole('button', { name: 'Lock messenger' })).toHaveCount(0);
  expect(await alice.locator('body').innerText()).not.toContain(aliceFingerprint);
  expect(await alice.locator('body').innerText()).not.toContain(bobFingerprint);
  await expect(alice.locator('.conversation-title strong')).toHaveText(bobLabel);
  await expect(alice.locator('.conversation-title small')).toHaveText('Bob ' + suffix);
  for (const page of [alice, bob]) {
    const profileButton = page.getByRole('button', { name: /^Contact details for / });
    await profileButton.locator(page === alice ? '.avatar' : 'strong').click();
    await expect(page.getByLabel('Safety number', { exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Show safety number' }).click();
    await expect(page.getByLabel('Safety number', { exact: true })).toHaveText(
      /^(\d{5} ){11}\d{5}$/,
    );
  }
  await expect(alice.getByLabel('Public key fingerprint', { exact: true })).toHaveText(bobLabel);
  await expect(alice.getByRole('dialog').getByRole('heading', { name: bobLabel })).toBeVisible();
  await expect(alice.getByRole('dialog')).not.toContainText('BEGIN PGP PUBLIC KEY BLOCK');
  await alice.getByRole('button', { name: 'Copy public key' }).click();
  expect(await alice.evaluate(() => navigator.clipboard.readText())).toBe(bobOriginal.public_key);
  const number = await alice.getByLabel('Safety number', { exact: true }).innerText();
  await expect(bob.getByLabel('Safety number', { exact: true })).toHaveText(number);
  await alice.getByRole('button', { name: 'The numbers match' }).click();
  await expect(alice.getByText('Verified', { exact: true })).toBeVisible();
  await alice.getByRole('button', { name: 'Close', exact: true }).click();
  await bob.getByRole('button', { name: 'Close', exact: true }).click();
  await lock(bob);
  await expect(bob.getByLabel('Passphrase', { exact: true })).toHaveCount(0);
  await alice
    .getByLabel('Message', { exact: true })
    .fill('An encrypted hello while you were away.');
  await alice.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(
    alice.locator('.bubble').getByText('An encrypted hello while you were away.', { exact: true }),
  ).toBeVisible();
  await bob.goto(link);
  await bob.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(bob.locator('.conversation')).toBeVisible();
  await expect(
    bob.locator('.bubble').getByText('An encrypted hello while you were away.', { exact: true }),
  ).toBeVisible();
  await bob.getByLabel('Message', { exact: true }).fill('Received, and verified.');
  await bob.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(
    alice.locator('.bubble').getByText('Received, and verified.', { exact: true }),
  ).toBeVisible();
  // Profile fields are added after account creation, including a signed custom image.
  await bob.getByRole('button', { name: 'Account menu' }).click();
  await bob.getByRole('menuitem', { name: 'Edit profile' }).click();
  await bob.getByRole('textbox', { name: 'Username', exact: true }).fill('bob_' + suffix);
  await bob.getByLabel('Display name', { exact: true }).fill('Bob');
  await bob.getByLabel('Status', { exact: true }).fill('Available');
  await expect(bob.getByText('All fields optional.', { exact: true })).toHaveCount(0);
  await bob.screenshot({ path: 'test-results/profile-editor.png', fullPage: true });
  await bob.getByLabel('Profile picture').setInputFiles({
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(bob.getByAltText('Profile preview')).toBeVisible();
  await bob.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(bob.getByRole('dialog')).toHaveCount(0);
  await add(alice, '@bob_' + suffix);
  await expect(alice.locator('.conversation-title strong')).toHaveText('Bob');
  await alice.getByRole('button', { name: 'Contact details' }).click();
  await expect(alice.getByRole('dialog')).toContainText(
    /Available\s*Public key\s*[0-9a-f]{8}…[0-9a-f]{8}\s*Safety number/,
  );
  await alice.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(() => syncFrames.length).toBeGreaterThan(0);
  await alice.route('**/api/profiles/' + bobFingerprint, (route) =>
    route.fulfill({ json: bobOriginal }),
  );
  await alice.locator('.contact').first().click();
  await expect(alice.getByRole('alert')).toContainText('Profile rollback');
  await alice.unroute('**/api/profiles/' + bobFingerprint);
  await alice.locator('.contact').first().click();
  await expect(alice.getByRole('alert')).toHaveCount(0);
  const shortPasswordPath = await exportFile(alice, 'backup', '1');
  const shortExport = JSON.parse(await readFile(shortPasswordPath, 'utf8'));
  const shortKey = await pgp.readPrivateKey({
    armoredKey: JSON.parse(shortExport.document).vault.privateKey,
  });
  expect(shortKey.isDecrypted()).toBe(false);
  expect(
    (await pgp.decryptKey({ privateKey: shortKey, passphrase: '1' }))
      .getFingerprint()
      .toUpperCase(),
  ).toBe(aliceFingerprint);
  const backupPath = await exportFile(alice, 'backup', '');
  const plainExport = JSON.parse(await readFile(backupPath, 'utf8'));
  expect(
    (
      await pgp.readPrivateKey({ armoredKey: JSON.parse(plainExport.document).vault.privateKey })
    ).isDecrypted(),
  ).toBe(true);

  const publicKeyPath = await exportFile(alice, 'public');
  expect(
    (await pgp.readKey({ armoredKey: await readFile(publicKeyPath, 'utf8') }))
      .getFingerprint()
      .toUpperCase(),
  ).toBe(aliceFingerprint);
  const privateKeyPath = await exportFile(alice, 'key');
  await importFile(alice, privateKeyPath);
  await alice.locator('.contact').first().click();
  const ownAvatar = await alice.locator('.account-trigger .avatar').innerHTML();
  const c = await browser.newContext(),
    restored = await c.newPage();
  await importFile(restored, backupPath, '');
  await restored.locator('.contact').first().click();
  await expect(restored.locator('.bubble')).toHaveCount(2);
  await expect(restored.getByRole('alert')).toHaveCount(0);
  await restored.reload();
  await restored.getByRole('button', { name: 'Login', exact: true }).click();
  await restored.locator('.contact').first().click();
  await expect(restored.locator('.bubble')).toHaveCount(2);
  const stored = await restored.evaluate(async () => {
    const request = indexedDB.open('messenger-v1');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    const get = db.transaction('messages').objectStore('messages').getAll();
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      get.onsuccess = () => resolve(get.result);
      get.onerror = reject;
    });
    db.close();
    return JSON.stringify(rows);
  });
  expect(stored).toContain('BEGIN PGP MESSAGE');
  expect(stored).not.toContain('Received, and verified.');
  // Raw key imports recover the same identity and procedural avatar, without contact trust records.
  const d = await browser.newContext(),
    raw = await d.newPage();
  await importFile(raw, privateKeyPath);
  await expect(raw.getByRole('button', { name: 'Account menu' })).toHaveAttribute(
    'data-fingerprint',
    aliceFingerprint,
  );
  expect(await raw.locator('.account-trigger .avatar').innerHTML()).toBe(ownAvatar);
  await raw.locator('.contact').first().click();
  await expect(raw.locator('.bubble')).toHaveCount(2);
  await raw.getByRole('button', { name: 'Contact details' }).click();
  await expect(raw.getByText('Unverified', { exact: true })).toBeVisible();
  const unsignedId = crypto.randomUUID();
  const unsigned = await pgp.encrypt({
    message: await pgp.createMessage({ text: 'This has no signature' }),
    encryptionKeys: await pgp.readKey({ armoredKey: bobOriginal.public_key }),
  });
  await alice.evaluate(
    async ({ recipient, ciphertext, message_id }) => {
      const path = '/src/api.ts';
      const { api } = await import(path);
      await api('/messages', 'POST', { recipient, ciphertext, message_id });
    },
    { recipient: bobFingerprint, ciphertext: unsigned, message_id: unsignedId },
  );
  await expect(bob.getByText('1 rejected message', { exact: true })).toBeVisible();
  await expect(bob.locator('.bubble')).toHaveCount(2);
  await alice.getByLabel('Message', { exact: true }).fill('Still receiving verified messages.');
  await alice.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(
    bob.locator('.bubble').getByText('Still receiving verified messages.', { exact: true }),
  ).toBeVisible();
  await expect(bob.getByText('This has no signature', { exact: true })).toHaveCount(0);
  await alice.screenshot({ path: 'test-results/messenger-desktop.png', fullPage: true });
  await restored.setViewportSize({ width: 390, height: 844 });
  await expect(restored.getByLabel('Message', { exact: true })).toBeVisible();
  await restored.getByRole('button', { name: 'Contact details' }).click();
  await expect(restored.getByRole('dialog', { name: 'Contact details' })).toBeVisible();
  await expect(restored.getByText('Verified', { exact: true })).toBeVisible();
  await restored.getByRole('button', { name: 'Show safety number' }).click();
  await restored.getByRole('button', { name: 'Remove verification' }).click();
  await expect(restored.getByText('Unverified', { exact: true })).toBeVisible();
  await restored.getByRole('button', { name: 'Close', exact: true }).click();
  await restored.screenshot({ path: 'test-results/messenger-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
  await a.close();
  await b.close();
  await c.close();
  await d.close();
});

test('imports a new private key without requiring any profile fields', async ({ page }) => {
  const generated = await pgp.generateKey({
    type: 'rsa',
    rsaBits: 4096,
    userIDs: [{ name: 'Test identity' }],
    passphrase,
  });
  const fingerprint = (await pgp.readKey({ armoredKey: generated.publicKey }))
    .getFingerprint()
    .toUpperCase();
  await page.goto('/');
  await page.getByRole('button', { name: 'Import account', exact: true }).click();
  await page.getByText('Paste account data instead', { exact: true }).click();
  await page.getByLabel('Account data', { exact: true }).fill(generated.privateKey);
  await page.getByLabel('File password', { exact: true }).fill('incorrect');
  await page.getByRole('button', { name: 'Import account', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
  await page.getByLabel('File password', { exact: true }).fill(passphrase);
  await page.getByRole('button', { name: 'Import account', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toHaveAttribute(
    'data-fingerprint',
    fingerprint,
  );
  const profile = await (await page.request.get('/api/profiles/' + fingerprint)).json();
  expect(JSON.parse(profile.document)).toMatchObject({
    username: null,
    displayName: null,
    status: null,
    avatar: null,
  });
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Edit profile' }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('creating another identity retains the previous keys', async ({ page }) => {
  const first = await create(page);
  const avatar = await page.locator('.account-trigger .avatar').innerHTML();
  await lock(page);
  await page.getByRole('button', { name: 'Use another account', exact: true }).click();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const identity = page.getByRole('button', { name: 'Account menu' });
  await expect(identity).toBeVisible();
  const second = await identity.getAttribute('data-fingerprint');
  expect(second).not.toBe(first);
  await lock(page);
  await page.getByRole('button', { name: 'Use another account', exact: true }).click();
  await page.getByRole('button', { name: 'Use saved account 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toHaveAttribute(
    'data-fingerprint',
    first,
  );
  expect(await page.locator('.account-trigger .avatar').innerHTML()).toBe(avatar);
});
