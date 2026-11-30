# Grid Link

**A hybrid ML-KEM + pre-shared key + QKD key exchange for power-grid links, built into an
end-to-end encrypted messenger.** Cryptographic Playground course project.

A power grid lasts forty years, and no single kind of cryptography is guaranteed to last that
long. Grid Link derives every session key from up to three independent families:

| Family | Source | Fails when |
|---|---|---|
| lattice | ML-KEM-768 (FIPS 203) | a break in lattice math is published |
| symmetric | pre-shared 256-bit AES key | the key leaks |
| physics | BB84 quantum key distribution (**simulated**), served over ETSI GS QKD 014 | the fiber is tapped or cut |

A transcript-bound HKDF combiner keeps the key secret while **any one** family holds. When a
family fails, the operator revokes it in policy (the QKD alarm does this on its own), and the
link keeps running on the others: SECURE with 2+ families, DEGRADED with 1, DOWN with 0 or when
failing closed.

## Team

- **Ar-Raniry Ar-Rasyid**
- **Alex Rother**
- **Magnus**
- **Tristan Lopez**

## What's here

```
messenger/            the end-to-end encrypted messenger, now with Grid Link
  client/src/gridlink.ts       the hybrid key exchange (protocol, combiner, AES-256-GCM sealing)
  client/src/bb84.ts           BB84 simulation with eavesdropper, noise, alarm, privacy amplification
  qkd-sim/server.ts            simulated QKD key manager (ETSI GS QKD 014 subset)
  client/tests/gridlink.test.ts  16 tests of the exchange and its failure modes
  client/bench/evaluate.test.ts  speed, overhead, failure matrix, BB84 alarm sweeps
  docs/gridlink.md             protocol, security argument, how to run the demo
  docs/eval/                   results.json and charts
grid-lab/             the earlier "Secure the Grid" hackathon work this builds on
                      (BB84 / Shor / Grover notebooks, grid planner, Python agile-link prototype)
report/               ACM-format LaTeX report (main.tex) and the built PDF
presentation/         3-minute talk: link to the slides and the speaker script
```

## Results at a glance

Measured on an i7-1260P with Node 24 (`messenger/docs/eval/results.json`):

- A full three-family handshake takes **13 ms** (median). The messenger's existing RSA-4096
  encrypt-and-sign of a single message takes 43 ms.
- All **16/16** combinations of failed families and fail-open/fail-closed policy behave as designed.
- In 300 sessions with 30% of QKD fibers tapped, **all 300** stayed SECURE.
- The QKD alarm catches eavesdroppers on 40% or more of the photons in at least 99.5% of runs, but
  an eavesdropper on 10% is caught in only 21%. That is an honest limit of BB84 with a 200-bit test sample.

## Run it

Requires Node 22.18+ (24 recommended). The full messenger server also needs Elixir and
PostgreSQL; see `messenger/README.md`.

```sh
cd messenger/client
npm ci
npm test                 # 24 tests
npm run evaluate         # benchmarks + failure evaluation -> ../docs/eval/results.json
npm run qkd-sim          # simulated QKD key manager on :4100
npm run dev              # client on :5173 (with `make server`, or `npm run mock-api` for a demo without Elixir)
```

Then open **Grid Link** in any conversation's header. The walkthrough is in
[messenger/docs/gridlink.md](messenger/docs/gridlink.md).

## AI use

This project made full use of AI, as the assignment asks. See [AI_USAGE.md](AI_USAGE.md) for what
was done by the team, what was done by AI, and how the AI's work was checked.

## Credits

- **Messenger**: written by a member of our team before this project. Grid Link adds a client-side
  layer and leaves the server unchanged.
- **Secure the Grid** (`grid-lab/`): started at the Tennessee Quantum Hackathon 2026 by
  Ar-Raniry Ar-Rasyid, Tristan Lopez, Ahmed Ofoli, Matthew and Preston Allen. Grid Link reuses its
  BB84 noise and alarm measurements and the three-family idea from its Python prototype.
- ML-KEM: [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) by Paul Miller.
  OpenPGP: [OpenPGP.js](https://github.com/openpgpjs/openpgpjs).

Grid Link is a course project, not audited production cryptography. Its QKD is simulated.
