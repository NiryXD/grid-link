import { describe, expect, it } from 'vitest';
import { contactLink, contactTarget, profileMatchesSearch } from '../src/contacts';
const fingerprint = 'A'.repeat(40),
  origin = 'https://messenger.example';
describe('contact links and people search', () => {
  it('resolves shared links while treating ordinary text as names', () => {
    const link = contactLink(fingerprint, origin);
    expect(contactTarget(link, origin)).toEqual({ fingerprint });
    expect(contactTarget('@Alice', origin)).toEqual({ query: '@Alice' });
    expect(contactTarget('Alice Smith', origin)).toEqual({ query: 'Alice Smith' });
    expect(contactTarget(fingerprint, origin)).toEqual({ query: fingerprint });
  });
  it('checks matches against signed profile fields', () => {
    const person = { username: 'asmith', displayName: 'Alice Smith' };
    expect(profileMatchesSearch(person, 'alice')).toBe(true);
    expect(profileMatchesSearch(person, '@asmith')).toBe(true);
    expect(profileMatchesSearch(person, '@alice')).toBe(false);
    expect(profileMatchesSearch(person, 'bob')).toBe(false);
    expect(profileMatchesSearch({ username: null, displayName: null }, 'alice')).toBe(false);
  });
  it('rejects foreign servers and malformed contact links', () => {
    expect(() => contactTarget(contactLink(fingerprint, 'https://other.example'), origin)).toThrow(
      'different',
    );
    for (const text of [
      origin + '/?contact=forged',
      'javascript:alert(1)',
      'ftp://other.example',
      '',
    ])
      expect(() => contactTarget(text, origin)).toThrow();
  });
});
