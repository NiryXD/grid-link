<!-- Generated from WHITE_PAPER.tex by assets/build/tex_to_md.py; edit the .tex instead. -->

# Crypto-Agile Key Establishment for Quantum-Safe Power-Grid Communications

Niry<sup>1</sup>, Ahmed Ofoli<sup>1</sup>, Tristan Lopez<sup>1</sup>, Matthew<sup>2</sup>, Preston Allen<sup>3</sup>  
<sup>1</sup>University of Tennessee, Knoxville · <sup>2</sup>University of Alabama in Huntsville · <sup>3</sup>University of Tennessee at Chattanooga  
Tennessee Quantum Hackathon 2026, Track 1: Secure the Grid. November 14, 2026  

> **Abstract.** Power-grid equipment remains in service for 20 to 40 years, longer than any single cryptographic assumption can be relied upon. RSA and elliptic-curve schemes are broken by Shor's algorithm, post-quantum schemes rest on unproven hardness assumptions, and quantum key distribution (QKD) is limited in range and provides no authentication. We propose a crypto-agile design in which every utility link derives its session key from at least two independent families: lattice-based ML-KEM, a pre-shared AES-256 key and, on short high-value links, BB84 QKD. The key remains secure if any one input is secure, and a compromised family is withdrawn by a policy change rather than a hardware replacement. We prove the security of the combiner in the random-oracle model, derive detection bounds for the QKD alarm, report BB84 measurements on qBraid backends, and evaluate a prototype on a ten-node network modeled on a utility QKD testbed.
>
> **Keywords:** post-quantum cryptography, quantum key distribution, crypto agility, KEM combiners, SCADA security

## 1 Introduction

An adversary can record encrypted grid traffic today and decrypt it once a cryptographically relevant quantum computer exists, and planning data and engineering models remain sensitive for a decade or longer. Firmware signatures rely on the same vulnerable problems; a forged update to a relay still in service in 2045 would give an attacker control of it. Estimates for factoring RSA-2048 have fallen from $`2\times10^{7}`$ noisy qubits [1] to fewer than $`10^{6}`$ [2]. NIST IR 8547 deprecates RSA and elliptic-curve schemes after 2030 and disallows them after 2035 [3]. Mosca's criterion [4] states that data is already at risk when

```math
x + y > z, \tag{1}
```

where $`x`$ is the required secrecy lifetime, $`y`$ the migration time and $`z`$ the time until such a computer exists. Firmware signing has $`x \ge 20`$ and $`y \in [5,10]`$ years, so (1) holds for every $`z < 25`$ years.

A single post-quantum replacement would again leave the grid dependent on one assumption. Our contributions are (i) a key-establishment design in which each link depends on at least two independent families, with withdrawal of a family expressed as policy; (ii) a proof that the combined key is secure if any one input is; (iii) detection bounds for the BB84 alarm, with measurements on qBraid backends; and (iv) a prototype evaluation and deployment plan.

## 2 Background and Related Work

### 2.1 Post-quantum cryptography

NIST standardized the lattice-based ML-KEM and ML-DSA and the hash-based SLH-DSA in 2024 [3]. Their hardness assumptions are unproven: the isogeny scheme SIKE was broken in about an hour on one classical core [5], the Rainbow signature finalist in a weekend on a laptop [6], and KyberSlash recovered keys from timing variations in deployed ML-KEM code, including embedded Arm targets [7]. In 2025 NIST selected the code-based HQC as a backup KEM.

### 2.2 Quantum key distribution

BB84 [8] derives its security from physics, and a key can be extracted whenever the quantum bit error rate (QBER) is below about 11% [9]. Photons are lost in fiber and cannot be amplified; EPB's utility field trial obtained 1.3–1.9 kbit/s over 3 to 10 km [10], and longer paths need trusted relays. QKD does not authenticate the endpoints, and detector blinding extracted the full key from two commercial systems without raising the error rate [11]. The NSA and the UK NCSC do not endorse QKD, and four European agencies advise that PQC be prioritized [12].

### 2.3 Hybrid key exchange and combiners

