# AI use

The assignment asks for full use of AI and for that use to be documented. This is what we did.

## Tool

**Claude Code**, Anthropic's agentic coding tool, running the model **Claude Opus 5.5**. It was used
in one working session on **30 November 2026**, directed by Ar-Raniry Ar-Rasyid. The session
transcript is submitted separately as `transcripts.zip`.

## What the team did

- Chose the project and pitched it to the instructor (approved 25 November 2026). The pitch: a key
  exchange for power-grid links that combines ML-KEM, a pre-shared AES-256 key and simulated QKD,
  implemented, tested, and evaluated for speed and for what happens when one key source fails.
- Wrote both starting code bases before this project: the end-to-end encrypted messenger, and the
  "Secure the Grid" hackathon work (BB84/Shor/Grover notebooks, grid planner, Python prototype).
- Decided to integrate Grid Link into the messenger, at a team member's request.
- Gave the AI the assignment, the approved pitch and both repositories, and told it what to build.

## What the AI did

Given those inputs, Claude Code:

- read both code bases and designed the Grid Link protocol, combiner, policy and status model;
- wrote `messenger/client/src/gridlink.ts`, `bb84.ts`, `qkd-sim/server.ts`, and the messenger
  integration (`App.tsx`, `storage.ts`, `App.css`, Vite proxy);
- wrote the tests (`client/tests/gridlink.test.ts`), the evaluation harness
  (`client/bench/evaluate.test.ts`), the charts script, the demo-only mock API, and the two-browser
  Playwright demo script;
- ran the tests, benchmarks and browser scenarios, and fixed the bugs those runs exposed;
- wrote the documentation (`docs/gridlink.md`, README changes), drafted the LaTeX report, and built
  the presentation slides and speaker script;
- assembled this combined repository.

## How the AI's work was checked

- **Automated tests**: 24 client tests pass (8 already in the messenger, 16 new for Grid Link),
  along with type checking, formatting checks and a production build.
- **End-to-end run**: a scripted run in two real Chromium browsers went through every scenario
  (normal day, tapped fiber, lattice revoked plus tapped fiber, fiber repaired), with screenshots in
  `messenger/docs/img/`.
- **Reproducible numbers**: every figure in the report and slides comes from
  `messenger/docs/eval/results.json`, written by `npm run evaluate`.
- **Human review**: the team is responsible for reviewing the code, report and slides before
  submission.

## Known limits of the AI-produced work

These are stated openly in the report:

- QKD is simulated.
- Handshake authentication still relies on RSA-4096 signatures.
- Session keys are stored next to the messenger's vault and are not included in backups.
- The browser test ran against a demo mock of the messenger API, because Elixir and PostgreSQL were
  not installed on the machine used; it has not yet been run against the real Phoenix server.
- The combiner has not been formally verified.
