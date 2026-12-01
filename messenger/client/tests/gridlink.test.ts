import { describe, expect, it } from 'vitest';
import * as pgp from 'openpgp';
import {
  combine,
  complete,
  decode,
  defaultPolicy,
  encode,
  initiate,
  newPsk,
  open,
  respond,
  seal,
} from '../src/gridlink';
import type { DataMessage, Family, GridPolicy, RespMessage } from '../src/gridlink';

const a = 'A'.repeat(40),
  b = 'B'.repeat(40);
const psk = newPsk();

async function handshake(policyA: Partial<GridPolicy> = {}, policyB: Partial<GridPolicy> = {}) {
  const pa = { ...defaultPolicy, psk, ...policyA };
  const pb = { ...defaultPolicy, psk, ...policyB };
  const started = await initiate(a, b, pa);
  const init = decode(encode(started.message));
  if (init?.t !== 'init') throw new Error('bad init');
  const answered = await respond(b, init, pb);
  const resp = decode(encode(answered.message));
  if (resp?.t !== 'resp') throw new Error('bad resp');
  const done = await complete(started.session, resp, pa);
  return { alice: done, bob: answered.session };
}

const ctx = { messageId: crypto.randomUUID(), sender: a, recipient: b };

describe('Grid Link hybrid key exchange', () => {
  it('agrees on one key from both families', async () => {
    const { alice, bob } = await handshake();
    expect(alice.status).toBe('secure');
    expect(alice.families).toEqual(['lattice', 'symmetric']);
    expect(alice.key).toBe(bob.key);
    expect(alice.dk).toBeUndefined();
    const sealed = await seal(alice, ctx, 'open breaker 7');
    expect(await open(bob, ctx, decode(sealed) as DataMessage)).toBe('open breaker 7');
  });

  const failures: [string, Partial<GridPolicy>, Partial<GridPolicy>, Family][] = [
    ['ML-KEM revoked by the initiator', { revoked: ['lattice'] }, {}, 'symmetric'],
    ['PSK revoked by the responder', {}, { revoked: ['symmetric'] }, 'lattice'],
    ['PSK mismatch', {}, { psk: newPsk() }, 'lattice'],
    ['PSK missing', {}, { psk: null }, 'lattice'],
  ];
  for (const [name, pa, pb, expected] of failures) {
    it(`degrades to one family with ${name}`, async () => {
      const { alice, bob } = await handshake(pa, pb);
      expect(alice.families).toEqual([expected]);
      expect(alice.status).toBe('degraded');
      expect(bob.status).toBe('degraded');
      expect(alice.key).toBeDefined();
      expect(alice.key).toBe(bob.key);
    });
  }

  it('fails closed below the minimum family count', async () => {
    const { alice, bob } = await handshake(
      { revoked: ['lattice'], failClosed: true },
      { failClosed: true },
    );
    expect(alice.status).toBe('down');
    expect(bob.status).toBe('down');
    expect(alice.key).toBeUndefined();
    await expect(seal(alice, ctx, 'x')).rejects.toThrow('down');
  });

  it('can require just one family', async () => {
    const policy = { minFamilies: 1, failClosed: true, psk: null };
    const { alice, bob } = await handshake(policy, policy);
    expect(alice.status).toBe('secure');
    expect(alice.families).toEqual(['lattice']);
    expect(alice.key).toBe(bob.key);
  });

  it('goes down with no families left', async () => {
    const { alice } = await handshake({ revoked: ['lattice', 'symmetric'] });
    expect(alice.status).toBe('down');
  });

  it('keeps the key secret while any one secret is unknown to the attacker', async () => {
    const { alice } = await handshake();
    const init = alice.init,
      resp = alice.resp!;
    const real = {
      lattice: crypto.getRandomValues(new Uint8Array(32)),
      symmetric: crypto.getRandomValues(new Uint8Array(32)),
    };
    const base = (await combine(init, resp, real)).key;
    // An attacker who knows one secret and guesses the other gets an unrelated key.
    for (const unknown of ['lattice', 'symmetric'] as const) {
      const guess = { ...real, [unknown]: crypto.getRandomValues(new Uint8Array(32)) };
      expect((await combine(init, resp, guess)).key).not.toBe(base);
    }
  });

  it('binds the key to the handshake transcript and family list', async () => {
    const { alice } = await handshake();
    const secrets = {
      lattice: new Uint8Array(32),
      symmetric: new Uint8Array(32),
    };
    const resp = alice.resp!;
    const base = (await combine(alice.init, resp, secrets)).key;
    const stripped: RespMessage = { ...resp, families: ['lattice'] };
    expect((await combine(alice.init, stripped, secrets)).key).not.toBe(base);
    const swapped: RespMessage = {
      ...resp,
      ct: resp.ct!.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')),
    };
    expect((await combine(alice.init, swapped, secrets)).key).not.toBe(base);
  });

  it('rejects responses that use a family the initiator revoked', async () => {
    const pa = { ...defaultPolicy, psk, revoked: ['lattice'] as Family[] };
    const started = await initiate(a, b, pa);
    const forged: RespMessage = {
      t: 'resp',
      v: 2,
      sid: started.message.sid,
      from: b,
      to: a,
      ct: null,
      families: ['lattice', 'symmetric'],
    };
    await expect(complete(started.session, forged, pa)).rejects.toThrow('revoked');
  });

  it('rejects a response after the local pre-shared key changes', async () => {
    const policy = { ...defaultPolicy, psk };
    const started = await initiate(a, b, policy);
    const { message } = await respond(b, started.message, policy);
    await expect(complete(started.session, message, { ...policy, psk: newPsk() })).rejects.toThrow(
      'changed during the handshake',
    );
  });

  it('reads prior data frames while refusing prior handshakes', async () => {
    const { alice } = await handshake();
    const newData = decode(await seal(alice, ctx, 'saved message')) as DataMessage;
    const oldData = decode('gridlink1:' + JSON.stringify({ ...newData, v: 1 })) as DataMessage;
    expect(await open({ sid: alice.sid, key: alice.key }, ctx, oldData)).toBe('saved message');
    expect(() => decode('gridlink1:' + JSON.stringify({ ...alice.init, v: 1 }))).toThrow(
      'Older Grid Link handshake',
    );
    expect(() => decode(encode({ ...alice.init, min: 3 }))).toThrow('Malformed');
  });

  it('binds sealed messages to their message ID, sender and recipient', async () => {
    const { alice, bob } = await handshake();
    const sealed = decode(await seal(alice, ctx, 'trip line 4')) as DataMessage;
    for (const change of [{ messageId: crypto.randomUUID() }, { sender: b }, { recipient: a }])
      await expect(open(bob, { ...ctx, ...change }, sealed)).rejects.toThrow();
    const tampered = { ...sealed, c: sealed.c.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')) };
    await expect(open(bob, ctx, tampered)).rejects.toThrow();
  });

  it('rejects malformed Grid Link bodies', () => {
    expect(decode('hello')).toBeNull();
    expect(() => decode('gridlink2:{"t":"data","v":2,"sid":"x","n":"","c":""}')).toThrow();
    expect(() =>
      decode(
        'gridlink2:{"t":"resp","v":2,"sid":"' +
          crypto.randomUUID() +
          '","from":"' +
          a +
          '","to":"' +
          b +
          '","ct":null,"families":["lattice","lattice"]}',
      ),
    ).toThrow();
  });

  it('carries the whole exchange inside signed, encrypted OpenPGP messages', async () => {
    const keys = await Promise.all(
      ['Alice', 'Bob'].map((name) =>
        pgp.generateKey({
          type: 'ecc',
          curve: 'curve25519Legacy',
          userIDs: [{ name }],
          format: 'object',
        }),
      ),
    );
    const [ka, kb] = keys;
    async function relay(body: string, from: typeof ka, to: typeof kb) {
      const armored = await pgp.encrypt({
        message: await pgp.createMessage({ text: body }),
        encryptionKeys: [from.publicKey, to.publicKey],
        signingKeys: from.privateKey,
      });
      const result = await pgp.decrypt({
        message: await pgp.readMessage({ armoredMessage: armored }),
        decryptionKeys: to.privateKey,
        verificationKeys: from.publicKey,
        expectSigned: true,
      });
      return { body: result.data as string, size: armored.length };
    }
    const pa = { ...defaultPolicy, psk };
    const started = await initiate(a, b, pa);
    const init = decode((await relay(encode(started.message), ka, kb)).body);
    const answered = await respond(b, init as never, pa);
    const resp = decode((await relay(encode(answered.message), kb, ka)).body);
    const alice = await complete(started.session, resp as RespMessage, pa);
    const sealed = await relay(await seal(alice, ctx, 'shed load at substation 12'), ka, kb);
    expect(await open(answered.session, ctx, decode(sealed.body) as DataMessage)).toBe(
      'shed load at substation 12',
    );
  });
});
