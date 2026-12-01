# Grid Link protocol and operations

Grid Link is an optional session layer for conversations. It combines an ephemeral
ML-KEM-768 exchange with a 256-bit pre-shared key (PSK). The peer that already has a
saved policy can answer automatically. Otherwise the recipient opens **Grid Link**
and accepts manually.

## Commission a link

1. Open the conversation and select **Grid Link** on both devices.
2. Generate a PSK on one device and share the 64 hex characters out of band. Enter the
   same PSK on the other device and save both policies.
3. Select **Establish new session**. Compare the displayed key fingerprints on both
   devices. The contact identity and key fingerprint should be verified over a trusted
   channel.
4. To retire a compromised source, revoke it in policy and establish a new session.
   Configure fail-closed behavior on both peers when neither should send below the
   required family count.

The policy requires one or two families. By default it requires two for **secure**.
When one is available, the session is **degraded** if local policy permits it. With
fail-closed enabled, falling below the threshold takes the session **down**. With no
families available the session is always down. The threshold is the greater of the
initiator's offer and the responder's local requirement when answering, and the
greater of the initiator's offer and current local requirement when completing.

After a client upgrade, both peers need the current version to negotiate a new session.
An older session is read-only. Messages from it remain readable on a device that retained
its session key. Saved policies retain their PSK, supported revocations and fail-closed
setting. A minimum above two becomes two.

## Wire format

The message body starts with `gridlink2:` followed by canonical JSON. Every current frame
has `v: 2` and a session UUID `sid`. The outer message authenticates the sender and recipient.

| Frame | Additional fields |
| --- | --- |
| `init` | `from`, `to`, ML-KEM encapsulation key `ek`, `psk` identifier or null, `revoked`, `min` |
| `resp` | `from`, `to`, ML-KEM ciphertext `ct` or null, agreed `families` |
| `data` | AES-GCM nonce `n` and ciphertext with tag `c` |

The agreed family names are `lattice` and `symmetric`. The responder excludes both
peers' revocations and uses the PSK only if its identifier matches. The initiator
decapsulates the ML-KEM ciphertext and checks the response against its offer and policy.
The responder uses an empty family list when its policy takes the link down.

Each input to HKDF-SHA-256 is encoded as its family name, a zero byte, a two-byte
big-endian length, and the secret. The family order is lattice, then symmetric. The
salt is the SHA-256 hash of canonical `{init, resp}`. The HKDF info is
`gridlink-v2 session key|` followed by the comma-separated response family list.
The derived 32-byte key is used with AES-256-GCM. The associated data is canonical
`{sid, messageId, sender, recipient}`, and every message uses a new random 12-byte nonce.

## Security boundaries

The design aims to keep the inner message confidential if an agreed source remains
secret. Authentication still depends on the messenger's RSA-4096 signatures at the time
of the handshake. Device compromise exposes locally stored session keys. Key backups
carry the messenger identity, while session keys remain in that browser. The protocol
has no ratchet and has not been formally verified. See [the security model](security.md).

## Reproduce the demo and measurements

Start the [messenger server and client](../README.md#run-locally) and install Chromium
with `npx playwright install chromium` from `messenger/client`. Then run:

```sh
npm run demo:gridlink
npm run evaluate
```

The demo creates two browser identities and exercises secure, degraded, fail-closed,
and restored sessions. It saves screenshots in `docs/img/`. The benchmark checks all
eight combinations of source availability and fail-open or fail-closed policy under
the default threshold. It records the failure matrix, latency, and wire sizes in
[`docs/eval/results.json`](eval/results.json).
