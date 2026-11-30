import { fingerprintPattern } from './protocol';

export function contactLink(fingerprint: string, origin: string): string {
  if (!fingerprintPattern.test(fingerprint)) throw new Error('Invalid account');
  const link = new URL('/', origin);
  link.searchParams.set('contact', fingerprint);
  return link.toString();
}
export function contactTarget(
  input: string,
  origin: string,
): { fingerprint: string } | { query: string } {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) {
    const link = new URL(text);
    if (link.origin !== new URL(origin).origin)
      throw new Error('This contact link belongs to a different Messenger site.');
    const fingerprint = link.searchParams.get('contact') || '';
    if (!fingerprintPattern.test(fingerprint)) throw new Error('This contact link is invalid.');
    return { fingerprint };
  }
  if (
    !text ||
    text.length > 64 ||
    Array.from(text).some((character) => character.codePointAt(0)! < 32) ||
    /:\/\//.test(text) ||
    text.startsWith('javascript:')
  )
    throw new Error('Enter a username or display name.');
  return { query: text };
}
export function profileMatchesSearch(
  profile: { username: string | null; displayName: string | null },
  input: string,
) {
  const query = input.trim().replace(/^@/, '').toLowerCase();
  return (
    query.length > 0 &&
    (!!profile.username?.toLowerCase().includes(query) ||
      (!input.trim().startsWith('@') && !!profile.displayName?.toLowerCase().includes(query)))
  );
}
