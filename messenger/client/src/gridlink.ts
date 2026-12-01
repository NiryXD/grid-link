// Grid Link: a hybrid key exchange that draws a session key from two independent
// families, so the key stays secret while ANY one of them holds:
//
//   lattice    ML-KEM-768 (FIPS 203), fresh ephemeral key pair per session
//   symmetric  a pre-shared 256-bit key loaded at commissioning (Grover leaves 128-bit strength)
//
// Handshake messages travel as ordinary messenger messages, so they are signed by both identity
// keys and bound to sender, recipient and message ID by the existing protocol. Message bodies
// are then sealed with AES-256-GCM under the session key inside the OpenPGP envelope; recorded
// ciphertext stays confidential even if RSA is later broken, as long as one family survives.
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { canonical, fingerprintPattern, uuidPattern } from './protocol';

export type Family = 'lattice' | 'symmetric';
export const families = ['lattice', 'symmetric'] as const;
export const familyLabel: Record<Family, string> = {
  lattice: 'ML-KEM-768',
  symmetric: 'Pre-shared key',
};
const prefix = 'gridlink2:';
const legacyPrefix = 'gridlink1:';
export const isGridBody = (body: string) =>
  body.startsWith(prefix) || body.startsWith(legacyPrefix);

/** What an operator edits to move a link between families. */
export interface GridPolicy {
  psk: string | null;
  revoked: Family[];
  minFamilies: number;
  /** Refuse to send when fewer than minFamilies are available, instead of running degraded. */
  failClosed: boolean;
}
export const defaultPolicy: GridPolicy = {
  psk: null,
  revoked: [],
  minFamilies: 2,
  failClosed: false,
};

export interface InitMessage {
  t: 'init';
  v: 2;
  sid: string;
  from: string;
  to: string;
  ek: string;
  psk: string | null;
  revoked: Family[];
  min: number;
}
export interface RespMessage {
  t: 'resp';
  v: 2;
  sid: string;
  from: string;
  to: string;
  ct: string | null;
  families: Family[];
}
export interface DataMessage {
  t: 'data';
  v: 1 | 2;
  sid: string;
  n: string;
  c: string;
}
export type GridMessage = InitMessage | RespMessage | DataMessage;

export type LinkStatus = 'pending' | 'secure' | 'degraded' | 'down';
export interface SourceNote {
  family: Family;
  ok: boolean;
  detail: string;
}
export interface Session {
  sid: string;
  peer: string;
  role: 'initiator' | 'responder';
  createdAt: string;
  status: LinkStatus;
  families: Family[];
  notes: SourceNote[];
  init: InitMessage;
  resp?: RespMessage;
  /** Initiator's ML-KEM decapsulation key, kept only until the response arrives. */
  dk?: string;
  key?: string;
  keyFingerprint?: string;
}

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const hex = (bytes: Uint8Array) => [...bytes].map((n) => n.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

export function parsePsk(text: string): Uint8Array {
  const clean = text.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) throw new Error('A pre-shared key is 64 hex characters');
  return Uint8Array.from(clean.match(/../g)!, (h) => parseInt(h, 16));
}
export const newPsk = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Identifies a PSK so both ends can tell they hold the same one without revealing it. */
export async function pskId(psk: Uint8Array) {
  return hex(await sha256(concat(enc.encode('gridlink-v1 psk-id\0'), psk))).slice(0, 16);
}

export function encode(message: GridMessage) {
  return prefix + canonical(message);
}

const familyList = (value: unknown): value is Family[] =>
  Array.isArray(value) &&
  value.every((f) => families.includes(f)) &&
  new Set(value).size === value.length;
const b64Field = (value: unknown, max: number) =>
  typeof value === 'string' && value.length <= max && /^[A-Za-z0-9+/]*={0,2}$/.test(value);

