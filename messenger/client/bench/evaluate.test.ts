// Evaluation for the report: speed of each step, message overhead, behaviour when key sources
// fail.
// Run: npm run evaluate   (writes ../docs/eval/results.json)
import { expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import * as pgp from 'openpgp';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import {
  complete,
  decode,
  defaultPolicy,
  encode,
  families,
  initiate,
  newPsk,
  open,
  respond,
  seal,
} from '../src/gridlink';
import type { DataMessage, GridPolicy, InitMessage, RespMessage } from '../src/gridlink';
import { canonical } from '../src/protocol';

const a = 'A'.repeat(40),
  b = 'B'.repeat(40);
const psk = newPsk();

async function handshake(pa: GridPolicy, pb: GridPolicy) {
  const s = await initiate(a, b, pa);
  const r = await respond(b, decode(encode(s.message)) as InitMessage, pb);
  const done = await complete(s.session, decode(encode(r.message)) as RespMessage, pa);
  return { alice: done, bob: r.session, init: s.message, resp: r.message };
}

async function time(label: string, runs: number, fn: () => unknown) {
  for (let i = 0; i < Math.min(5, runs); i++) await fn();
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await fn();
    samples.push(performance.now() - t);
  }
  samples.sort((x, y) => x - y);
  const q = (p: number) => samples[Math.min(samples.length - 1, Math.floor(p * samples.length))];
  const row = {
    label,
    runs,
    median: q(0.5),
    p95: q(0.95),
    mean: samples.reduce((s, x) => s + x, 0) / runs,
  };
  console.log(
    `${label.padEnd(44)} median ${row.median.toFixed(3)} ms  p95 ${row.p95.toFixed(3)} ms`,
  );
  return row;
}

it('evaluates Grid Link', { timeout: 1800_000 }, async () => {
  const policy = { ...defaultPolicy, psk };
  const speed = [];

  // ---- primitives ----
  const { publicKey, secretKey } = ml_kem768.keygen();
  const { cipherText } = ml_kem768.encapsulate(publicKey);
  speed.push(await time('ML-KEM-768 keygen', 500, () => ml_kem768.keygen()));
  speed.push(await time('ML-KEM-768 encapsulate', 500, () => ml_kem768.encapsulate(publicKey)));
  speed.push(
    await time('ML-KEM-768 decapsulate', 500, () => ml_kem768.decapsulate(cipherText, secretKey)),
  );

  // ---- full handshakes ----
  speed.push(await time('Handshake: ML-KEM + PSK', 200, () => handshake(policy, policy)));
  speed.push(
    await time('Fallback handshake: PSK only', 200, () =>
      handshake({ ...policy, revoked: ['lattice'] }, policy),
    ),
  );
  const sample = await handshake(policy, policy);
  const ctx = { messageId: crypto.randomUUID(), sender: a, recipient: b };
  const text = 'Open breaker 7 at substation 12 at 14:00 and report load. '.repeat(3).trim();
  const sealedBody = await seal(sample.alice, ctx, text);
  speed.push(await time('AES-256-GCM seal (message)', 2000, () => seal(sample.alice, ctx, text)));
  speed.push(
    await time('AES-256-GCM open (message)', 2000, () =>
      open(sample.bob, ctx, decode(sealedBody) as DataMessage),
    ),
  );

  // ---- the messenger's existing OpenPGP layer, for comparison ----
  const keys = await Promise.all(
    ['Control', 'Substation'].map((name) =>
      pgp.generateKey({ type: 'rsa', rsaBits: 4096, userIDs: [{ name }], format: 'object' }),
    ),
  );
  const rsaKeygen = await time('OpenPGP RSA-4096 key generation', 3, () =>
    pgp.generateKey({ type: 'rsa', rsaBits: 4096, userIDs: [{ name: 'x' }], format: 'object' }),
  );
  speed.push(rsaKeygen);
  const wrap = async (body: string) =>
    pgp.encrypt({
      message: await pgp.createMessage({ text: canonical({ body }) }),
      encryptionKeys: [keys[0].publicKey, keys[1].publicKey],
      signingKeys: keys[0].privateKey,
    });
  const armored = await wrap(text);
  speed.push(await time('OpenPGP RSA-4096 encrypt + sign', 30, () => wrap(text)));
  speed.push(
    await time('OpenPGP RSA-4096 decrypt + verify', 30, async () =>
      pgp.decrypt({
        message: await pgp.readMessage({ armoredMessage: armored }),
        decryptionKeys: keys[1].privateKey,
        verificationKeys: keys[0].publicKey,
        expectSigned: true,
      }),
    ),
  );

  // ---- sizes ----
  const sizes = {
    initBodyChars: encode(sample.init).length,
    respBodyChars: encode(sample.resp).length,
    plaintextChars: text.length,
    sealedBodyChars: sealedBody.length,
    openpgpPlain: (await wrap(text)).length,
    openpgpSealed: (await wrap(sealedBody)).length,
    openpgpInit: (await wrap(encode(sample.init))).length,
    openpgpResp: (await wrap(encode(sample.resp))).length,
  };
  console.log(sizes);

  // ---- failure matrix: every combination of failed sources, both policies ----
  const failures = [];
  for (let mask = 0; mask < 2 ** families.length; mask++) {
    const failed = families.filter((_, i) => mask & (1 << i));
    for (const failClosed of [false, true]) {
      const r = await handshake(
        { ...policy, failClosed, revoked: failed },
        { ...policy, failClosed },
      );
      const expected =
        failed.length === 0 ? 'secure' : failed.length === 1 && !failClosed ? 'degraded' : 'down';
      expect(r.alice.status).toBe(expected);
      expect(r.bob.status).toBe(expected);
      expect(Boolean(r.alice.key)).toBe(expected !== 'down');
      expect(r.alice.key).toBe(r.bob.key);
      failures.push({
        failed,
        failClosed,
        status: r.alice.status,
        families: r.alice.families,
        keysAgree: r.alice.key === r.bob.key,
        canSend: !!r.alice.key,
      });
    }
  }
  console.table(
    failures.map((f) => ({
      ...f,
      failed: f.failed.join('+') || 'none',
      families: f.families.join('+'),
    })),
  );

  const out = new URL('../../docs/eval/', import.meta.url);
  await mkdir(out, { recursive: true });
  await writeFile(
    new URL('results.json', out),
    JSON.stringify(
      {
        machine: {
          cpu: cpus()[0]?.model,
          cores: cpus().length,
          node: process.version,
          platform: process.platform,
        },
        date: new Date().toISOString(),
        speed,
        sizes,
        failures,
      },
      null,
      2,
    ),
  );
});
