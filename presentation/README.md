# Three-minute presentation

**1. Grid Link.** Hi, we’re Ar-Raniry, Alex, Magnus and Tristan. We built a hybrid
key exchange for power-grid links and integrated it into an encrypted messenger.

**2. The problem.** Grid equipment stays in service for decades. An attacker can
record control traffic today and read it later if its encryption fails. ML-KEM offers
a path away from RSA. A separate pre-shared key gives operators a second source of
secrecy if they have to retire ML-KEM. That key needs its own provisioning and rotation.

**3. The design.** We mix the ML-KEM secret and the 256-bit pre-shared key with HKDF.
The derivation binds the full handshake and the list of sources that contributed.
The messenger's existing signatures authenticate the exchange.

**4. Demo.** Establish a session with both sources and send a message. Revoke ML-KEM
and re-establish the session. The badge now shows a degraded session using the
pre-shared key. Require two sources and enable fail-closed on both peers. The next
handshake takes the link down. Restore ML-KEM to resume sending.

**5. Results.** The [benchmark](../messenger/docs/eval/results.json) records latency,
wire size and all eight source availability and policy combinations. The
[browser demo](../messenger/docs/gridlink.md#reproduce-the-demo-and-measurements) tests
the same transitions through the messenger UI.

**6. Limits.** Authentication still uses RSA signatures. Session keys stay in the
browser, so another device cannot recover the history from the account backup alone.
The design needs independent review before production use.