export function decode(body: string): GridMessage | null {
  if (!isGridBody(body)) return null;
  const legacy = body.startsWith(legacyPrefix);
  const m = JSON.parse(body.slice(prefix.length));
  const validHeader =
    m && m.v === (legacy ? 1 : 2) && typeof m.sid === 'string' && uuidPattern.test(m.sid);
  if (validHeader && m.t === 'data' && b64Field(m.n, 16) && b64Field(m.c, 11000)) return m;
  if (legacy && validHeader && (m.t === 'init' || m.t === 'resp'))
    throw new Error('Older Grid Link handshake. Establish a new session.');
  const ok =
    !legacy &&
    validHeader &&
    typeof m.from === 'string' &&
    typeof m.to === 'string' &&
    fingerprintPattern.test(m.from) &&
    fingerprintPattern.test(m.to) &&
    (m.t === 'init'
      ? Object.keys(m).length === 9 &&
        b64Field(m.ek, 1580) &&
        (m.psk === null || (typeof m.psk === 'string' && /^[0-9a-f]{16}$/.test(m.psk))) &&
        familyList(m.revoked) &&
        Number.isSafeInteger(m.min) &&
        m.min >= 1 &&
        m.min <= families.length
      : m.t === 'resp' &&
        Object.keys(m).length === 7 &&
        (m.ct === null || b64Field(m.ct, 1452)) &&
        familyList(m.families));
  if (!ok) throw new Error('Malformed Grid Link message');
  return m;
}

function statusFor(count: number, policy: Pick<GridPolicy, 'minFamilies' | 'failClosed'>) {
  if (count === 0) return 'down';
  if (count >= policy.minFamilies) return 'secure';
  return policy.failClosed ? 'down' : 'degraded';
}

/**
 * The combiner. Every available secret goes in, each labelled and length-prefixed, so the
 * output is unpredictable while any one input is. The salt is a hash of the whole handshake
 * (both identities, the ML-KEM public key and ciphertext, and the agreed family list), which
 * binds the key to this exact exchange and makes a stripped family list derive a different key.
 */
export async function combine(
  init: InitMessage,
  resp: RespMessage,
  secrets: Partial<Record<Family, Uint8Array>>,
) {
  const parts: Uint8Array[] = [];
  for (const family of families) {
    if (!resp.families.includes(family)) continue;
    const secret = secrets[family];
    if (!secret) throw new Error(`Missing ${family} secret`);
    parts.push(
      enc.encode(family + '\0'),
      new Uint8Array([secret.length >> 8, secret.length & 255]),
      secret,
    );
  }
  const transcript = await sha256(enc.encode(canonical({ init, resp })));
  const ikm = await crypto.subtle.importKey(
    'raw',
    concat(...parts) as BufferSource,
    'HKDF',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: transcript as BufferSource,
      info: enc.encode('gridlink-v2 session key|' + resp.families.join(',')),
    },
    ikm,
    256,
  );
  const key = new Uint8Array(bits);
  return { key: b64(key), keyFingerprint: hex(await sha256(key)).slice(0, 16) };
}

/** Control center side: start a session. Returns the session to persist and the message to send. */
export async function initiate(
  self: string,
  peer: string,
  policy: GridPolicy,
): Promise<{ session: Session; message: InitMessage }> {
  const { publicKey, secretKey } = ml_kem768.keygen();
  const notes: SourceNote[] = [];
  let pskTag: string | null = null;
  if (policy.revoked.includes('symmetric'))
    notes.push({ family: 'symmetric', ok: false, detail: 'revoked by policy' });
  else if (!policy.psk) notes.push({ family: 'symmetric', ok: false, detail: 'no key configured' });
  else pskTag = await pskId(parsePsk(policy.psk));
  const message: InitMessage = {
    t: 'init',
    v: 2,
    sid: crypto.randomUUID(),
    from: self,
    to: peer,
    ek: b64(publicKey),
    psk: pskTag,
    revoked: [...policy.revoked].sort(),
    min: policy.minFamilies,
  };
  const session: Session = {
    sid: message.sid,
    peer,
    role: 'initiator',
    createdAt: new Date().toISOString(),
    status: 'pending',
    families: [],
    notes,
    init: message,
    dk: b64(secretKey),
  };
  return { session, message };
}

