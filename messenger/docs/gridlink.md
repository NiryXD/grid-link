# Grid Link: hybrid key exchange for power-grid links

Grid Link adds a session layer to the messenger for links between a control center and a
substation. Each session key is derived from up to three **independent families** of key
material, so the key stays secret while **any one** of them holds:

| Family | Source | Fails when |
|---|---|---|
| `lattice` | ML-KEM-768 (FIPS 203), fresh ephemeral key pair per session | a break in module-lattice math is published |
| `symmetric` | 256-bit pre-shared key loaded at commissioning | the key leaks or is mis-provisioned |
| `physics` | BB84 QKD key fetched from a key manager by key ID (**simulated**) | the fiber is tapped (alarm), the fiber is cut, or the key manager is unreachable |

When a family fails, the operator ticks one box in the policy (or the QKD alarm drops it on its
own). The next session runs on the families still standing, with no code change and no outage.

## Handshake

Handshake messages are ordinary messenger messages, so they are already signed by both identity
keys and bound to sender, recipient, conversation and message ID (see [protocol.md](protocol.md)).
The message `body` is `gridlink1:` followed by canonical JSON.

```
Control center (A)                                         Substation (B)
  ML-KEM keygen (ek, dk)
  QKD: enc_keys(B) -> key_ID, k_q            [if the link has QKD]
  init {sid, from A, to B, ek, psk: pskId, qkd: key_ID, revoked, min}  ------>
                                                   families := not revoked by A or B
                                                   ML-KEM encaps(ek) -> ct, k_m
                                                   PSK: pskId matches? -> k_p
                                                   QKD: dec_keys(A, key_ID) -> k_q
                                                   K := Combine(init, resp, secrets)
                <------  resp {sid, from B, to A, ct, families}
  check families ⊆ offered, none revoked
  decaps(ct, dk) -> k_m
  K := Combine(init, resp, secrets)
  data {sid, n, c}: AES-256-GCM(K, n, plaintext, AAD = {sid, messageId, sender, recipient})
```

`pskId` is the first 64 bits of `SHA-256("gridlink-v1 psk-id\0" || psk)`. It lets the ends notice
mismatched keys without revealing them (it is safe because a PSK is 256 random bits).

### Combiner

```
ikm  = for f in [lattice, symmetric, physics] if f in resp.families:
         utf8(f) || 0x00 || u16(len(secret_f)) || secret_f
salt = SHA-256(canonical({init, resp}))
K    = HKDF-SHA256(ikm, salt, info = "gridlink-v1 session key|" || families joined by ",", 32 bytes)
```

Every available secret enters the HKDF input with a label and length, so `K` is unpredictable
while any one input is unknown. The salt hashes the full transcript (both identities, the ML-KEM
public key and ciphertext, the offered QKD key ID and the agreed family list), following the
idea of binding ciphertexts in X-Wing and the IETF composite KEM drafts. A family list stripped
in transit derives a different key, and the list is also covered by the OpenPGP signature.

### Status

| Families agreed | `failClosed = false` (default) | `failClosed = true` |
|---|---|---|
| ≥ `minFamilies` (default 2) | SECURE | SECURE |
| 1 … `minFamilies − 1` | DEGRADED: link stays up, flagged | DOWN: sending refused |
| 0 | DOWN | DOWN |

The required count is the larger of the two ends' `minFamilies`.

## QKD key manager (simulated)

`qkd-sim/server.ts` serves a subset of **ETSI GS QKD 014**, the REST interface real QKD hardware
uses to hand keys to applications (`/api/v1/keys/{SAE}/enc_keys`, `dec_keys`, `status`). Every
key comes from a BB84 run (`client/src/bb84.ts`) over a modelled fiber: 4096 photons, 2.2% line
noise, a 200-bit error-rate test with a 5.5% alarm, and privacy amplification down to the
`1 − 2h(Q)` secret fraction. `POST /qkd/sim/fiber {"spy": 0.6}` puts an intercept-resend
eavesdropper on a share of the photons. Keys are delivered to the peer once.

What is simulated, and what is not:
- There are no photons. The BB84 statistics are modelled, error correction is treated as ideal,
  and SHA-256 stands in for a universal-hash extractor.
- Both KMEs run in one process, and SAEs identify themselves with a header instead of mutual
  TLS. Real deployments use trusted-node KMEs on each site.
- The built client is served by Phoenix, which has no `/qkd` route. There the QKD family reports
  "unreachable" and links run on ML-KEM + PSK, which is itself a demonstration of failover.

## Security argument (informal)

- **Harvest now, decrypt later.** An adversary records today's OpenPGP ciphertext and later breaks
  RSA. They learn the handshake and data bodies, but each data body is AES-256-GCM under `K`.
  Recovering `K` needs every agreed family's secret, including the ML-KEM shared secret (hard
  for a quantum adversary unless lattices fall), the PSK (never transmitted), and the QKD key
  (never transmitted).
- **One family broken.** If an attacker gets `k_m`, `k_p` or `k_q`, the other inputs still hide `K`.
  The combiner test (`tests/gridlink.test.ts`) checks that changing any single secret changes `K`.
- **Downgrade.** Families can only drop out, never be added. The response must be a subset of what
  the initiator offered and did not revoke, the list is signed, and it is bound into the key.
- **Authentication** still rests on the OpenPGP RSA-4096 signatures at handshake time. A future
  RSA break enables active impersonation of *new* sessions, not decryption of recorded ones.
  Replacing these signatures with ML-DSA is the main next step.
- **Session key storage.** Session keys are kept in IndexedDB beside the device-secret-encrypted
  vault, so history can be decrypted again. This matches the messenger's existing model: it does
  not protect against an attacker who can read browser storage. Session keys are not in backups,
  so Grid Link history shows as "session key is not on this device" on a newly imported device.

## Running the demo

```sh
cd client
npm run qkd-sim          # simulated QKD key manager on :4100
make server              # or, without Elixir/PostgreSQL: npm run mock-api (demo only, no auth checks)
npm run dev              # :5173, proxies /api and /qkd
npm run demo:gridlink    # optional: drives two browsers through every scenario, writes docs/img/
```

In a conversation, open **Grid Link** in the header. Generate a pre-shared key, give the same
key to the other end and save the policy on both sides. Then press **Establish new session**.
Use the eavesdropper slider and the revoke boxes to fail families one at a time.

## Evaluation

`npm run evaluate` writes `docs/eval/results.json`, and `python docs/eval/make_charts.py` draws
the charts. On an i7-1260P with Node 24, a full three-family handshake takes 13 ms (median),
against 43 ms for the messenger's existing RSA-4096 encrypt-and-sign of one message. All 16
combinations of failed families and fail-open/fail-closed policy behave as the table above says.
See the report for the full results.
