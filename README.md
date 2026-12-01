# Grid Link

Grid Link adds a hybrid key exchange to an end-to-end encrypted messenger for control
centers and substations. It derives a session key from **ML-KEM-768** and a **256-bit
pre-shared key (PSK)**. If one source becomes untrustworthy, an operator can revoke it and
establish a new session. The link can continue with the remaining source or stop, depending
on the contact's policy.

| Status | Default two-source policy |
| --- | --- |
| **Secure** | Both sources contribute to the session key. |
| **Degraded** | One source contributes and policy allows sending. |
| **Down** | No source is available, or the session falls below a fail-closed policy's minimum. |

Both peers authenticate the handshake through their existing OpenPGP identities. Grid Link
encrypts each message body with AES-256-GCM before the messenger wraps it for delivery.

- [Messenger setup and tests](messenger/README.md)
- [Protocol, policy, and demo](messenger/docs/gridlink.md)
- [Benchmark results](messenger/docs/eval/results.json)
- [Report source](report/main.tex) and [PDF](report/main.pdf)
- [Presentation script](presentation/README.md)
- [Related labs and offline demos](grid-lab/README.md)

The messenger is a course project. See the [security model](messenger/docs/security.md)
for its assumptions and limits.
