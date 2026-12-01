import { describe, expect, it } from 'vitest';
import * as pgp from 'openpgp';
import { defaultFiber, runBB84, secretFraction } from '../src/bb84';
import type { FiberConfig } from '../src/bb84';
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
import type { DataMessage, Family, GridPolicy, QkdClient, RespMessage } from '../src/gridlink';

const a = 'A'.repeat(40),
  b = 'B'.repeat(40);
const psk = newPsk();

// In-process stand-in for the KME pair in qkd-sim/server.ts.
function kme(fiber: Partial<FiberConfig> = {}) {
  const store = new Map<string, Uint8Array>();
  const client: QkdClient = {
    async getKey() {
      const run = await runBB84({ ...defaultFiber, ...fiber });
      if (!run.ok) throw new Error(run.reason);
      const keyId = crypto.randomUUID();
      store.set(keyId, run.key!);
      return { keyId, key: run.key! };
    },
    async getKeyById(_peer, keyId) {
      const key = store.get(keyId);
      if (!key) throw new Error('QKD key not found');
      store.delete(keyId);
      return key;
    },
  };
  return client;
}

async function handshake(
  policyA: Partial<GridPolicy> = {},
  policyB: Partial<GridPolicy> = {},
  link: QkdClient | null = kme(),
) {
  const qkd = link ?? undefined;
  const pa = { ...defaultPolicy, psk, ...policyA };
  const pb = { ...defaultPolicy, psk, ...policyB };
  const started = await initiate(a, b, pa, qkd);
  const init = decode(encode(started.message));
  if (init?.t !== 'init') throw new Error('bad init');
  const answered = await respond(b, init, pb, qkd);
  const resp = decode(encode(answered.message));
  if (resp?.t !== 'resp') throw new Error('bad resp');
  const done = await complete(started.session, resp, pa);
  return { alice: done, bob: answered.session };
}

const ctx = { messageId: crypto.randomUUID(), sender: a, recipient: b };

describe('BB84 simulation', () => {
  it('passes a quiet fiber and catches a heavy tap', async () => {
    const quiet = await runBB84();
    expect(quiet.ok).toBe(true);
    expect(quiet.key).toHaveLength(32);
    const tapped = await runBB84({ ...defaultFiber, spy: 1 });
    expect(tapped.ok).toBe(false);
    expect(tapped.qber).toBeGreaterThan(0.15);
  });
  it('charges the secret fraction for errors', () => {
    expect(secretFraction(0)).toBe(1);
    expect(secretFraction(0.11)).toBeLessThan(0.01);
  });
});

describe('Grid Link hybrid key exchange', () => {
  it('agrees on one key from all three families on a normal day', async () => {
    const { alice, bob } = await handshake();
    expect(alice.status).toBe('secure');
    expect(alice.families).toEqual(['lattice', 'symmetric', 'physics']);
    expect(alice.key).toBe(bob.key);
    expect(alice.dk).toBeUndefined();
    const sealed = await seal(alice, ctx, 'open breaker 7');
    expect(await open(bob, ctx, decode(sealed) as DataMessage)).toBe('open breaker 7');
  });

  const failures: [string, Partial<GridPolicy>, Partial<GridPolicy>, QkdClient | null, Family[]][] =
    [
      ['fiber tapped (QKD alarm)', {}, {}, kme({ spy: 0.6 }), ['lattice', 'symmetric']],
      [
        'lattice broken, revoked by operator',
        { revoked: ['lattice'] },
        {},
        kme(),
        ['symmetric', 'physics'],
      ],
      [
        'PSK leaked, revoked by operator',
        {},
        { revoked: ['symmetric'] },
        kme(),
        ['lattice', 'physics'],
      ],
      ['PSK mismatch at substation', {}, { psk: newPsk() }, kme(), ['lattice', 'physics']],
      ['no QKD fiber on this link', {}, {}, null, ['lattice', 'symmetric']],
    ];
  for (const [name, pa, pb, qkd, expected] of failures) {
    it(`stays secure on two families when ${name}`, async () => {
      const { alice, bob } = await handshake(pa, pb, qkd);
      expect(alice.families).toEqual(expected);
      expect(alice.status).toBe('secure');
      expect(alice.key).toBe(bob.key);
    });
  }

  it('runs degraded on one family, or refuses when failing closed', async () => {
    const degraded = await handshake({ revoked: ['lattice'] }, {}, kme({ spy: 0.6 }));
    expect(degraded.alice.status).toBe('degraded');
    expect(degraded.alice.families).toEqual(['symmetric']);
    const closed = await handshake(
      { revoked: ['lattice'], failClosed: true },
      { failClosed: true },
      kme({ spy: 0.6 }),
    );
    expect(closed.alice.status).toBe('down');
    expect(closed.alice.key).toBeUndefined();
    await expect(seal(closed.alice, ctx, 'x')).rejects.toThrow('down');
  });

  it('goes down with no families left', async () => {
    const { alice } = await handshake({ revoked: ['lattice', 'symmetric'] }, {}, null);
    expect(alice.status).toBe('down');
  });

  it('keeps the key secret while any one secret is unknown to the attacker', async () => {
    const { alice } = await handshake();
    const init = alice.init,
      resp = alice.resp!;
    const real = {
      lattice: crypto.getRandomValues(new Uint8Array(32)),
      symmetric: crypto.getRandomValues(new Uint8Array(32)),
      physics: crypto.getRandomValues(new Uint8Array(32)),
    };
    const base = (await combine(init, resp, real)).key;
    // An attacker who knows two of the secrets and guesses the third gets an unrelated key.
    for (const unknown of ['lattice', 'symmetric', 'physics'] as Family[]) {
      const guess = { ...real, [unknown]: crypto.getRandomValues(new Uint8Array(32)) };
      expect((await combine(init, resp, guess)).key).not.toBe(base);
    }
  });

  it('binds the key to the handshake transcript and family list', async () => {
    const { alice } = await handshake();
    const secrets = {
      lattice: new Uint8Array(32),
      symmetric: new Uint8Array(32),
      physics: new Uint8Array(32),
    };
    const resp = alice.resp!;
    const base = (await combine(alice.init, resp, secrets)).key;
    const stripped: RespMessage = { ...resp, families: ['lattice', 'symmetric'] };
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
      v: 1,
      sid: started.message.sid,
      from: b,
      to: a,
      ct: null,
      families: ['lattice', 'symmetric'],
    };
    await expect(complete(started.session, forged, pa)).rejects.toThrow('revoked');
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
    expect(() => decode('gridlink1:{"t":"data","v":1,"sid":"x","n":"","c":""}')).toThrow();
    expect(() =>
      decode(
        'gridlink1:{"t":"resp","v":1,"sid":"' +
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
    const qkd = kme();
    const pa = { ...defaultPolicy, psk };
    const started = await initiate(a, b, pa, qkd);
    const init = decode((await relay(encode(started.message), ka, kb)).body);
    const answered = await respond(b, init as never, pa, qkd);
    const resp = decode((await relay(encode(answered.message), kb, ka)).body);
    const alice = await complete(started.session, resp as RespMessage, pa);
    const sealed = await relay(await seal(alice, ctx, 'shed load at substation 12'), ka, kb);
    expect(await open(answered.session, ctx, decode(sealed.body) as DataMessage)).toBe(
      'shed load at substation 12',
    );
  });
});
