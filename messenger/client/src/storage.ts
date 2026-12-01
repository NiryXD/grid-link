import { openDB } from 'idb';
import { parseProfile } from './protocol';
import type { Contact, StoredMessage, Vault } from './protocol';
import { families } from './gridlink';
import type { GridPolicy, Session } from './gridlink';
export type StoredGridSession =
  Session | { archived: true; sid: string; peer: string; key?: string };
export interface RejectedMessage {
  row: StoredMessage;
  reason: string;
}
export type StorageStatus = 'opening' | 'blocked' | 'ready' | 'closed' | 'error';
let storageStatus: StorageStatus = 'opening';
const listeners = new Set<() => void>();
export const getStorageStatus = () => storageStatus;
export function subscribeStorage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function notifyStorage(status: StorageStatus) {
  storageStatus = status;
  for (const listener of listeners) listener();
}
// Defer open so synchronous browser privacy/security errors also reach startup recovery.
const db = Promise.resolve()
  .then(() =>
    openDB('messenger-v1', 5, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
          db.createObjectStore('contacts');
          db.createObjectStore('messages', { keyPath: 'cursor' });
        }
        if (!db.objectStoreNames.contains('identities'))
          db.createObjectStore('identities', { keyPath: 'vault.fingerprint' });
        if (!db.objectStoreNames.contains('rejected'))
          db.createObjectStore('rejected', { keyPath: 'row.cursor' });
        // Grid Link sessions and policies are keyed by owner identity so switching accounts
        // keeps each identity's session keys apart.
        if (!db.objectStoreNames.contains('gridSessions')) db.createObjectStore('gridSessions');
        if (!db.objectStoreNames.contains('gridPolicies')) db.createObjectStore('gridPolicies');
        if (oldVersion === 4) {
          void (async () => {
            const sessions = tx.objectStore('gridSessions');
            for (let row = await sessions.openCursor(); row; row = await row.continue()) {
              const { sid, peer, key, status } = row.value as Session;
              // Keep only what is needed to read prior messages or require a new session.
              if (status === 'pending') await row.delete();
              else await row.update({ archived: true, sid, peer, key });
            }
            const policies = tx.objectStore('gridPolicies');
            for (let row = await policies.openCursor(); row; row = await row.continue()) {
              const { psk, revoked, minFamilies, failClosed } = row.value as GridPolicy;
              await row.update({
                psk,
                revoked: revoked.filter((family) => families.includes(family)),
                minFamilies: Math.min(minFamilies, families.length),
                failClosed,
              });
            }
          })().catch(() => {
            void tx.done.catch(() => {});
            try {
              tx.abort();
            } catch {
              // The failing request may already have aborted the upgrade.
            }
          });
        }
      },
      blocked() {
        notifyStorage('blocked');
      },
      blocking() {
        // Release this tab's connection so another tab can complete an upgrade.
        void db.then((connection) => connection.close());
        notifyStorage('closed');
      },
      terminated() {
        notifyStorage('error');
      },
    }),
  )
  .then((connection) => {
    notifyStorage('ready');
    return connection;
  })
  .catch((error) => {
    notifyStorage('error');
    throw error;
  });
// The UI attaches its own error handler after mounting; retain the rejection for callers.
void db.catch(() => {});
// Vite replaces modules without closing the page. Do not leave an older connection behind.
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    void db.then((connection) => connection.close()).catch(() => {});
  });

