# Secure the Grid: Writeup

Team: **UT Intelligence**: Niry (UTK, CS), Ahmed Ofoli (UTK, CS), Tristan Lopez (UTK, cybersecurity minor), Matthew (UAH, CS Data Science and AI), Preston Allen (UTC, Entrepreneurship)

Keep each answer to a few sentences, with sources.

## Step 1: Catch the eavesdropper (BB84)

### Step 1, Part 1: Shared key, no eavesdropper
Alice sent 200 qubits, each a random bit in a random basis, and Bob measured each one in his own random basis. They kept only the rounds where their bases matched: 93 of 200, about half, as expected. On those sifted bits the two keys matched on 93 of 93, a QBER of 0.000. The notebook prints both keys side by side, and they are identical. With no eavesdropper and a noise-free simulator, BB84 gives both substations the same secret key.

### Step 1, Part 2: Add the eavesdropper
We added an intercept-resend eavesdropper. Eve measures every qubit in a basis she guesses at random, then sends Bob a new qubit matching what she saw. The QBER jumped from **0.000 without Eve to 0.333 with her** (31 of 93 sifted bits wrong). Theory says 0.25: Eve guesses the wrong basis half the time, and each wrong guess turns Bob's bit into a coin flip, so she causes an error on 1 in 4 sifted bits. With only about 100 sifted bits per run, 0.18 to 0.33 is normal scatter. The jump is the evidence that physics catches the spy: Eve can't read a qubit without disturbing it.

### Step 1, Part 3: Hardware and thresholds
**Hardware run.** We packed 16 BB84 rounds into one 16-qubit circuit and ran it once with 200 shots. **IonQ Forte:** we submitted the circuit to the real QPU (job `aws:ionq:qpu:forte-1-8e61-qjob-6af882f6c8f5265fb3f1b9d5`, via AWS), but from a teammate's qBraid account whose result we couldn't read before the deadline, and we chose not to pay for a second QPU run. On qBraid's advice we ran the same circuit on IonQ's free simulator with the **Forte-1 noise model**, which approximates the real QPU's error behavior: **0 errors in 3,000 compared bits, QBER 0.00%** (95% upper bound 0.13%; jobs `ionq:ionq:sim:simulator-ae95-qjob-6af8c746c8f5265fb3f206e2` and `…6af8c756c8f5265fb3f206e9`). That model puts its noise on two-qubit gates, and BB84 has none, so a near-zero result is expected; the same Forte model cut Grover's N = 8 success from about 95% to 72% (Step 2, Part 5), so the model itself is noisy. The free Quantinuum H2 emulator, which also models readout error, gave **0.20%** (6 errors in 3,000 compared bits over rounds 0–31; 95% range 0.09–0.44%; jobs `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af8b886c8f5265fb3f20336` and `…6af8b986c8f5265fb3f20397`), and IonQ's noisy simulator gave 0.000 (job `ionq:ionq:sim:simulator-ae95-qjob-6af8b863c8f5265fb3f20327`), because BB84 has no two-qubit gates and that simulator's noise sits on two-qubit gates. These errors come from gates and readout on a quantum computer, standing in for a fiber link's line noise. With only 16 rounds repeated 200 times, treat the number as a rough estimate.

**A spy on part of the line.** When Eve intercepts only a fraction of the qubits, the QBER grows in a straight line, about 0.25 × that fraction (our simulator sweep, 5 runs per point: 0.032 at 10%, 0.077 at 30%, 0.185 at 70%, 0.249 at 100%; the 50% and 60% points ran low, at 0.108 and 0.103 against 0.125 and 0.150, which is scatter from only about 100 sifted bits per run). So a careful spy can hide inside normal noise by touching only a few qubits.

**How a utility should set the threshold.** Treat the alarm like a smoke detector. Measure the link's normal noise e0 first, then set the alarm just above it, so that noise alone almost never trips it.
1. **Measure the noise floor e0** on the real link, and recheck it over time, since fiber noise drifts.
2. **Choose how many test bits to sacrifice per key (n).** With few test bits the error estimate is shaky, so the alarm has to sit higher. Our threshold tool sets the alarm where noise alone triggers it at most 1% of the time. With the Forte noise model's e0 = 0.00% and n = 200, the alarm would go at 0.5% (a single error), which is too tight for any real fiber: one noise spike would throw the key away. So we use the H2 emulator's e0 = 0.20% (an emulator, not hardware): alarm at 1.5% (3 or more errors in 200 test bits), false alarms 0.78%, spy hidden up to about 5% of qubits; with 1,000 test bits, alarm at 0.7% and spy hidden up to about 2%. (Worked example from a realistic 2.2% readout-noise test: alarm at 5.5%, false alarms 0.46%, spy hidden up to about 14%.)
3. **Never let the alarm sit above 11%.** That's the error rate where BB84 can no longer make any secret key (Shor and Preskill, 2000). If a link's normal noise is already close to 11%, it shouldn't use QKD at all: use post-quantum cryptography there instead.
4. **Use privacy amplification for whatever a spy could hide.** Below the alarm, Alice and Bob shrink the key in a public, agreed way so that a spy's partial knowledge becomes useless. At the threshold above, about 39% of the sifted key survives (BB84's rate 1 − 2h(Q)).
5. **Pick the cost tradeoff on purpose.** A false alarm costs a thrown-away key, which is cheap. A missed spy costs leaked key material, which is expensive. So lean sensitive, and check more test bits on high-value links: with 1,000 test bits, a spy on 10% of the line is caught about 97% of the time, versus about 31% with 200.

### Step 1, Part 4: What physics buys, and what it doesn't
BB84's secrecy comes from physics, not from a math problem being hard. Measuring an unknown quantum state disturbs it, and a qubit can't be copied (the no-cloning theorem). So anyone who reads the key leaves errors behind, and Alice and Bob can measure how much was leaked and remove it. Classical key exchange such as RSA or Diffie–Hellman can't match this. Its security assumes the attacker can't solve a math problem, and a recording of the exchange can be broken later, by Shor's algorithm or a new attack ("harvest now, decrypt later"). A QKD key that was safe on the day it was made stays safe forever.

