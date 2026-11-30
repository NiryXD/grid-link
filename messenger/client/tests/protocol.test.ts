import { describe, expect, it } from 'vitest';
import {
  canonical,
  conversationId,
  parseMessage,
  parseProfile,
  validateSyncPage,
} from '../src/protocol';
const a = 'A'.repeat(40),
  b = 'B'.repeat(40);
const profile = {
  type: 'messenger.profile',
  version: 1,
  identityFingerprint: a,
  username: 'alice',
  displayName: 'Alice',
  revision: 1,
  previousProfileHash: null,
  avatar: null,
  status: '',
};
const row = {
  cursor: '1',
  sender: a,
  recipient: b,
  message_id: '00000000-0000-4000-8000-000000000001',
  ciphertext: 'opaque',
};
const message = {
  type: 'messenger.message',
  version: 1,
  sender: a,
  recipient: b,
  messageId: row.message_id,
  conversationId: conversationId(a, b),
  createdAt: '2026-11-23T12:00:00Z',
  body: 'hello',
};
describe('signed protocol boundaries', () => {
  it('canonicalizes nested object keys while retaining array order and Unicode', () => {
    expect(canonical({ z: 'é\n', a: [{ b: 2, a: 1 }, 3] })).toBe(
      '{"a":[{"a":1,"b":2},3],"z":"é\\n"}',
    );
  });
  it('binds profiles to their exact fingerprint and limits image formats', () => {
    expect(parseProfile(canonical(profile), a).username).toBe('alice');
    expect(() => parseProfile(canonical(profile), b)).toThrow();
    expect(() =>
      parseProfile(canonical({ ...profile, avatar: 'data:image/svg+xml;base64,abc' }), a),
    ).toThrow();
  });
  it('binds messages to sender, recipient, conversation, and message ID', () => {
    expect(parseMessage(canonical(message), row, b).body).toBe('hello');
    for (const change of [
      { sender: b },
      { recipient: a },
      { conversationId: 'other' },
      { messageId: crypto.randomUUID() },
      { body: '' },
      { version: 2 },
    ]) {
      expect(() => parseMessage(canonical({ ...message, ...change }), row, b)).toThrow();
    }
    expect(() => parseMessage(canonical(message), row, 'C'.repeat(40))).toThrow();
  });
  it('checks bounded, ordered sync pages without trusting cursor progression', () => {
    const page = { messages: [row], next_cursor: '1', has_more: false };
    expect(validateSyncPage(page, '0').messages).toHaveLength(1);
    expect(() => validateSyncPage({ ...page, next_cursor: '2' }, '0')).toThrow();
    expect(() => validateSyncPage({ ...page, messages: [row, row] }, '0')).toThrow();
    expect(() =>
      validateSyncPage({ messages: [], next_cursor: '0', has_more: true }, '0'),
    ).toThrow();
    expect(() => validateSyncPage({ ...page, next_cursor: '9223372036854775808' }, '0')).toThrow();
  });
  it('accepts bare public key identities without personal fields', () => {
    expect(
      parseProfile(
        canonical({ ...profile, username: null, displayName: null, status: null, avatar: null }),
        a,
      ).username,
    ).toBeNull();
  });
});