KEM combiners, which yield a key secure if any component is, were formalized by Giacon et al. [13] and Bindel et al. [14]; hybrid X25519 + ML-KEM for TLS 1.3 is specified in RFC 10024 [15], and NIST CSWP 39 discusses crypto agility [16]. We extend this to three families with distinct failure modes (Table 1) and a withdrawal policy.

| Family | Assumption | Known failure modes | Auth. |
|:--|:--|:--|:--|
| ML-KEM | Module-LWE | Cryptanalysis; timing leaks [7] | ML-DSA |
| PSK | Key secrecy | Theft; rotation errors | HMAC |
| BB84 QKD | Physics | Detector attacks [11]; $`{\sim}100`$ km | None |
| RSA/ECDH | Factoring, DLP | Shor; disallowed 2035 | Until broken |

*Table 1. Key-establishment families (PSK: pre-shared AES-256 key). Grover's algorithm reduces attacks on AES-256 only to about $`2^{128}`$ operations.*

## 3 System and Threat Model

The network has two control centers (CC1, CC2) and eight substations joined by nine fiber links of 3.4 to 90 km, with QKD link lengths matched to EPB's testbed [10]. Each link $`\ell`$ is assigned families $`F_\ell`$ with $`|F_\ell| \ge 2`$: ML-KEM and a PSK everywhere, and BB84 on the three links of 15 km or less that carry the longest-lived traffic (CC1–CC2, CC1–S1, CC1–S2). The adversary records all traffic, can tap and disturb any fiber, and may eventually break any one family by cryptanalysis, a quantum computer or an implementation flaw. Endpoints are assumed uncompromised.

## 4 Construction

### 4.1 Key combiner

Each family $`i \in F_\ell`$ delivers a $`\lambda`$-bit secret $`k_i`$, with $`\lambda = 256`$. The session key is

```math
K_\ell = \mathrm{HKDF}\bigl(s,\; k_1 \,\|\, \cdots \,\|\, k_m,\; \mathrm{ctx}_\ell\bigr), \tag{2}
```

where the secrets have fixed lengths and order and $`\mathrm{ctx}_\ell`$ binds the link identity, $`F_\ell`$ and the handshake transcript.

### 4.2 Family policy

Let $`R`$ be the families revoked by the operator and $`A_\ell`$ those whose run-time checks failed on link $`\ell`$ (e.g., a tripped QKD alarm). Only secrets from the active set

```math
S_\ell = F_\ell \setminus (R \cup A_\ell) \tag{3}
```

enter (2). The link is *secure* if $`|S_\ell| \ge 2`$ and *degraded*, operating with an alert, if $`|S_\ell| = 1`$. As $`F_\ell`$ and $`R`$ are configuration data, withdrawing a family needs no hardware or code change. Degraded links stay up, since losing control communication is the greater hazard.

### 4.3 Authentication and firmware

Handshakes are authenticated with ML-DSA and, independently of any public-key assumption, with an HMAC under the PSK. Firmware is verified with hash-based signatures (SLH-DSA, LMS or XMSS), which share no assumption with lattices.

## 5 Security Analysis

**Theorem 1.** *Model HKDF as a random oracle $`H`$. Suppose that for some $`j \in S_\ell`$ the secret $`k_j`$ is uniform on $`\{0,1\}^\lambda`$ and independent of the adversary's view. Then any adversary making $`q`$ queries to $`H`$ distinguishes $`K_\ell`$ from uniform with advantage at most $`q/2^{\lambda}`$. If $`k_j`$ is the ML-KEM secret, the bound is $`q/2^{\lambda} + \mathrm{Adv}^{\mathrm{ind\text{-}cca}}_{\text{ML-KEM}}`$.*

*Proof.* Unless the adversary queries $`H`$ on the exact input of (2), $`K_\ell`$ is uniform and independent of its view. By the fixed-length encoding, such a query contains $`k_j`$ in position $`j`$; as $`k_j`$ is uniform given the view, each query matches with probability at most $`2^{-\lambda}`$, and a union bound over $`q`$ queries gives the claim. For ML-KEM, first replace the encapsulated key by a uniform string, at a cost bounded by the IND-CCA advantage. $`\square`$