What BB84 still needs: an **authenticated** classical channel. If Eve pretends to be Bob to Alice and Alice to Bob, both sides run clean BB84 with her and see no errors. So the substations must verify each other with a pre-shared key or a signature, for example post-quantum ML-DSA (FIPS 204). The signature only has to hold during the exchange, so even if it's broken years later, old keys stay safe. QKD also needs special hardware and dedicated fiber, works only up to about 100 km without trusted relay nodes, and an attacker can force every key to be discarded just by disturbing the fiber, which makes denial-of-service easy.

Real QKD systems have been attacked through their **hardware, not the physics**. Bright-light "detector blinding" let researchers take control of the detectors in commercial systems (Lydersen et al., *Nature Photonics*, 2010), and a "time-shift" attack exploited detector timing (Zhao et al., *Phys. Rev. A*, 2008). Weak laser pulses that sometimes carry two photons allowed photon-number-splitting attacks, which "decoy state" protocols now counter. The **NSA** does not recommend QKD for national security systems, citing these limits (special equipment, cost, insider risk at trusted nodes, hard-to-validate implementations, denial-of-service), and recommends post-quantum cryptography instead. The **UK NCSC** takes the same position. For a utility, QKD fits best as an extra layer on short, high-value links, always backed by PQC.

Sources (open each link and confirm the wording before submitting):
- NSA, "Quantum Key Distribution (QKD) and Quantum Cryptography (QC)": https://www.nsa.gov/Cybersecurity/Quantum-Key-Distribution-QKD-and-Quantum-Cryptography-QC/
- UK NCSC, "Quantum security technologies" white paper: https://www.ncsc.gov.uk/whitepaper/quantum-security-technologies
- Lydersen et al., "Hacking commercial quantum cryptography systems by tailored bright illumination," *Nature Photonics* 4, 686 (2010)
- Zhao et al., "Quantum hacking of a commercial quantum key distribution system," *Phys. Rev. A* 78, 042333 (2008)
- Shor and Preskill, "Simple proof of security of the BB84 quantum key distribution protocol," *Phys. Rev. Lett.* 85, 441 (2000)

### Step 1, Stretch: Free backends compared, and QRNG bits
**Backends.** We ran the same 16-round circuit on three free qBraid backends:

| Backend | Type | QBER | Job ID |
|---|---|---|---|
| IonQ simulator (aria-1 noise) | simulator | 0.000 | `ionq:ionq:sim:simulator-ae95-qjob-6af8b875c8f5265fb3f20330` |
| Quantinuum H2 emulator | emulator | 0.0025 | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af8b886c8f5265fb3f20336` |
| Quantinuum H2 emulator, rounds 16–31 | emulator | 0.0017 | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af8b986c8f5265fb3f20397` |
| qBraid QIR simulator | simulator, noise-free | 0.000 | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af8b975c8f5265fb3f20391` |
| *Second run (Matthew's account):* IonQ simulator (aria-1 noise) | simulator | 0.001 | `ionq:ionq:sim:simulator-0ad1-qjob-6af8b8f8c8f5265fb3f20369` |
| *Second run:* Quantinuum H2 emulator | emulator | 0.003 | `quantinuum:quantinuum:sim:h2-emulator-0ad1-qjob-6af8b9cdc8f5265fb3f203b3` |
| *Second run:* Quantinuum H2 emulator, rounds 16–31 | emulator | 0.001 | `quantinuum:quantinuum:sim:h2-emulator-0ad1-qjob-6af8b9cdc8f5265fb3f203b7` |
| *Second run:* qBraid QIR simulator | simulator, noise-free | 0.000 | `qbraid:qbraid:sim:qir-sv-0ad1-qjob-6af8b909c8f5265fb3f20373` |

Two independent runs agree closely: the H2 emulator gave 0.1–0.3% noise every time, and the simulators about 0. Across backends they don't match, and they shouldn't. Each backend models different noise, or none at all. So a utility can't set its alarm from any simulator: it has to measure the noise on its own real link, then set the threshold as in Part 3.

**Quantum random bits.** We made Alice's bits and bases, and Bob's bases, with a quantum circuit (Hadamard + measure, as in the warm-up). The results matched ordinary random bits: QBER 0.000 without Eve and 0.259 with her. Then we gave Eve the ability to **predict** Alice's bases, as she could if the bases came from a weak, guessable generator. She measured in the right basis every time and caused **0.000 errors**, so she was invisible. BB84's spy detection depends on the bases being truly unpredictable. Our run used Aer, which is still a software simulator, so physical randomness would need a real quantum device or QRNG hardware.

## Step 2: Size up the threat

### Step 2, Part 1: Shor demo
We ran Shor's period-finding circuit for N = 15 with base a = 7 on the simulator (8 counting qubits). The measured phases were 0, 1/4, 1/2 and 3/4; phase 3/4 gives the period **r = 4**, since 7^4 mod 15 = 1. The classical step finishes the job: gcd(7^2 − 1, 15) = **3** and gcd(7^2 + 1, 15) = **5**, so 15 = 3 × 5. The quantum computer only finds the period; ordinary arithmetic turns it into factors.

What Shor threatens: RSA's security rests on factoring being hard, and elliptic-curve cryptography's on a similar problem (discrete logarithms) that Shor also solves. A large enough quantum computer breaks both completely. No longer key fixes it, so they have to be **replaced**, not upgraded. For a utility, that covers the key exchange in VPNs and TLS, and the signatures on firmware updates.

### Step 2, Part 2: Hardware gap
**Today.** The largest gate-based quantum computer on qBraid's device list has **107** physical qubits (Rigetti Cepheus-1-108Q, checked with `QbraidProvider().get_devices()` on Nov 14, 2026; IonQ Forte, which we used for BB84, has 36). Our circuit for 15 used 12 qubits and still needed a precompiled shortcut that only works because we already knew the answer's structure.

**Needed for RSA-2048.** Gidney and Ekerå (2019) estimated **20 million** noisy physical qubits running for 8 hours. Gidney (2025) cut that to **under 1 million** noisy qubits running for under a week, assuming a gate error rate of 0.1% on every qubit; those million noisy qubits make about **1,400 logical qubits**. Hardware built to suppress errors could need far fewer. In October 2026, Alice & Bob (Pappalardo, Goudarzi et al.) estimated RSA-2048 with **22,593 cat qubits** in **3.14 days**, about 40× fewer physical qubits than Gidney 2025. Cat qubits suppress bit-flip errors in the hardware, so error correction only has to fix phase flips; new LDPC-cat codes cut their own 2023 estimate (49,649 qubits) by more than half. The same paper puts the elliptic-curve problem behind ECDH and ECDSA (256-bit) at **29,588 qubits in about 62 minutes**, which matters for the grid because most of our exposure map uses elliptic curves. Caveats: it is a company's own projection, reported from its press release; it assumes cat-qubit hardware that doesn't exist at this scale yet (the company's largest reported error-correction chip has 12 cat qubits); and the company expects hardware and requirements to meet in the early 2030s.

**The gap:** from about 100 qubits to about 1,000,000 is **about 4 orders of magnitude** (about 2, from 107 to 22,593, if the Alice & Bob estimate holds), and that undersells it. A qubit count leaves out error rates (today's machines are not at 0.1% across the board), error correction (the million qubits make far fewer reliable "logical" qubits), connectivity, and running continuously for days. Also, the estimate has dropped 20-fold in six years. The gap is huge today, but it is shrinking from both sides, so "it's far away" is not a plan.

Sources: Gidney and Ekerå, "How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits" (2019), https://arxiv.org/abs/1905.09749 · Gidney, "How to factor 2048 bit RSA integers with less than a million noisy qubits" (2025), https://arxiv.org/abs/2505.15917 · Pappalardo, Goudarzi et al. (Alice & Bob), "Shor's algorithm compiled on cat qubits: 22 593 qubits for RSA-2048 in 3.14 days" (2026, IACR ePrint 2026/2665, https://eprint.iacr.org/2026/2665), reported in The Quantum Insider, Oct 29, 2026: https://thequantuminsider.com/2026/10/29/alice-bob-22593-qubits-break-rsa-2048/

### Step 2, Part 3: Exposure map
Which of the utility's systems use crypto that Shor breaks, how long each secret has to hold, and how hard each is to fix. **x** = how long the data or trust must last; **y** = how long it takes to migrate.

| System | Crypto today | Broken by Shor? | Must hold for (x) | Hard to fix? (y) |
|---|---|---|---|---|
| **Firmware-update signing** (relays, RTUs, meters) | RSA / ECDSA signatures | Yes | As long as the device runs: **20+ years**. A forged update means control of the device | **Very hard**: field devices last decades, many can't take new crypto |
| **Grid planning models and engineering data** shared with neighbors and the ISO | TLS, encrypted files (RSA / ECDH key exchange) | Yes, if recorded now ("harvest now, decrypt later") | **10+ years** (critical infrastructure information) | Easy: software |
| **Remote-access VPN** (operators, vendors) | TLS / IPsec with ECDH + RSA / ECDSA | Yes | Years | Easy: software update, hybrid ML-KEM exists |
| **SCADA control links** (DNP3 between control centers and substations; also IEC 60870-5-104 over TLS and OPC UA) | Often none. DNP3 Secure Authentication uses HMAC, with key updates that can use RSA (verify per vendor); TLS variants use RSA / ECDHE and X.509 certificates | The key-update step and the TLS handshake | Months to years. A broken certificate also lets an attacker send spoofed commands, such as opening breakers | Medium: gateways and RTUs |
| **Substation LAN** (IEC 61850 GOOSE) | Often none; IEC 62351 adds authentication | Only where RSA/EC signatures are used | Short, but a **4 ms** delivery budget | Hard: timing rules out big signatures per message |
| **Smart meters (AMI)** | Varies, often elliptic curve | Yes | Years (usage data is personal) | Hard: millions of devices |
| **DER and inverter communications** (IEEE 2030.5) | TLS with elliptic-curve certificates | Yes | Years | Hard: depends on vendor timelines |
| **Internal PKI and certificate authorities** | RSA / ECDSA root and issuing keys | Yes | As long as any certificate it issued: one compromised root undermines all of them | Hard: CA and HSM replacement takes years |
| **IT/OT boundary links** (historian connections, vendor portals) | TLS with RSA / ECDH | Yes, including "harvest now, decrypt later" | Years | Easy to medium: software |

The headline: the most exposed item isn't secret data, it's **trust**. A broken firmware signature lets an attacker push a "genuine" update to a relay that will be in service in 2045.

### Step 2, Part 4: Migration plan
**Ranking rule: Mosca's inequality.** If x (how long it must stay safe) + y (years to migrate) > z (years until a quantum computer can break RSA), we are already late. Nobody knows z. The US government's target is to finish moving to post-quantum cryptography by **2035** (NSM-10, cited in NIST IR 8547), and NIST IR 8547 (final, Oct 27, 2026) marks RSA, ECDSA and RSA/ECDH key exchange **deprecated after 2030 and disallowed after 2035**. The final version is stricter than the 2024 draft: the 2030 deprecation now covers every strength, not only 112-bit keys. Firmware signing has x = 20+ years and y = 5–10 years, so it fails the test for any z under 25 years. NIST notes that past cryptographic transitions took 10 to 20 years, so a utility with decades-old field equipment should treat **2030**, not 2035, as the real deadline.

**What to fix first, in order:**
0. **Inventory first.** List every place RSA or ECC is used (protocols, certificates, signing keys, HSMs, device firmware), and flag devices that can't be updated to new algorithms: those need replacement or compensating controls (Stretch, below).
1. **Firmware and software signing → hash-based signatures** (LMS/XMSS, NIST SP 800-208; or SLH-DSA, FIPS 205) for new devices, ML-DSA (FIPS 204) where size allows. First because it has the longest x, the longest y, and a forgery means control. Hash-based signatures rely only on hash functions, so they're the most conservative choice for something that must last decades. The costs: bigger signatures, LMS/XMSS must track state so a key is never reused, and stateless SLH-DSA signs more slowly. Use hybrid (classical plus post-quantum) signatures during the transition so devices keep working with older tooling.
2. **Data with long secrecy (planning models, engineering data) and the VPN → hybrid key exchange**, ML-KEM-768 (FIPS 203) combined with today's X25519, so the link is safe if either holds. It's a software update and stops "harvest now, decrypt later" immediately.
3. **SCADA control links → PQC key setup, fast symmetric crypto per message.** ML-KEM to agree a key, then AES-256-GCM or HMAC on each DNP3 message. Legacy serial links get a gateway ("bump in the wire") instead of new RTUs.
4. **Internal PKI and certificate authorities → new ML-DSA (or hybrid) roots**, with a planned trust-store transition. Every certificate depends on the CA keys, and CA and HSM replacement takes years, so start early even though these signatures are less time-sensitive than firmware.
5. **Substation LAN, meters, DER/inverters and IT/OT boundary links → at hardware refresh** or as vendors add ML-KEM and ML-DSA; require PQC support in all new procurement. PQC signatures are big: an ML-DSA-65 signature is 3,309 bytes versus 64 bytes for ECDSA, and an ML-KEM-768 public key is 1,184 bytes. That doesn't fit a 4 ms GOOSE budget per message, so use symmetric authentication there and set up its keys with PQC.
6. **Symmetric crypto → AES-256** everywhere, alongside the steps above (Part 5). Easy, low urgency.

**What we built and measured** (`5_pqc_from_scratch.ipynb`). We didn't invent a PQC algorithm: new ciphers need years of public attack, and several NIST candidates were broken that way (SIKE in 2022). Instead:
- **We built the core idea ourselves:** "learning with errors" in numpy, with q = 3329 like ML-KEM. It sent a 256-bit key with 0 errors in 5,000+ bits. Without noise, plain algebra (Gaussian elimination) recovered the secret exactly; with small noise, the same attack got garbage; with too much noise, decryption failed (about 9% wrong bits at noise ±150). Our toy is tiny (32 dimensions; ML-KEM-768 uses 768), so it's for understanding, not security.
- **We measured the real ML-KEM-768** (`cryptography` 50.0.2, cross-checked against the pure-Python `kyber-py`) against today's algorithms, median of many runs on a qBraid Lab CPU, Nov 14, 2026:

| | Make keys | Sender | Receiver | Bytes per handshake | Quantum |
|---|---|---|---|---|---|
| RSA-2048 | 37.8 ms | 0.021 ms | 0.298 ms | 550 | broken by Shor |
| X25519 | 0.029 ms | 0.058 ms | 0.031 ms | 64 | broken by Shor |
| **ML-KEM-768** | **0.071 ms** | **0.017 ms** | **0.027 ms** | **2,272** | no known attack |

  ML-KEM-768 is faster than RSA-2048 at every step (keys about 500× faster to make, the receiver about 11× faster) and close to X25519. The cost is about 1.7 KB more per handshake: nothing on fiber, about 2 seconds on a 9,600 bit/s serial link, which is why legacy links get gateways (step 3 above). Chart: `../Pitch/assets/pqc_speed.png`.
- **We ran our link's full key path:** ML-KEM-768 + X25519 (+ the BB84 key on QKD links) mixed by HKDF into one AES-256-GCM key, which encrypted a DNP3-style "open breaker 12" command; flipping one bit of it was rejected.

**Throughout: crypto agility.** Build every new system so its algorithm is a setting, not a rewrite. NIST already standardized backups from other math families (SLH-DSA for signatures, HQC chosen as a backup KEM) in case lattices fall.

Sources: NIST IR 8547 (initial public draft, Nov 2024), Table 3: https://nvlpubs.nist.gov/nistpubs/ir/2024/NIST.IR.8547.ipd.pdf (final published Oct 27, 2026; the 2030/2035 dates match the draft, and the 2030 deprecation now covers every strength, per secondary reports: https://quantumcomputingreport.com/nist-releases-final-ir-8547-establishing-definitive-post-quantum-cryptography-transition-timeline-and-deprecation-schedules/amp/) · FIPS 203 (ML-KEM), Table 3: https://csrc.nist.gov/pubs/fips/203/final · FIPS 204 (ML-DSA), Table 2: https://csrc.nist.gov/pubs/fips/204/final · FIPS 205 (SLH-DSA) and NIST SP 800-208 (LMS/XMSS)

### Step 2, Part 5: Grover and symmetric keys
**What we ran.** Grover's search found the secret key on the simulator for every possible key at N = 4 (1 step, right key on 100% of shots), N = 8 (2 steps, 93–96%) and N = 16 (3 steps, 95–97%). A classical search needs up to N guesses; Grover needs about (π/4)·√N steps. Optional, on IonQ's simulator with Forte noise: the right key came up on **200 of 200** shots for N = 4 and **144 of 200 (72%)** for N = 8 (jobs `ionq:ionq:sim:simulator-ae95-qjob-6af8b9a8c8f5265fb3f203a6` and `…6af8ba0cc8f5265fb3f203ce`; the N = 8 run is saved in `2b_grover_symmetric_keys_N8.ipynb`). The circuit grows fast (about 2 two-qubit gates at N = 4, 24 at N = 8), so noise eats the peak quickly on today's hardware.

**What it means for AES.** Grover roughly halves a key's strength in bits: AES-128 drops to about 2^64 quantum steps, and AES-256 to about 2^128. That sounds alarming but isn't, for three reasons. Each step is a full AES circuit on an error-corrected quantum computer. The steps run one after another. And splitting the search across M machines only speeds it up by √M, while classical guessing speeds up by M. At an optimistic one million Grover steps per second, AES-128 takes about 460,000 years on one machine, and AES-256 about 10^25 years. NIST's post-quantum FAQ agrees: "AES 128 will remain secure for decades to come."

**What the utility should do.** Keep AES, and use **AES-256** for new systems and for anything long-lived (grid planning data, keys that protect firmware). It's the same algorithm with a longer key: usually a configuration setting, at the cost of 14 rounds instead of 10. It's cheap insurance, not an emergency.

**Compared with RSA: less urgent, and much easier.** Shor's algorithm breaks RSA and elliptic curves completely, and no key length saves them. Fixing them means new algorithms (ML-KEM, ML-DSA), bigger keys and signatures, new certificates, and firmware updates on devices that last 20+ years. Grover only gives a square-root speedup, and a longer key cancels it. So in our migration plan, AES-256 rides along with the PQC upgrades instead of being a priority of its own.

Sources:
- NIST, Post-Quantum Cryptography FAQs, "To protect against the threat of quantum computers, should we double the key length for AES now?": https://csrc.nist.gov/projects/post-quantum-cryptography/faqs

### Step 2, Extra: Why not just use bigger RSA keys?
We considered it: make p and q much larger so Shor needs a bigger quantum computer. **It doesn't work, and it's on the last slide, What we learned, as what didn't work.** Analysis and chart: `4_grid_planner.ipynb`, section 4 (`../Pitch/assets/rsa_keysize.png`).
- RSA is safe today because of a gap: our cost (decrypting, making keys) grows like a polynomial in the key size n, about n³, while the best classical attack grows much faster. Going from 2048 to 4096 bits makes the classical attack roughly a billion to a trillion times harder and costs us 8×.
- Shor's algorithm closes that gap: its cost also grows about n³. The same step costs the attacker about 8× and us about 8×. If RSA-2048 falls in about a week (Gidney 2025), RSA-4096 falls in about two months on a machine about twice the size. RSA-16384 costs us 512× on every handshake, on every device, forever.
- The years a bigger key buys rest on a guess about hardware progress, and algorithms improve too: estimates for RSA-2048 fell from 20 million qubits (Gidney and Ekerå 2019) to under 1 million (Gidney 2025). One paper like that erases most of the years bought. Many embedded devices and hardware security modules also top out at 4096-bit RSA.
- The serious version, "post-quantum RSA," needed keys of about a terabyte to hold off Shor.
- **The fix is a different kind of lock, not a bigger one of the same kind:** ML-KEM, ML-DSA and hash-based signatures. AES is the exception: there a longer key really does cancel Grover (Part 5).

Sources: Bernstein, Heninger, Lou, Valenta, "Post-quantum RSA," PQCrypto 2017, https://eprint.iacr.org/2017/351 · Gidney, "How to factor 2048 bit RSA integers with less than a million noisy qubits," 2025, https://arxiv.org/abs/2505.15917

### Step 2, Stretch: Hard-to-patch, long-lived devices
Protective relays, RTUs and meters are installed for 20 years or more, run on small processors, and often can only verify the signature algorithm burned in at the factory. A device bought in 2026 with RSA-only firmware verification may still be in service after NIST disallows RSA in 2035, and nothing can fix it except replacing it. That's why they need attention **now**, in procurement, even though nobody can decrypt anything yet:
- From today, require PQC-ready firmware verification (hash-based or ML-DSA) in every purchase specification.
- Inventory what's installed and its end-of-life date; plan replacements that come due after 2030 to be PQC-capable.
- For devices that can't be fixed, isolate them behind gateways that do the PQC work, and watch them more closely.

## Step 3: Design the network

### Step 3, Part 1: Architecture
**Our rule: no link bets on one kind of cryptography.** Every link's key rests on **at least two independent families**: post-quantum **ML-KEM** (lattice math) and a **pre-shared AES-256 key** (symmetric), now. **Quantum keys (QKD, physics)** are added as a third family only where a link is short, carries long-lived or critical traffic, and the alarm data says the fiber is quiet enough. When one family fails, the link moves to the others by a policy change, not new hardware (crypto agility).

The network (made up, modeled on EPB's real QKD testbed): 2 control centers and 8 substations. Diagram: `network_diagram.svg` in this folder.

| Link | Length | Carries | Security | Why |
|---|---|---|---|---|
| CC1–CC2 | 15 km | Everything: SCADA mirror, planning models, operator data | **ML-KEM + QKD + pre-shared key** | Highest value, 10+ year secrets, short |
| CC1–S1 | 3.4 km | SCADA control (critical loads) | **ML-KEM + QKD + pre-shared key** | Same length as EPB's tested OC–A link |
| CC1–S2 | 10.2 km | SCADA control (critical loads) | **ML-KEM + QKD + pre-shared key** | Same length as EPB's tested A–B link |
| CC1–S3 | 8 km | SCADA control | ML-KEM + pre-shared key (QKD-ready, phase 3) | Short, but lower value: not worth the QKD hardware yet |
| CC2–S4 | 12 km | SCADA control | ML-KEM + pre-shared key (QKD-ready) | Same |
| CC1–S5, CC2–S6 | 30, 35 km | SCADA control | ML-KEM + pre-shared key | QKD possible, but key rate drops and cost per link is the same |
| CC1–S7, CC2–S8 | 60, 90 km | SCADA control | ML-KEM + pre-shared key | QKD would need a trusted relay node; not worth it |
| All field devices | n/a | Firmware updates | PQC signatures (hash-based) | QKD can't sign anything |
| Remote VPN | internet | Operator and vendor access | Hybrid ML-KEM | QKD can't cross the internet |

**How every link works in our design (the agile link):**
- **Several families, one key.** Each family delivers a secret: ML-KEM, the pre-shared key, and BB84 where there is QKD. All of them go into one key-derivation step (HKDF), so the session key is secret if **any** input is.
- **Policy, not code.** Which families are allowed, which are revoked, and the minimum a key must rest on (two) live in configuration. If lattice math is broken, the operator revokes `lattice` in one line, and every link moves to its remaining families. No truck roll, no new hardware.
- **PQC proves identity.** QKD can't tell who is on the other end, so the classical channel is authenticated with ML-DSA or the pre-shared key, as EPB's test systems did.
- **Move laterally, never fail open.** If the QKD error rate crosses our alarm (Step 1, Part 3), that key is discarded, the security operations center is alerted, and the link keeps running on ML-KEM + the pre-shared key. An attacker who bends the fiber gets a ticket opened, not a blackout. If a link ever drops below two families, it runs **degraded** with an alert rather than going dark: for a grid, an outage is worse than a short period on one strong family.
- **Prototype:** `../Pitch/demo/agile_link.py` runs this with real ML-KEM-768, simulated BB84 and a pre-shared key, in five scenarios (normal day, tapped fiber, lattice break, both at once, a substation with no QKD). The link never goes dark.

**Distance limits.** Light fades in fiber; EPB's deployed aerial fiber lost about 0.33 dB/km (7.3 dB over 21.9 km), more than bare fiber's 0.2. Our QKD links stay at 15 km or less, where commercial systems made about 1.3–1.9 kilobits of key per second on EPB's fiber.

**Trusted nodes.** Longer QKD paths need relay stations that see the key in the clear. We avoid them in phases 1–2. If we extend QKD later, the relays go in **substations**, which a utility already fences, locks and monitors under NERC CIP physical-security rules. That makes the trusted-node problem cheaper for a utility than for almost anyone, but each relay is still a single point to attack, so it gets the same monitoring as the control center.

**Teleportation (our working link, Part 3)** points at the long-term fix: with entanglement delivered over fiber, a relay could pass on a quantum state without ever reading the key, so it wouldn't need to be trusted. That needs quantum repeaters and memories that don't exist at utility scale yet.

**Timing.** QKD needs both ends to agree on time. Substations already have GPS-disciplined clocks and precision time protocol (IEEE 1588) for protection relays, and the QKD systems tested at EPB tracked clock drift themselves. Caveat: GPS can be spoofed or jammed, so a shared time source is a shared weak point; we'd keep a local holdover clock at each QKD site.

### Step 3, Part 2: Assumptions and tradeoffs
**Assumptions (with sources):**
- **QKD performance on utility fiber:** EPB's 2021 field test ran three QKD systems over 3.4, 10.2 and 8.3 km links (1.3, 3.1 and 2.9 dB loss). Key rates were **1,310 ± 150 bits/s** (BB84, error rate 3.9 ± 1.3%) and **1,892 ± 126 bits/s** (SARG04, error rate 1.4 ± 0.1%). Through trusted nodes, the whole network made **115 bits/s, or 0.45 AES-256 keys per second**. One commercial system flagged keys as compromised above 13% error. *Source: Evans et al. 2021.*
- **Noise varies:** wind moving the aerial fiber raised the BB84 link's error rate and dropped its key rate. So alarm thresholds must come from each link's measured noise, re-checked over time (Step 1, Part 3).
- **PQC sizes:** ML-KEM-768 public key 1,184 bytes, ciphertext 1,088 bytes; ML-DSA-65 signature 3,309 bytes (FIPS 203, FIPS 204).
- **The network itself is made up:** 2 control centers and 8 substations, with lengths chosen to match EPB's tested links where QKD is used.

**Tradeoffs:**

| Choice | We gain | We give up |
|---|---|---|
| ML-KEM everywhere | Covers every link now, as a software update | Rests on lattice math, which could be broken someday (SIKE and Rainbow fell late in NIST's process) |
| Pre-shared AES-256 keys everywhere | A second family that no math break touches, and Grover only halves it | Labor to load and rotate keys; a stolen key must be replaced by hand |
| QKD on only 3 links | Physics-based keys as a third family where the stakes are highest | The other 6 links rest on two families, not three |
| Families combined, policy decides | Safe if any family holds; a break is a configuration change | More moving parts to run and audit; our combiner is a teaching version |
| Move laterally, never fail open | No blackout from a fiber attack or a math break | While degraded, a link rests on one family until a second is restored |
| No trusted nodes yet | No new exposed relay sites | Long links can't get QKD |
| ~1.3 kbit/s of QKD key | Refresh an AES-256 key every second or so | Not enough for a one-time pad on bulk data (control traffic, maybe; we didn't measure DNP3 data rates) |

Sources: Evans et al., "Trusted Node QKD at an Electrical Utility" (2021), https://arxiv.org/abs/2103.09877 · FIPS 203, FIPS 204 (above) · NIST CSWP 39, crypto agility (2025): https://csrc.nist.gov/pubs/cswp/39/upd1/considerations-for-achieving-crypto-agility/final · more in `../Pitch/SOURCES.md`

### Step 3, Part 3: Working prototype
We built **two working links**. The BB84 link from Step 1 makes a shared key and catches an eavesdropper. In `3_secure_grid_link.ipynb` we also built **quantum teleportation** (Option B): an entangled pair shared between two sites, Alice's two measurement results applied as corrections, and a check that undoes the sent state. On the simulator, qubit 2 read 0 on **1,024 of 1,024** shots, so the state arrived intact. On IonQ's simulator with Forte noise: **194 of 200** (job `ionq:ionq:sim:simulator-ae95-qjob-6af8b9bdc8f5265fb3f203ad`); the 6 misses are the simulated gate noise. All three qubits sit on one chip here, so this shows the logic of the link, not its distance.

**Tool: Quantum Link Monitor** (`../Pitch/demo/`: double-click `3_Link_Monitor.bat`, or open `bb84_alarm_demo.html` in any browser; works offline). An operator console for our network: pick a scenario (normal day, someone taps the fiber, a careful spy, a storm shakes the cable) and it shows, in plain words, what is happening, what the system did, and that the power stays on. An Engineer view underneath has the sliders and charts: line noise, how much the spy reads, bits checked, the alarm level and the chance of catching the spy. It uses the same math as the threshold cell in `1_bb84_eavesdropper.ipynb`; the noise presets are EPB's measured error rates.

**Tool: Grid Planner** (`4_grid_planner.ipynb`, and the interactive page `../Pitch/demo/grid_planner.html`, launched with `1_Grid_Planner.bat`; works offline). It takes each of our 9 links and decides its security in three checks:
1. **Tapper check:** would BB84 work on this cable? Using EPB's measured fiber loss (0.33 dB/km), quiet-fiber noise (1.4%) and key rate (1,310 bits/s at 3.4 km), it models noise and key rate by distance. QKD passes if the alarm level stays under 11% and the link makes at least one AES-256 key per second. Every link up to 15 km passes; 30 and 35 km links make too little key (171 and 116 bits/s); at 90 km the alarm would sit at 11.3%.
2. **Harvest check:** Mosca's rule, x + y > z, per link, with a slider for z.
3. **Recommendation:** ML-KEM + pre-shared key on every link; QKD added as a third family where QKD passes and the link is high value; marked QKD-ready where it passes but value is lower. It reproduces our Part 1 table.

Its options compare today's RSA, **bigger RSA keys** (what didn't work, Step 2 Extra), our agile design, and a stress test where ML-KEM is broken and the operator revokes it. PQC alone would leave the three most valuable links exposed, because their secrets (x + y = 17 to 18 years) outlive the math. In our design nothing is exposed: the three QKD links still rest on two families (physics + symmetric), and the other six move to the pre-shared key and run degraded with an alert. That's the case for agility, and for QKD on exactly those three links.

**Drift monitor (the network watches itself).** The per-key alarm can't see a spy who reads only 1 in 100 pulses (+0.25% error). A CUSUM, a running sum of small excess errors from factory quality control, flags that spy about two days after it starts, with a false flag in about 1 of 4 quiet years (100 simulated years). It's statistics, not AI: no training data, and an operator can see why it fired. When it fires, a crew walks the fiber; privacy amplification already removed what the spy learned. Charts: `../Pitch/assets/drift_monitor.png`.

### Step 3, Part 4: Rollout plan
| Phase | When | What | Why first |
|---|---|---|---|
| **1. Stop the bleeding** | Year 0–1 | Crypto inventory (every algorithm, device, vendor, end-of-life date). **Crypto-agility and PQC firmware signing clauses in all new purchase specs.** Hybrid ML-KEM on the VPN and the CC1–CC2 link. AES-256 everywhere | Cheapest, software only; stops "harvest now" and the 20-year firmware problem; every device bought from now on can switch algorithms |
| **2. Agile links everywhere + QKD pilot** | Year 1–3 | ML-KEM + pre-shared key on all SCADA links, with the family policy in configuration (gateways for legacy serial). Pre-shared keys loaded at commissioning, rotated on a schedule. QKD on CC1–CC2 as a third family; measure noise and tune the alarm for a year | Every link rests on two families; the pilot builds on EPB's testbed experience and produces real alarm data |
| **3. Extend where it pays** | Year 3–7 | QKD on CC1–S1 and CC1–S2 if the pilot's alarm data is good. Add HQC as a second post-quantum family once NIST finalizes it (expected 2027). Replace RSA-only field devices at end of life. Done before NIST's 2035 cutoff | Spends QKD money only where it's proven; a code-based family hedges against a lattice break; retires what can't be patched |
| **Later** | 7+ years | Trusted-node QKD to farther substations if costs fall; watch quantum repeaters (teleportation) | Only if the technology and prices justify it |

### Step 3, Part 5: Cost versus security
**For the board, in one line:** almost all of the protection comes from PQC and crypto agility, which are software, procurement and key-handling changes; QKD is a small, optional third family for the three most important links.

- **PQC and agility on everything:** mainly engineering time and software updates, plus gateways for legacy links and PQC-capable, crypto-agile devices bought at normal replacement time. No new fiber. **It protects:** every link, every device's firmware, the VPN.
- **Pre-shared keys on every link:** labor, not hardware: load a 256-bit key at commissioning and rotate it on a schedule, the same process a utility already uses for relay settings. **It adds:** a second family on every link, so a lattice break is a policy change, not an emergency.
- **QKD on 3 links:** a pair of QKD units per link, dedicated fiber (EPB's test used two dedicated fiber pairs per link), and staff to run them. QKD vendors don't publish prices; our working assumption is **on the order of $100,000s per link** (a guess, to confirm with vendors). **It adds:** keys that stay safe even if the math behind PQC is broken someday, on the links that carry the most valuable traffic.
- **What a cheaper option leaves exposed:**
  - **PQC + agility, no QKD:** a fine, defensible choice. Every link still rests on two families (ML-KEM + pre-shared key); it gives up the physics family and its tap alarm on the three most valuable links.
  - **PQC alone (ML-KEM, no agility):** every link depends on one family of math. If lattices fall (as SIKE did), the three most valuable links' recorded traffic is exposed and fixing it means touching every device.
  - **Do nothing until quantum computers arrive:** fails Mosca's test. Data recorded today stays readable later, and 20-year-old devices can't be fixed in time. The 2035 federal deadline arrives either way.

What the utility is protecting: the control system for a city's power, the engineering data about it, and the trust in every device's firmware. A grid outage costs far more than a software migration.

Guesses vs. facts: key rates, losses and PQC sizes are from the sources above; equipment prices and migration labor are our estimates.

### Step 3, Stretch: QAOA vs. classical link choice
Not attempted. With only 3 QKD candidates and one budget number, picking the top links by value is already optimal and instant, so QAOA would add nothing here. It would matter only for a big network where choices interact (shared trusted nodes, different costs per link, distance limits).

## Run record

Every cloud run, including failed or queued ones.

| Step / Part | Device | Type (simulator / emulator / QPU) | Job ID | Shots | Status |
|---|---|---|---|---|---|
| Step 1, Part 3 (practice) | `ionq:ionq:sim:simulator` (aria-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8b863c8f5265fb3f20327` | 200 | completed, QBER 0.000 |
| Step 1, Part 3 | `aws:ionq:qpu:forte-1` | QPU | `aws:ionq:qpu:forte-1-8e61-qjob-6af882f6c8f5265fb3f1b9d5` | 200 | submitted from another teammate's account; result not read before the deadline |
| Step 1, Part 3 (Forte stand-in) | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8c746c8f5265fb3f206e2` | 200 | completed, QBER 0.0000 (rounds 0–15) |
| Step 1, Part 3 (Forte stand-in) | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8c756c8f5265fb3f206e9` | 200 | completed, QBER 0.0000 (rounds 16–31) |
| Step 1, Part 3 (Forte stand-in, second run) | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-0ad1-qjob-6af8c6e0c8f5265fb3f206c3` | 200 | completed, QBER 0.0000 (rounds 0–15) |
| Step 1, Part 3 (Forte stand-in, second run) | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-0ad1-qjob-6af8c6f1c8f5265fb3f206cb` | 200 | completed, QBER 0.0000 (rounds 16–31) |
| Step 1, Part 3 (practice, Matthew's account) | `ionq:ionq:sim:simulator` (aria-1 noise) | simulator | `ionq:ionq:sim:simulator-0ad1-qjob-6af8b8e7c8f5265fb3f20361` | 200 | completed, QBER 0.002 |
| Step 1, Stretch (second run) | `ionq:ionq:sim:simulator` (aria-1 noise) | simulator | `ionq:ionq:sim:simulator-0ad1-qjob-6af8b8f8c8f5265fb3f20369` | 200 | completed, QBER 0.001 |
| Step 1, Stretch (earliest run, another teammate's account) | `ionq:ionq:sim:simulator` (aria-1 noise) | simulator | `ionq:ionq:sim:simulator-8e61-qjob-6af874c3c8f5265fb3f1b320` | 200 | submitted; result not read (another teammate's account) |
| Step 1, Stretch | `ionq:ionq:sim:simulator` (aria-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8b875c8f5265fb3f20330` | 200 | completed, QBER 0.000 |
| Step 1, Stretch (second run) | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-0ad1-qjob-6af8b9cdc8f5265fb3f203b3` | 200 | completed, QBER 0.003 |
| Step 1, Stretch (earliest run, another teammate's account) | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-8e61-qjob-6af874c3c8f5265fb3f1b323` | 200 | submitted; result not read (another teammate's account) |
| Step 1, Stretch (second run, rounds 16–31) | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-0ad1-qjob-6af8b9cdc8f5265fb3f203b7` | 200 | completed, QBER 0.001 |
| Step 1, Stretch | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af8b886c8f5265fb3f20336` | 200 | completed, QBER 0.0025 |
| Step 1, Stretch (rounds 16–31) | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af8b986c8f5265fb3f20397` | 200 | completed, QBER 0.0017 |
| Step 1, Stretch (second run) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-0ad1-qjob-6af8b909c8f5265fb3f20373` | 200 | completed, QBER 0.000 |
| Step 1, Stretch (earliest run, another teammate's account) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-8e61-qjob-6af878abc8f5265fb3f1b3bb` | 200 | submitted; result not read (another teammate's account) |
| Step 1, Stretch | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af8b975c8f5265fb3f20391` | 200 | completed, QBER 0.000 |
| Step 2, Part 5 (optional), N = 4 | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8b9a8c8f5265fb3f203a6` | 200 | completed, right key 200/200 |
| Step 2, Part 5 (optional), N = 8 | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8ba0cc8f5265fb3f203ce` | 200 | completed, right key 144/200 |
| Step 3, Part 3 (teleportation) | `ionq:ionq:sim:simulator` (forte-1 noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af8b9bdc8f5265fb3f203ad` | 200 | completed, 194/200 read 0 |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87b71c8f5265fb3f1b49c` | 200 | completed |
| qBraid Award, earlier attempt (random bits; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87b73c8f5265fb3f1b49f` | 1000 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87b7bc8f5265fb3f1b4a6` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87b8bc8f5265fb3f1b4b2` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `ionq:ionq:sim:simulator` | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87b9cc8f5265fb3f1b4b8` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `ionq:ionq:sim:simulator` | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87bacc8f5265fb3f1b4be` | 200 | completed |
| qBraid Award, earlier attempt (random bits; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87bb8c8f5265fb3f1b4c6` | 1000 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87bc8c8f5265fb3f1b4cc` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87bdec8f5265fb3f1b4d5` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `ionq:ionq:sim:simulator` | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87be9c8f5265fb3f1b4da` | 200 | completed |
| qBraid Award, earlier attempt (BB84 block; superseded by the runs below) | `ionq:ionq:sim:simulator` | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87bf4c8f5265fb3f1b4e2` | 200 | completed |
| qBraid Award, Link Calibrator, rounds 0–15 | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87c4fc8f5265fb3f1b4ef` | 200 | completed, QBER 0.0000 |
| qBraid Award, Link Calibrator, rounds 16–31 | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87c5fc8f5265fb3f1b4fa` | 200 | completed, QBER 0.0000 |
| qBraid Award, Link Calibrator, rounds 0–15 | `ionq:ionq:sim:simulator` (Aria noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87c6ac8f5265fb3f1b504` | 200 | completed, QBER 0.0000 |
| qBraid Award, Link Calibrator, rounds 16–31 | `ionq:ionq:sim:simulator` (Aria noise) | simulator | `ionq:ionq:sim:simulator-ae95-qjob-6af87c7bc8f5265fb3f1b50a` | 200 | completed, QBER 0.0006 |
| qBraid Award, Link Calibrator, rounds 0–15 | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af87c8bc8f5265fb3f1b510` | 200 | completed, QBER 0.0050 |
| qBraid Award, Link Calibrator, rounds 16–31 | `quantinuum:quantinuum:sim:h2-emulator` | emulator | `quantinuum:quantinuum:sim:h2-emulator-ae95-qjob-6af87cd8c8f5265fb3f1b52c` | 200 | completed, QBER 0.0000 |
| qBraid Award, Photon Patrol random bits (8,000 bits, share of 1s 0.500) | `qbraid:qbraid:sim:qir-sv` | simulator | `qbraid:qbraid:sim:qir-sv-ae95-qjob-6af87d02c8f5265fb3f1b541` | 1,000 (× 16 qubits = 16,000 bits; the game keeps the first 8,000) | completed |

The Link Calibrator's per-device noise combines both blocks: QIR simulator 0.00%, IonQ simulator 0.03%, H2 emulator 0.20% (alarm 0.7%). The Calibrator ran before the IonQ Forte job existed, so its report covers the free devices only. Later, IonQ's simulator with the Forte-1 noise model gave 0.00% (0 of 3,000 bits).
