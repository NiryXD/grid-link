# Grid security lab notes

## Step 2: Size up the threat

### Step 2, Part 1: Shor demo
We ran Shor's period-finding circuit for N = 15 with base a = 7 on the simulator (8 counting qubits). The measured phases were 0, 1/4, 1/2 and 3/4; phase 3/4 gives the period **r = 4**, since 7^4 mod 15 = 1. The classical step finishes the job: gcd(7^2 − 1, 15) = **3** and gcd(7^2 + 1, 15) = **5**, so 15 = 3 × 5. The quantum computer only finds the period; ordinary arithmetic turns it into factors.

What Shor threatens: RSA's security rests on factoring being hard, and elliptic-curve cryptography's on a similar problem (discrete logarithms) that Shor also solves. A large enough quantum computer breaks both completely. No longer key fixes it, so they have to be **replaced**, not upgraded. For a utility, that covers the key exchange in VPNs and TLS, and the signatures on firmware updates.

### Step 2, Part 2: Hardware gap
**Today.** The largest gate-based quantum computer on qBraid's device list has **107** physical qubits (Rigetti Cepheus-1-108Q, checked with `QbraidProvider().get_devices()` on Nov 14, 2026). Our circuit for 15 used 12 qubits and still needed a precompiled shortcut that only works because we already knew the answer's structure.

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

  ML-KEM-768 is faster than RSA-2048 at every step (keys about 500× faster to make, the receiver about 11× faster) and close to X25519. The cost is about 1.7 KB more per handshake: nothing on fiber, about 2 seconds on a 9,600 bit/s serial link, which is why legacy links get gateways (step 3 above).
- **Hybrid example:** ML-KEM-768 and a pre-shared key feed HKDF to derive an AES-256-GCM key. The notebook checks that the recipient can open the message and rejects altered ciphertext.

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
We considered it: make p and q much larger so Shor needs a bigger quantum computer. See the larger RSA keys section in [Grid Planner](4_grid_planner.ipynb).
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

The fictional network in [the diagram](network_diagram.svg) uses ML-KEM and a
distinct 256-bit pre-shared key per link. Operators can assess secrecy and migration
timelines in [the planner](4_grid_planner.ipynb) and try policy outcomes in the
[offline prototype](../Pitch/demo/agile_link.py). When a key source is revoked, the
operator establishes a new session. The default threshold of two sources makes a
one-source session degraded if fallback is permitted, and down if fail-closed is set.

### Step 3, Part 3: Teleportation exercise

The standalone [circuit](3_secure_grid_link.ipynb) recovered the destination state
in 1,024 of 1,024 local shots. The IonQ noisy simulator recovered it in 194 of 200
shots (job `ionq:ionq:sim:simulator-ae95-qjob-6af8b9bdc8f5265fb3f203ad`).