/** Substation side: answer an init with whatever families both ends can still use. */
export async function respond(
  self: string,
  init: InitMessage,
  policy: GridPolicy,
): Promise<{ session: Session; message: RespMessage }> {
  if (init.to !== self) throw new Error('Grid Link request addressed to another identity');
  const revoked = new Set([...policy.revoked, ...init.revoked]);
  const secrets: Partial<Record<Family, Uint8Array>> = {};
  const notes: SourceNote[] = [];
  let ct: string | null = null;
  if (revoked.has('lattice'))
    notes.push({ family: 'lattice', ok: false, detail: 'revoked by policy' });
  else {
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(unb64(init.ek));
    ct = b64(cipherText);
    secrets.lattice = sharedSecret;
    notes.push({ family: 'lattice', ok: true, detail: `public key 1184 B, ciphertext 1088 B` });
  }
  if (revoked.has('symmetric'))
    notes.push({ family: 'symmetric', ok: false, detail: 'revoked by policy' });
  else if (!init.psk || !policy.psk)
    notes.push({ family: 'symmetric', ok: false, detail: 'not configured on both ends' });
  else {
    const psk = parsePsk(policy.psk);
    if ((await pskId(psk)) !== init.psk)
      notes.push({ family: 'symmetric', ok: false, detail: 'pre-shared keys do not match' });
    else {
      secrets.symmetric = psk;
      notes.push({ family: 'symmetric', ok: true, detail: '256-bit commissioning key' });
    }
  }
  const used = families.filter((f) => secrets[f]);
  const min = Math.max(policy.minFamilies, init.min);
  const status = statusFor(used.length, { minFamilies: min, failClosed: policy.failClosed });
  const message: RespMessage = {
    t: 'resp',
    v: 2,
    sid: init.sid,
    from: self,
    to: init.from,
    ct,
    families: status === 'down' ? [] : used,
  };
  const session: Session = {
    sid: init.sid,
    peer: init.from,
    role: 'responder',
    createdAt: new Date().toISOString(),
    status,
    families: message.families,
    notes,
    init,
    resp: message,
    ...(status === 'down' ? {} : await combine(init, message, secrets)),
  };
  return { session, message };
}

/** Control center side: finish the session from the substation's answer. */
export async function complete(
  session: Session,
  resp: RespMessage,
  policy: GridPolicy,
): Promise<Session> {
  const { init } = session;
  if (session.role !== 'initiator' || resp.sid !== init.sid) throw new Error('Unexpected response');
  if (resp.from !== init.to || resp.to !== init.from) throw new Error('Response identities differ');
  const secrets: Partial<Record<Family, Uint8Array>> = {};
  for (const family of resp.families) {
    if (policy.revoked.includes(family) || init.revoked.includes(family))
      throw new Error(`Peer used revoked family ${family}`);
    if (family === 'lattice') {
      if (!resp.ct || !session.dk) throw new Error('Missing ML-KEM ciphertext');
      secrets.lattice = ml_kem768.decapsulate(unb64(resp.ct), unb64(session.dk));
    } else {
      if (!init.psk || !policy.psk)
        throw new Error('Peer used a pre-shared key that was not offered');
      const psk = parsePsk(policy.psk);
      if ((await pskId(psk)) !== init.psk)
        throw new Error('The pre-shared key changed during the handshake');
      secrets.symmetric = psk;
    }
  }
  const status = statusFor(resp.families.length, {
    minFamilies: Math.max(policy.minFamilies, init.min),
    failClosed: policy.failClosed,
  });
  const notes = [
    ...session.notes.filter((n) => !n.ok),
    ...resp.families.map((family) => ({ family, ok: true, detail: 'agreed with peer' })),
  ];
  const { dk: _dk, ...rest } = session;
  return {
    ...rest,
    resp,
    status,
    families: resp.families,
    notes,
    ...(status === 'down' ? {} : await combine(init, resp, secrets)),
  };
}

export interface MessageContext {
  messageId: string;
  sender: string;
  recipient: string;
}
const aad = (sid: string, context: MessageContext) => enc.encode(canonical({ sid, ...context }));
const aesKey = (key: string, use: KeyUsage) =>
  crypto.subtle.importKey('raw', unb64(key) as BufferSource, 'AES-GCM', false, [use]);

export async function seal(session: Session, context: MessageContext, plaintext: string) {
  if (!session.key || session.status === 'down') throw new Error('Grid Link is down');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(session.sid, context) as BufferSource },
    await aesKey(session.key, 'encrypt'),
    enc.encode(plaintext),
  );
  return encode({
    t: 'data',
    v: 2,
    sid: session.sid,
    n: b64(iv),
    c: b64(new Uint8Array(ciphertext)),
  });
}

export async function open(
  session: Pick<Session, 'sid' | 'key'>,
  context: MessageContext,
  message: DataMessage,
) {
  if (!session.key || message.sid !== session.sid)
    throw new Error('No Grid Link key for this message');
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: unb64(message.n) as BufferSource,
      additionalData: aad(session.sid, context) as BufferSource,
    },
    await aesKey(session.key, 'decrypt'),
    unb64(message.c) as BufferSource,
  );
  return new TextDecoder().decode(plaintext);
}