**Corollary 1.** *If $`|F_\ell| \ge 2`$ and at most one family is broken, $`K_\ell`$ satisfies the bound of Theorem 1.*

*Proof.* An unbroken family remains in $`S_\ell`$, and a broken, unrevoked family only contributes a known input. $`\square`$

**Lemma 1.** *Let an intercept-resend attack act on a fraction $`f`$ of pulses on a link with intrinsic error rate $`e_0`$, and let the alarm fire when the error rate on $`n`$ randomly sampled test bits is at least $`\tau`$. Then the expected error rate is*

```math
e(f) = e_0 + f\left(\tfrac14 - e_0\right), \tag{4}
```

*and the false-alarm and missed-detection probabilities satisfy*

```math
\alpha \le e^{-2n(\tau - e_0)^2}, \qquad
  \beta \le e^{-2n(e(f) - \tau)^2} \quad (e(f) > \tau). \tag{5}
```

*Proof.* An intercepted pulse is measured in the wrong basis with probability $`\tfrac12`$, and then Bob's sifted bit is wrong with probability $`\tfrac12`$, giving error probability $`\tfrac14`$ on intercepted pulses and $`e_0`$ otherwise. The test bits are independent Bernoulli variables with mean $`e_0`$ or $`e(f)`$, and both bounds follow from Hoeffding's inequality. $`\square`$

By (4), an attack on a fraction

```math
f < f^\ast = \frac{\tau - e_0}{1/4 - e_0} \tag{6}
```

is undetected in expectation, and privacy amplification removes the information it yields. Since the key rate $`r = 1 - 2h(e)`$ is positive only for $`e < 11\%`$ [9], no threshold may exceed that value. Fig. 1 uses exact binomial tails rather than the bounds (5).

![Figure 1](assets/wp_fig_alarm.svg)

*Figure 1. Probability that the alarm fires versus the intercepted fraction $`f`$, for $`e_0 = 0.20\%`$ and thresholds chosen so that $`\alpha \le 1\%`$. Vertical lines mark $`f^\ast`$.*

## 6 Experimental Evaluation

### 6.1 BB84 measurements

We ran BB84 as a 16-qubit circuit on qBraid backends (November 14, 2026). Without an eavesdropper the sifted keys agreed on 93 of 93 bits; under full intercept-resend ($`f = 1`$), 31 of 93 disagreed (33%; expected 25%). Table 2 gives each backend's intrinsic error rate.

| Backend | Errors / bits | $`e_0`$ |
|:--|--:|--:|
| Quantinuum H2 emulator | 6 / 3,000 | 0.20% |
| IonQ simulator (noisy) | 1 / 3,000 | 0.03% |
| IonQ simulator, Forte-1 noise model | 0 / 3,000 | 0.00% |
| qBraid noise-free simulator | 0 / 3,000 | 0.00% |

*Table 2. Intrinsic QBER without an eavesdropper. The Forte-1 model places its errors on two-qubit gates, which BB84 does not use.*

With $`e_0 = 0.20\%`$ and $`n = 200`$, the threshold $`\tau = 1.5\%`$ (three or more errors) gives an exact $`\alpha = 0.78\%`$ and $`f^\ast \approx 5.2\%`$; with $`n = 1{,}000`$, $`\tau = 0.7\%`$ and $`f^\ast \approx 2.0\%`$. Because the backends disagree, each link's threshold must be calibrated from its own measured noise.

### 6.2 Agile-link prototype

The prototype combines ML-KEM-768 (`cryptography` library), a simulated BB84 channel and a PSK according to (2) and (3). In all five scenarios of Table 3 the resulting state agrees with the policy.

| Scenario | Event | $`\lvert S_\ell \rvert`$ | State |
|:--|:--|:-:|:--|
| Normal operation | All three families deliver | 3 | Secure |
| Fiber tap ($`f = 0.6`$) | QBER $`13.5\% > \tau`$; key discarded | 2 | Secure |
| Lattice break | Operator revokes ML-KEM | 2 | Secure |
| Combined | ML-KEM revoked; QKD alarm | 1 | Degraded |
| Link without QKD | ML-KEM and PSK | 2 | Secure |

