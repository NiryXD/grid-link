export interface ProfileData {
  type: 'messenger.profile';
  version: 1;
  identityFingerprint: string;
  revision: number;
  previousProfileHash: string | null;
  username: string | null;
  displayName: string | null;
  status: string | null;
  avatar: string | null;
}
export interface SignedProfile {
  fingerprint: string;
  public_key: string;
  document: string;
  signature: string;
}
export interface Contact {
  profile: SignedProfile;
  verified: boolean;
}
export interface Vault {
  registered?: boolean;
  fingerprint: string;
  publicKey: string;
  privateKey: string;
  revocationCertificate: string;
}
export interface MessageData {
  type: 'messenger.message';
  version: 1;
  messageId: string;
  conversationId: string;
  sender: string;
  recipient: string;
  createdAt: string;
  body: string;
}
export interface StoredMessage {
  cursor: string;
  sender: string;
  recipient: string;
  message_id: string;
  ciphertext: string;
}
export interface OpenMessage extends StoredMessage {
  data: MessageData;
}
export const fingerprintPattern = /^[A-F0-9]{40}$/;
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Canonical encoding for this protocol's strings, integers, arrays and objects.
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const result = JSON.stringify(value);
    if (result === undefined) throw new Error('Unsupported signed value');
    return result;
  }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item))
      .join(',') +
    '}'
  );
}
export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
}
export function conversationId(a: string, b: string) {
  return [a, b].sort().join(':');
}
export function parseProfile(document: string, fingerprint: string): ProfileData {
  const p = JSON.parse(document);
  if (
    p.type !== 'messenger.profile' ||
    p.version !== 1 ||
    p.identityFingerprint !== fingerprint ||
    !fingerprintPattern.test(fingerprint) ||
    !Number.isSafeInteger(p.revision) ||
    p.revision < 1 ||
    !(p.previousProfileHash === null || /^[a-f0-9]{64}$/.test(p.previousProfileHash)) ||
    !(
      p.username === null ||
      (typeof p.username === 'string' && /^[a-z0-9_]{3,24}$/.test(p.username))
    ) ||
    !(
      p.displayName === null ||
      (typeof p.displayName === 'string' && p.displayName.length >= 1 && p.displayName.length <= 64)
    ) ||
    !(p.status === null || (typeof p.status === 'string' && p.status.length <= 160)) ||
    !(
      p.avatar === null ||
      (typeof p.avatar === 'string' &&
        p.avatar.length <= 350000 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.avatar))
    )
  ) {
    throw new Error('Invalid signed profile');
  }
  return p;
}
export function parseMessage(document: string, row: StoredMessage, self: string): MessageData {
  const p = JSON.parse(document);
  if (
    p.type !== 'messenger.message' ||
    p.version !== 1 ||
    p.messageId !== row.message_id ||
    !uuidPattern.test(p.messageId) ||
    p.sender !== row.sender ||
    p.recipient !== row.recipient ||
    !fingerprintPattern.test(p.sender) ||
    !fingerprintPattern.test(p.recipient) ||
    p.sender === p.recipient ||
    (p.sender !== self && p.recipient !== self) ||
    p.conversationId !== conversationId(p.sender, p.recipient) ||
    typeof p.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(p.createdAt)) ||
    typeof p.body !== 'string' ||
    p.body.length < 1 ||
    p.body.length > 8000
  ) {
    throw new Error('Message signature context does not match its delivery envelope');
  }
  return p;
}

export interface SyncPage {
  messages: StoredMessage[];
  next_cursor: string;
  has_more: boolean;
}
export function validateSyncPage(value: unknown, after: string): SyncPage {
  const page = value as SyncPage;
  const cursorValid = (value: unknown): value is string =>
    typeof value === 'string' &&
    /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    BigInt(value) < 9223372036854775807n;
  if (
    !page ||
    !Array.isArray(page.messages) ||
    page.messages.length > 100 ||
    typeof page.has_more !== 'boolean' ||
    page.has_more !== (page.messages.length === 100) ||
    !cursorValid(page.next_cursor) ||
    !cursorValid(after)
  )
    throw new Error('Invalid sync page');
  let previous = after;
  for (const row of page.messages) {
    if (
      !row ||
      !cursorValid(row.cursor) ||
      BigInt(row.cursor) <= BigInt(previous) ||
      typeof row.sender !== 'string' ||
      !fingerprintPattern.test(row.sender) ||
      typeof row.recipient !== 'string' ||
      !fingerprintPattern.test(row.recipient) ||
      typeof row.message_id !== 'string' ||
      !uuidPattern.test(row.message_id) ||
      typeof row.ciphertext !== 'string' ||
      row.ciphertext.length > 131072
    ) {
      throw new Error('Invalid sync envelope');
    }
    previous = row.cursor;
  }
  if (page.next_cursor !== previous) throw new Error('Invalid sync cursor progression');
  return page;
}
