import { test, expect } from '@playwright/test';

test('a legacy tab blocks upgrades visibly, then startup recovers without losing saved keys', async ({
  context,
}) => {
  const holder = await context.newPage();
  await holder.route('**/legacy-storage-holder', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Legacy database holder</title>' }),
  );
  await holder.goto('/legacy-storage-holder');
  const vault = {
    fingerprint: 'A'.repeat(40),
    publicKey: 'test-public-key',
    privateKey: 'encrypted-test-key',
    revocationCertificate: '',
    registered: true,
  };
  await holder.evaluate(async (vault) => {
    const request = indexedDB.open('messenger-v1', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('settings');
      db.createObjectStore('contacts');
      db.createObjectStore('messages', { keyPath: 'cursor' });
      db.createObjectStore('rejected', { keyPath: 'row.cursor' });
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    (window as unknown as { legacyDatabase: IDBDatabase }).legacyDatabase = db;
    // Reproduce the original client: no versionchange handler, so it holds the old version open.
    const transaction = db.transaction('settings', 'readwrite');
    transaction.objectStore('settings').put(vault, 'vault');
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = reject;
    });
  }, vault);
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Another Messenger tab');
  await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0);
  await holder.evaluate(() =>
    (window as unknown as { legacyDatabase: IDBDatabase }).legacyDatabase.close(),
  );
  await expect(page.getByRole('button', { name: 'Login', exact: true })).toBeVisible();
  const stored = await page.evaluate(async () => {
    const request = indexedDB.open('messenger-v1');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    const read = db.transaction('settings').objectStore('settings').get('vault');
    const value = await new Promise<unknown>((resolve, reject) => {
      read.onsuccess = () => resolve(read.result);
      read.onerror = reject;
    });
    db.close();
    return value;
  });
  expect(stored).toEqual(vault);
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', 'data:,');
});

test('existing tabs release their connections for future database upgrades', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
  const version = await page.evaluate(async () => {
    const request = indexedDB.open('messenger-v1', 6);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    const version = db.version;
    db.close();
    return version;
  });
  expect(version).toBe(6);
  await expect(page.getByRole('heading', { name: 'Update ready.' })).toBeVisible();
});

test('upgrading Grid Link keeps only the data needed to read prior sessions', async ({ page }) => {
  await page.route('**/legacy-storage-holder', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Legacy database holder</title>' }),
  );
  await page.goto('/legacy-storage-holder');
  await page.evaluate(async () => {
    const request = indexedDB.open('messenger-v1', 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('settings');
      db.createObjectStore('contacts');
      db.createObjectStore('messages', { keyPath: 'cursor' });
      db.createObjectStore('identities', { keyPath: 'vault.fingerprint' });
      db.createObjectStore('rejected', { keyPath: 'row.cursor' });
      const sessions = db.createObjectStore('gridSessions');
      sessions.put(
        { sid: 'established', peer: 'peer', status: 'secure', key: 'stored-key', init: {} },
        'owner:established',
      );
      sessions.put(
        { sid: 'pending', peer: 'peer', status: 'pending', dk: 'private-key' },
        'owner:pending',
      );
      db.createObjectStore('gridPolicies').put(
        {
          psk: 'commissioned-key',
          revoked: ['lattice', 'retired'],
          minFamilies: 3,
          failClosed: true,
          extra: true,
        },
        'owner:peer',
      );
    };
    await new Promise<void>((resolve, reject) => {
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = reject;
    });
  });

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
  const records = await page.evaluate(async () => {
    const request = indexedDB.open('messenger-v1');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    const read = (store: string) =>
      new Promise<unknown[]>((resolve, reject) => {
        const entries = db.transaction(store).objectStore(store).getAll();
        entries.onsuccess = () => resolve(entries.result);
        entries.onerror = reject;
      });
    const entries = await Promise.all([read('gridSessions'), read('gridPolicies')]);
    db.close();
    return entries;
  });
  expect(records).toEqual([
    [{ archived: true, sid: 'established', peer: 'peer', key: 'stored-key' }],
    [{ psk: 'commissioned-key', revoked: ['lattice'], minFamilies: 2, failClosed: true }],
  ]);
});

test('storage access errors show recovery controls instead of an endless loader', async ({
  context,
}) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('Storage access denied', 'SecurityError');
      },
    });
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Account unavailable.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
  await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0);
});