*Table 3. Prototype scenarios; rows 1–4 use a QKD-equipped link and $`\tau = 5.5\%`$.*

### 6.3 Performance and link planning

On a qBraid Lab CPU, ML-KEM-768 key generation, encapsulation and decapsulation take 0.071, 0.017 and 0.027 ms, against 37.8, 0.021 and 0.298 ms for RSA-2048. The handshake grows from 550 to 2,272 bytes, about 2 s on a 9,600 bit/s serial line.

With EPB's measured loss of 0.33 dB/km, intrinsic error of 1.4% and key rate of 1,310 bit/s at 3.4 km [10], a link-planning model finds that every link of 15 km or less supports QKD, links of 30 and 35 km yield only 171 and 116 bit/s, and a 90 km link would need a threshold above 11%. In a stress test with $`z = 15`$ years and ML-KEM broken, a PQC-only design exposes the three links whose secrets need $`x + y = 17`$ to 18 years; the agile design exposes none, as the QKD links keep two families and the other six run degraded on the PSK.

## 7 Deployment and Limitations

We propose three phases. In years 0–1, the utility inventories its cryptography, writes agility and post-quantum signing into procurement specifications, and deploys hybrid ML-KEM on VPNs. In years 1–3, ML-KEM and PSKs are deployed on every SCADA link, and a QKD pilot on CC1–CC2 calibrates alarm thresholds. In years 3–7, QKD is extended only where pilot data support it, HQC is added as a second post-quantum family, and RSA-only devices are retired before 2035. Legacy RTUs and IEC 61850 GOOSE traffic, with its 4 ms delivery budget, are served by bump-in-the-wire gateways that run the policy and PQC and authenticate messages with symmetric keys. Satellites, with 15 to 20 year lifetimes, need the same swappable primitives; satellite QKD still relies on trusted relays [17]. QKD, the only hardware cost, we estimate at several hundred thousand dollars per link.

The BB84 data come from simulators and an emulator (a job on the IonQ Forte QPU was not retrieved in time), the prototype simulates the QKD channel, and the combiner (2) is expository; production systems should use a reviewed construction such as Composite ML-KEM [18]. The network is synthetic and QKD costs are estimates.

## 8 Conclusion

Combining ML-KEM, a pre-shared key and, where justified, QKD gives session keys that survive the failure of any one family, and expressing the family set as policy lets a utility respond to a future break without replacing hardware.

## References

1. C. Gidney and M. Ekerå, *Quantum* 5, 433 (2021), arXiv:1905.09749.
2. C. Gidney, arXiv:2505.15917 (2025).
3. NIST, IR 8547 (2026); FIPS 203, 204, 205 (2024); SP 800-208 (2020).
4. M. Mosca, *IEEE Secur. Priv.* 16(5), 38 (2018).
5. W. Castryck and T. Decru, in *EUROCRYPT 2023*, ia.cr/2022/975.
6. W. Beullens, in *CRYPTO 2022*, ia.cr/2022/214.
7. D. J. Bernstein *et al.*, KyberSlash, *IACR TCHES* (2025), ia.cr/2024/1049.
8. C. H. Bennett and G. Brassard, in *Proc. IEEE ICCSSP*, 175 (1984).
9. P. W. Shor and J. Preskill, *Phys. Rev. Lett.* 85, 441 (2000).
10. P. G. Evans *et al.*, arXiv:2103.09877 (2021).
11. L. Lydersen *et al.*, *Nat. Photonics* 4, 686 (2010).
12. BSI, ANSSI, NLNCSA and SAF, *Position Paper on QKD* (2024).
13. F. Giacon, F. Heuer and B. Poettering, in *PKC 2018*, LNCS 10769, 190.
14. N. Bindel *et al.*, in *PQCrypto 2019*, LNCS 11505, 206.
15. IETF, RFC 10024, Hybrid key exchange in TLS 1.3 (2026).
16. NIST, CSWP 39, *Considerations for Achieving Crypto Agility* (2025).
17. S.-K. Liao *et al.*, *Phys. Rev. Lett.* 120, 030501 (2018).
18. IETF LAMPS, Composite ML-KEM, Internet-Draft.
