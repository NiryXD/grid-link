import * as pgp from 'openpgp';
import { mkdir, writeFile } from 'node:fs/promises';
// Publicly known, test-only identities. Never use these keys outside tests.
await mkdir('../server/test/fixtures', { recursive: true });
for (const username of ['alice', 'bob', 'eve']) {
  const { publicKey, privateKey } = await pgp.generateKey({
    type: 'rsa',
    rsaBits: 4096,
    userIDs: [{ name: `TEST ONLY ${username}` }],
    passphrase: 'test-only-passphrase',
    format: 'armored',
  });
  const fingerprint = (await pgp.readKey({ armoredKey: publicKey })).getFingerprint().toUpperCase();
  const key = await pgp.decryptKey({
    privateKey: await pgp.readPrivateKey({ armoredKey: privateKey }),
    passphrase: 'test-only-passphrase',
  });
  const document = JSON.stringify({
    type: 'messenger.profile',
    version: 1,
    identityFingerprint: fingerprint,
    revision: 1,
    previousProfileHash: null,
    username,
    displayName: username,
    status: '',
    avatar: null,
  });
  const signature = await pgp.sign({
    message: await pgp.createMessage({ text: document }),
    signingKeys: key,
    detached: true,
  });
  await writeFile(
    `../server/test/fixtures/${username}.json`,
    JSON.stringify(
      { fingerprint, public_key: publicKey, private_key: privateKey, document, signature },
      null,
      2,
    ),
  );
}
