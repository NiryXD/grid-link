/// <reference lib="webworker" />
import * as pgp from 'openpgp';
import { canonical, parseProfile, parseMessage } from './protocol';
import type { Vault, SignedProfile, StoredMessage } from './protocol';

// Bound decompression of untrusted encrypted packets and require RSA-4096 throughout.
pgp.config.maxDecompressedMessageSize = 65536;
pgp.config.minRSABits = 4096;

let privateKey: pgp.PrivateKey | undefined;
let ownPublic: pgp.PublicKey | undefined;

async function sign(document: string) {
  if (!privateKey) throw new Error('Identity is locked');
  return pgp.sign({
    message: await pgp.createMessage({ text: document }),
    signingKeys: privateKey,
    detached: true,
    format: 'armored',
  });
}
async function verify(document: string, signature: string, publicKey: string, expected: string) {
  const key = await pgp.readKey({ armoredKey: publicKey });
  if (key.getFingerprint().toUpperCase() !== expected)
    throw new Error('Public key fingerprint mismatch');
  await key.verifyPrimaryKey();
  const result = await pgp.verify({
    message: await pgp.createMessage({ text: document }),
    signature: await pgp.readSignature({ armoredSignature: signature }),
    verificationKeys: key,
  });
  if (result.signatures.length !== 1) throw new Error('Exactly one valid signature is required');
  await result.signatures[0].verified;
  return true;
}
const methods = {
  async generate(passphrase: string): Promise<Vault> {
    if (passphrase.length < 12) throw new Error('Use a passphrase of at least 12 characters');
    const result = await pgp.generateKey({
      type: 'rsa',
      rsaBits: 4096,
      userIDs: [{ name: 'Messenger identity' }],
      passphrase,
      format: 'armored',
    });
    const key = await pgp.readKey({ armoredKey: result.publicKey });
    return {
      fingerprint: key.getFingerprint().toUpperCase(),
      publicKey: result.publicKey,
      privateKey: result.privateKey,
      revocationCertificate: result.revocationCertificate,
    };
  },
  async importKey(armored: string, passphrase: string, localSecret: string): Promise<Vault> {
    const parsed = await pgp.readPrivateKey({ armoredKey: armored });
    const key = parsed.isDecrypted()
      ? parsed
      : await pgp.decryptKey({ privateKey: parsed, passphrase });
    if (key.getAlgorithmInfo().bits !== 4096 || !key.getAlgorithmInfo().algorithm.startsWith('rsa'))
      throw new Error('An RSA-4096 private key is required');
    await key.verifyPrimaryKey();
    await key.getSigningKey();
    await key.getEncryptionKey();
    const encrypted = await pgp.encryptKey({ privateKey: key, passphrase: localSecret });
    privateKey = key;
    ownPublic = key.toPublic();
    return {
      fingerprint: key.getFingerprint().toUpperCase(),
      publicKey: ownPublic.armor(),
      privateKey: encrypted.armor(),
      revocationCertificate: '',
    };
  },
  async rewrap(passphrase: string) {
    if (!privateKey) throw new Error('Identity is locked');
    if (!passphrase) return privateKey.armor();
    const encrypted = await pgp.encryptKey({ privateKey, passphrase });
    return encrypted.armor();
  },
  async unlock(vault: Vault, passphrase: string) {
    const encrypted = await pgp.readPrivateKey({ armoredKey: vault.privateKey });
    const candidate = encrypted.isDecrypted()
      ? encrypted
      : await pgp.decryptKey({ privateKey: encrypted, passphrase });
    const pub = await pgp.readKey({ armoredKey: vault.publicKey });
    if (
      candidate.getFingerprint().toUpperCase() !== vault.fingerprint ||
      pub.getFingerprint() !== candidate.getFingerprint()
    ) {
      throw new Error('Private and public keys do not match');
    }
    await candidate.verifyPrimaryKey();
    privateKey = candidate;
    ownPublic = pub;
    return true;
  },
  sign,
  async profile(profile: SignedProfile) {
    await verify(profile.document, profile.signature, profile.public_key, profile.fingerprint);
    return parseProfile(profile.document, profile.fingerprint);
  },
  async verifyBackup(document: string, signature: string, vault: Vault) {
    return verify(document, signature, vault.publicKey, vault.fingerprint);
  },
  async encrypt(data: unknown, recipient: SignedProfile) {
    if (!privateKey || !ownPublic) throw new Error('Identity is locked');
    await methods.profile(recipient);
    return pgp.encrypt({
      message: await pgp.createMessage({ text: canonical(data) }),
      encryptionKeys: [ownPublic, await pgp.readKey({ armoredKey: recipient.public_key })],
      signingKeys: privateKey,
      format: 'armored',
    });
  },
  async decrypt(row: StoredMessage, sender: SignedProfile) {
    if (typeof row.ciphertext !== 'string' || row.ciphertext.length > 131072)
      throw new Error('Invalid ciphertext size');
    if (sender.fingerprint !== row.sender) throw new Error('Unexpected sender key');
    if (!privateKey) throw new Error('Identity is locked');
    await methods.profile(sender);
    const result = await pgp.decrypt({
      message: await pgp.readMessage({ armoredMessage: row.ciphertext }),
      decryptionKeys: privateKey,
      verificationKeys: await pgp.readKey({ armoredKey: sender.public_key }),
      expectSigned: true,
      format: 'utf8',
    });
    if (result.signatures.length !== 1) throw new Error('Missing or unexpected message signatures');
    await result.signatures[0].verified;
    return parseMessage(result.data, row, privateKey.getFingerprint().toUpperCase());
  },
};
self.onmessage = async ({ data: { id, method, args } }) => {
  try {
    const fn = methods[method as keyof typeof methods] as (...args: unknown[]) => Promise<unknown>;
    if (!fn) throw new Error('Unknown crypto operation');
    self.postMessage({ id, result: await fn(...args) });
  } catch (error) {
    self.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Cryptographic operation failed',
    });
  }
};