export async function getVault(): Promise<Vault | undefined> {
  return (await db).get('settings', 'vault');
}
export async function setVault(vault: Vault) {
  await (await db).put('settings', vault, 'vault');
}
export async function contacts(): Promise<Contact[]> {
  return (await db).getAll('contacts');
}
export async function putContact(contact: Contact) {
  await (await db).put('contacts', contact, contact.profile.fingerprint);
}
export async function storedMessages(): Promise<StoredMessage[]> {
  return (await (await db).getAll('messages')).sort((a, b) =>
    BigInt(a.cursor) < BigInt(b.cursor) ? -1 : 1,
  );
}
export async function cursor(): Promise<string> {
  return (await (await db).get('settings', 'cursor')) ?? '0';
}
export async function rejectedMessages(): Promise<RejectedMessage[]> {
  return (await db).getAll('rejected');
}
export async function savePage(
  rows: StoredMessage[],
  next: string,
  rejected: RejectedMessage[] = [],
) {
  const tx = (await db).transaction(['messages', 'settings', 'rejected'], 'readwrite');
  for (const row of rows) await tx.objectStore('messages').put(row);
  for (const item of rejected) await tx.objectStore('rejected').put(item);
  await tx.objectStore('settings').put(next, 'cursor');
  await tx.done;
}
export async function clearLocal() {
  const tx = (await db).transaction(['messages', 'settings', 'contacts', 'rejected'], 'readwrite');
  await Promise.all(
    ['messages', 'settings', 'contacts', 'rejected'].map((name) => tx.objectStore(name).clear()),
  );
  await tx.done;
}

export async function deviceSecret(): Promise<string | undefined> {
  return (await db).get('settings', 'deviceSecret');
}
// Replace the entire local identity atomically, including its device unlock secret.
export interface SavedIdentity {
  vault: Vault;
  secret?: string;
  contacts: Contact[];
}
export async function savedIdentities(): Promise<SavedIdentity[]> {
  return (await db).getAll('identities');
}
export async function saveIdentity(
  vault: Vault,
  secret: string | undefined,
  contacts: Contact[] = [],
) {
  const tx = (await db).transaction(
    ['messages', 'settings', 'contacts', 'rejected', 'identities'],
    'readwrite',
  );
  const previous = (await tx.objectStore('settings').get('vault')) as Vault | undefined;
  if (previous && previous.fingerprint !== vault.fingerprint) {
    await tx.objectStore('identities').put({
      vault: previous,
      secret: await tx.objectStore('settings').get('deviceSecret'),
      contacts: await tx.objectStore('contacts').getAll(),
    });
  }
  const retained: SavedIdentity | undefined =
    previous?.fingerprint === vault.fingerprint
      ? { vault: previous, contacts: await tx.objectStore('contacts').getAll() }
      : await tx.objectStore('identities').get(vault.fingerprint);
  const merged = new Map(contacts.map((contact) => [contact.profile.fingerprint, contact]));
  for (const prior of retained?.contacts || []) {
    const incoming = merged.get(prior.profile.fingerprint);
    if (!incoming) {
      merged.set(prior.profile.fingerprint, prior);
      continue;
    }
    const before = parseProfile(prior.profile.document, prior.profile.fingerprint);
    const after = parseProfile(incoming.profile.document, incoming.profile.fingerprint);
    // Importing the same keys must not erase newer profile checkpoints or local trust decisions.
    merged.set(prior.profile.fingerprint, {
      profile: before.revision >= after.revision ? prior.profile : incoming.profile,
      verified: prior.verified,
    });
  }
  for (const name of ['messages', 'settings', 'contacts', 'rejected'])
    await tx.objectStore(name).clear();
  await tx.objectStore('settings').put(vault, 'vault');
  if (secret) await tx.objectStore('settings').put(secret, 'deviceSecret');
  for (const contact of merged.values())
    await tx.objectStore('contacts').put(contact, contact.profile.fingerprint);
  await tx.objectStore('identities').delete(vault.fingerprint);
  await tx.done;
}

export async function gridSessions(owner: string): Promise<StoredGridSession[]> {
  const connection = await db;
  const range = IDBKeyRange.bound(owner + ':', owner + ':￿');
  return connection.getAll('gridSessions', range);
}
export async function putGridSession(owner: string, session: Session) {
  await (await db).put('gridSessions', session, owner + ':' + session.sid);
}
export async function gridPolicy(owner: string, peer: string): Promise<GridPolicy | undefined> {
  return (await db).get('gridPolicies', owner + ':' + peer);
}
export async function putGridPolicy(owner: string, peer: string, policy: GridPolicy) {
  await (await db).put('gridPolicies', policy, owner + ':' + peer);
}
