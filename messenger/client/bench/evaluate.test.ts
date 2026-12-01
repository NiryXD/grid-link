// Evaluation for the report: speed of each step, message overhead, behaviour when key sources
// fail, and how reliably the simulated QKD alarm catches an eavesdropper.
// Run: npm run evaluate   (writes ../docs/eval/results.json)
import { it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import * as pgp from 'openpgp';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { defaultFiber, runBB84 } from '../src/bb84';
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
import type { DataMessage, Family, GridPolicy, QkdClient, RespMessage } from '../src/gridlink';
import { canonical } from '../src/protocol';

const a = 'A'.repeat(40),
  b = 'B'.repeat(40);
const psk = newPsk();

function kme(spy = 0): QkdClient {
  const store = new Map<string, Uint8Array>();
  return {
    async getKey() {
      const run = await runBB84({ ...defaultFiber, spy });
      if (!run.ok) throw new Error(run.reason);
      const keyId = crypto.randomUUID();
      store.set(keyId, run.key!);
      return { keyId, key: run.key! };
    },
    async getKeyById(_peer, keyId) {
      const key = store.get(keyId);
      if (!key) throw new Error('not found');
      return key;
    },
  };
}

async function handshake(pa: GridPolicy, pb: GridPolicy, qkd?: QkdClient) {
  const s = await initiate(a, b, pa, qkd);
  const r = await respond(b, decode(encode(s.message)) as never, pb, qkd);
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
  speed.push(await time('BB84 simulation (4096 photons)', 200, () => runBB84()));

  // ---- full handshakes ----
  speed.push(await time('Handshake: ML-KEM + PSK', 200, () => handshake(policy, policy)));
  speed.push(
    await time('Handshake: ML-KEM + PSK + QKD', 200, () => handshake(policy, policy, kme())),
  );
  speed.push(
    await time('Failover handshake (QKD alarm)', 200, () => handshake(policy, policy, kme(0.6))),
  );
  const sample = await handshake(policy, policy, kme());
  const ctx = { messageId: crypto.randomUUID(), sender: a, recipient: b };
  const text = 'Open breaker 7 at substation 12 at 14:00 and report load. '.repeat(3);
  const sealedBody = await seal(sample.alice, ctx, text);
  speed.push(
    await time('AES-256-GCM seal (180-char message)', 2000, () => seal(sample.alice, ctx, text)),
  );
  speed.push(
    await time('AES-256-GCM open (180-char message)', 2000, () =>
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
  for (let mask = 0; mask < 8; mask++) {
    const failed = families.filter((_, i) => mask & (1 << i));
    for (const failClosed of [false, true]) {
      const pa: GridPolicy = {
        ...policy,
        failClosed,
        // lattice "fails" by operator revocation (a published break), the PSK by a leak being
        // revoked, QKD by an eavesdropper tripping the alarm.
        revoked: failed.filter((f) => f !== 'physics'),
      };
      const r = await handshake(
        pa,
        { ...policy, failClosed },
        kme(failed.includes('physics') ? 0.6 : 0),
      );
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

  // ---- BB84 alarm: detection probability vs. eavesdropping, false alarms vs. noise ----
  const trials = 400;
  const spySweep = [];
  for (const spy of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.6, 0.8, 1]) {
    let alarms = 0,
      qber = 0,
      kept = 0;
    for (let i = 0; i < trials; i++) {
      const r = await runBB84({ ...defaultFiber, spy });
      qber += r.qber;
      if (!r.ok) alarms++;
      else kept += r.keptBits;
    }
    spySweep.push({
      spy,
      meanQber: qber / trials,
      alarmRate: alarms / trials,
      meanKeptBits: kept / Math.max(1, trials - alarms),
    });
  }
  const noiseSweep = [];
  for (const noise of [0.01, 0.02, 0.022, 0.03, 0.04, 0.05, 0.06]) {
    let alarms = 0,
      qber = 0;
    for (let i = 0; i < trials; i++) {
      const r = await runBB84({ ...defaultFiber, noise });
      qber += r.qber;
      if (!r.ok) alarms++;
    }
    noiseSweep.push({ noise, meanQber: qber / trials, falseAlarmRate: alarms / trials });
  }
  console.table(spySweep);
  console.table(noiseSweep);

  // ---- end-to-end availability over many sessions with a randomly failing QKD link ----
  let sessions = 0,
    secure = 0,
    withQkd = 0;
  for (let i = 0; i < 300; i++) {
    const tapped = Math.random() < 0.3;
    const r = await handshake(policy, policy, kme(tapped ? 0.6 : 0));
    sessions++;
    if (r.alice.status === 'secure') secure++;
    if (r.alice.families.includes('physics' as Family)) withQkd++;
  }
  const availability = { sessions, secure, withQkd, tappedShare: 0.3 };
  console.log(availability);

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
        spySweep,
        noiseSweep,
        availability,
      },
      null,
      2,
    ),
  );
});
