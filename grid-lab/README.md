# A Grid That Can Move Laterally

**UT Intelligence** · Tennessee Quantum Hackathon 2026 (Chattanooga, Nov 13–15) · Track 1: *Secure the Grid* (UTC)

> **No single lock is safe for a 40-year power grid.** Quantum key distribution (QKD) is noisy and short-range; post-quantum algorithms have been broken before. So every link's key rests on **at least two independent families**: post-quantum **ML-KEM** plus a **pre-shared AES-256 key** everywhere, and **BB84 quantum keys** added on the three short, high-value links. When one family fails, an operator switches it off with one line of policy and the link keeps running on the others: no new hardware, no outage.

| | |
|---|---|
| **Pitch deck** | [`Pitch/UT_Intelligence_Pitch.pptx`](Pitch/UT_Intelligence_Pitch.pptx) (slide previews in [`Pitch/assets/preview/`](Pitch/assets/preview/)) |
| **White paper** | [`Pitch/WHITE_PAPER.pdf`](Pitch/WHITE_PAPER.pdf), two pages (one sheet, double-sided) ([Markdown](Pitch/WHITE_PAPER.md)) |
| **Write-up** | [`Labs/WRITEUP.md`](Labs/WRITEUP.md): every Step and Part of the challenge, with sources, plus a run record of every cloud job |
| **Live pages on qBraid** | [Link Calibration Report](https://account.qbraid.com/user-artifacts/15c8268ed4e943759289fc1246320f1e) · [Photon Patrol (game)](https://account.qbraid.com/user-artifacts/28ce3aeaa232477e8ddaf89172389753) |

## What we found

| Result | Number | Where |
|---|---|---|
| BB84 catches an eavesdropper | errors jump from **0% to 33%** (theory: 25%) | `Labs/1_bb84_eavesdropper.ipynb` |
| Noise with no spy, on qBraid | Quantinuum H2 emulator **0.20%**; IonQ simulator with the Forte-1 noise model **0.00%** (0 of 3,000 bits) | `Labs/WRITEUP.md`, run record |
| Alarm level set from that noise | **1.5%** with 200 test bits; a spy could touch up to ~5% of the light unseen | `Labs/1_bb84_eavesdropper.ipynb` |
| Hardware gap for breaking RSA-2048 | 107 qubits on qBraid today vs. under 1 million needed (Gidney 2025) | `Labs/2_shor_harvest_now.ipynb` |
| ML-KEM-768 vs RSA-2048 | key generation ~500× faster; +1.7 KB per handshake | `Labs/5_pqc_from_scratch.ipynb` |
| Lattice math breaks (stress test) | PQC alone leaves the 3 most valuable links exposed; our agile design leaves none exposed | `Labs/4_grid_planner.ipynb` |

**What didn't work, honestly:** bigger RSA keys (Shor's cost grows at the same rate as ours), and our one real IonQ Forte QPU job (submitted, but not read before the deadline; IonQ's Forte noise model stands in for it, labeled as such). The agile-link demo simulates BB84, and its key combiner is a teaching version, not a reviewed production one.

## What's here

```
Labs/                     the evidence
  1_bb84_eavesdropper.ipynb     BB84 with and without a spy; hardware-style runs; alarm threshold
  2_shor_harvest_now.ipynb      Shor factors 15; qubit counts on qBraid today
  2b_grover_symmetric_keys.ipynb Grover for N = 4, 8, 16; what it means for AES (N = 8 run: *_N8.ipynb)
  3_secure_grid_link.ipynb      a working quantum link: teleportation
  4_grid_planner.ipynb          which security goes on which link; bigger-RSA analysis; drift monitor
  5_pqc_from_scratch.ipynb      toy lattice crypto in numpy; real ML-KEM-768 timed vs RSA and X25519
  WRITEUP.md                    the written answers and the run record
Pitch/
  UT_Intelligence_Pitch.pptx    the deck (built by assets/build/make_pitch.py)
  WHITE_PAPER.pdf / .md         the judge handout
  SOURCES.md                    every source, with links
  demo/                         three offline demos (below)
  qbraid-award/                 Link Calibrator, Photon Patrol game, award slides, results
  assets/                       charts, slide previews, build scripts
```

## Run it

**In qBraid Lab** (what we used): open any notebook with the **qBraid-SDK** kernel and run all cells. Cloud cells use free backends by default (IonQ simulator, Quantinuum H2 emulator, qBraid QIR simulator); the paid QPU lines are commented out.

**Anywhere else:**
```
pip install -r requirements.txt
jupyter lab Labs/
```

**The demos** (offline, no install except the last):
- **Quantum Link Monitor:** open `Pitch/demo/bb84_alarm_demo.html` in a browser (on Windows, `3_Link_Monitor.bat`). Tap the fiber and watch the alarm.
- **Grid Planner:** open `Pitch/demo/grid_planner.html` (or `1_Grid_Planner.bat`). Try the "Lattice math falls" stress test.
- **Agile Link:** `pip install kyber-py==1.2.0`, then `python Pitch/demo/agile_link.py` (on Windows, `2_Agile_Link.bat` does both). `Start_Here.bat` is a menu for all three. Five scenarios: a normal day, a tapped fiber, a lattice break, both at once, and a link with no QKD. The link never goes dark.

## Team

Niry (UTK, Computer Science) · Ahmed Ofoli (UTK, Computer Science) · Tristan Lopez (UTK, Cybersecurity) · Matthew (UAH, Data Science and AI) · Preston Allen (UTC, Entrepreneurship)

## Acknowledgments

Built at the Tennessee Quantum Hackathon 2026, hosted by the Chattanooga Quantum Collaborative and CO.LAB, with challenges from UTC and TVA and [qBraid](https://www.qbraid.com) as platform partner. The starter notebooks came from [qBraid/tn-quantum-hackathon](https://github.com/qBraid/tn-quantum-hackathon). Our network is made up, with QKD link lengths matched to EPB's field test (Evans et al. 2021, [arXiv:2103.09877](https://arxiv.org/abs/2103.09877)).
