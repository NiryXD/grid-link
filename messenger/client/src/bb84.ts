// Simulated BB84 quantum key distribution for one fiber. This is a model, not quantum hardware:
// it reproduces the error statistics an intercept-resend eavesdropper causes so the QKD alarm
// and the hybrid key exchange's failover can be exercised end to end.

export interface FiberConfig {
  /** Error rate of the line with nobody listening (detector noise, misalignment). */
  noise: number;
  /** Fraction of photons an eavesdropper intercepts and resends. */
  spy: number;
  /** QBER above which the sampled key is discarded. */
  alarm: number;
  /** Photons sent per key. */
  photons: number;
  /** Sifted bits sacrificed to estimate the error rate. */
  testBits: number;
}

// Noise floor and alarm level carried over from the hackathon lab (Labs/WRITEUP.md): 2.2% line
// noise, 5.5% alarm with 200 test bits gives about 1% false alarms.
export const defaultFiber: FiberConfig = {
  noise: 0.022,
  spy: 0,
  alarm: 0.055,
  photons: 4096,
  testBits: 200,
};

export interface BB84Result {
  ok: boolean;
  qber: number;
  siftedBits: number;
  keptBits: number;
  key?: Uint8Array;
  reason?: string;
}

const binaryEntropy = (p: number) =>
  p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);

/** BB84's asymptotic secret fraction after error correction and privacy amplification. */
export const secretFraction = (qber: number) => Math.max(0, 1 - 2 * binaryEntropy(qber));

function randomUnits(count: number) {
  const words = new Uint32Array(count);
  for (let i = 0; i < count; i += 16384) crypto.getRandomValues(words.subarray(i, i + 16384));
  return words;
}

export async function runBB84(config: FiberConfig = defaultFiber): Promise<BB84Result> {
  const { photons, noise, spy, alarm, testBits } = config;
  // Five random words per photon: bit, Alice basis, Bob basis, Eve's choices, noise.
  const r = randomUnits(photons * 5);
  const unit = (w: number) => w / 2 ** 32;
  const alice: number[] = [];
  const bob: number[] = [];
  for (let i = 0; i < photons; i++) {
    const w = i * 5;
    const bit = r[w] & 1;
    const basisA = (r[w] >>> 1) & 1;
    const basisB = (r[w] >>> 2) & 1;
    let sentBit = bit;
    let sentBasis = basisA;
    if (unit(r[w + 1]) < spy) {
      // Intercept-resend: Eve measures in a random basis and resends what she saw.
      const basisE = r[w + 2] & 1;
      if (basisE !== basisA) sentBit = (r[w + 2] >>> 1) & 1;
      sentBasis = basisE;
    }
    let got = basisB === sentBasis ? sentBit : r[w + 3] & 1;
    if (unit(r[w + 4]) < noise) got ^= 1;
    if (basisA === basisB) {
      alice.push(bit);
      bob.push(got);
    }
  }
  if (alice.length < testBits * 2)
    return { ok: false, qber: 1, siftedBits: alice.length, keptBits: 0, reason: 'too few photons' };

  // Publicly sample test positions (partial Fisher-Yates) and compare them.
  const order = alice.map((_, i) => i);
  const picks = randomUnits(testBits);
  for (let i = 0; i < testBits; i++) {
    const j = i + Math.floor(unit(picks[i]) * (order.length - i));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const tested = new Set(order.slice(0, testBits));
  let errors = 0;
  for (const i of tested) if (alice[i] !== bob[i]) errors++;
  const qber = errors / testBits;
  if (qber > alarm)
    return {
      ok: false,
      qber,
      siftedBits: alice.length,
      keptBits: 0,
      reason: `QKD alarm: error rate ${(qber * 100).toFixed(1)}% above ${(alarm * 100).toFixed(1)}%`,
    };

  // Error correction is modelled as ideal (both ends hold Alice's string); its leakage is charged
  // in the secret fraction. Privacy amplification shortens the key, then SHA-256 extracts 256 bits.
  const remaining = alice.filter((_, i) => !tested.has(i));
  const keptBits = Math.floor(remaining.length * secretFraction(Math.max(qber, 1e-9)));
  if (keptBits < 256)
    return {
      ok: false,
      qber,
      siftedBits: alice.length,
      keptBits,
      reason: 'too little key left after privacy amplification',
    };
  const packed = new Uint8Array(Math.ceil(keptBits / 8));
  for (let i = 0; i < keptBits; i++) packed[i >> 3] |= remaining[i] << (i & 7);
  const key = new Uint8Array(await crypto.subtle.digest('SHA-256', packed));
  return { ok: true, qber, siftedBits: alice.length, keptBits, key };
}
