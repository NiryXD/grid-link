# Sources

Checked Nov 14, 2026. "Search summary" means we read a search-engine summary, not the page itself (the page blocked our fetch). Open those before quoting them on a slide.

## Agencies and standards
- NIST CSWP 39, *Considerations for Achieving Crypto Agility: Strategies and Practices* (Dec 19, 2025; updated June 29, 2026): https://csrc.nist.gov/pubs/cswp/39/upd1/considerations-for-achieving-crypto-agility/final
- NIST IR 8547, *Transition to Post-Quantum Cryptography Standards* (final Oct 27, 2026; search summary): https://quantumcomputingreport.com/nist-releases-final-ir-8547-establishing-definitive-post-quantum-cryptography-transition-timeline-and-deprecation-schedules/ · draft: https://nvlpubs.nist.gov/nistpubs/ir/2024/NIST.IR.8547.ipd.pdf
- NIST selects HQC (Mar 11, 2025): https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption
- FIPS 203 (ML-KEM): https://csrc.nist.gov/pubs/fips/203/final · FIPS 204 (ML-DSA): https://csrc.nist.gov/pubs/fips/204/final
- NSA, Quantum Key Distribution and Quantum Cryptography (search summary; page blocked our fetch): https://www.nsa.gov/Cybersecurity/Quantum-Key-Distribution-QKD-and-Quantum-Cryptography-QC/
- NSA CNSA 2.0 timeline (search summary): https://www.encryptionconsulting.com/education-center/what-is-cnsa-2-0/
- UK NCSC, Quantum networking technologies: https://www.ncsc.gov.uk/whitepaper/quantum-security-technologies
- BSI / ANSSI / NLNCSA / Swedish Armed Forces, *Position Paper on Quantum Key Distribution* (Jan 2024): https://cyber.gouv.fr/en/publications/jointly-led-international-publications/position-paper-on-quantum-key-distribution/
- RFC 10024, PQ/T Hybrids for TLS 1.3 (Aug 2026): https://datatracker.ietf.org/doc/rfc10024/
- IETF LAMPS, Composite ML-KEM: https://datatracker.ietf.org/doc/draft-ietf-lamps-pq-composite-kem/

## Attacks and breaks
- SIKE broken in about an hour on one core (Castryck and Decru, 2022): https://www.securityweek.com/nist-post-quantum-algorithm-finalist-cracked-using-classical-pc
- Rainbow broken in a weekend on a laptop (Beullens, 2022): https://ia.cr/2022/632
- KyberSlash (TCHES 2025): https://eprint.iacr.org/2024/1049
- QKD detector blinding (Lydersen et al., Nature Photonics 4, 686, 2010): https://arxiv.org/abs/1008.4593

## QKD in the field and in space
- Evans et al., *Trusted Node QKD at an Electrical Utility* (EPB, 2021): https://arxiv.org/abs/2103.09877
- Liao et al., satellite-to-ground QKD, Nature 549, 43 (2017): https://arxiv.org/abs/1707.00542
- Micius trusted-relay operation (2018): https://arxiv.org/abs/1801.04418

## Adoption and grid
- Cloudflare, post-quantum key exchange to origins: https://blog.cloudflare.com/automatic-key-exchange-for-origins/
- Quantum-GUARD Act (CyberScoop, Aug 2026): https://cyberscoop.com/quantum-guard-act-electric-grid-cybersecurity/
- Satellite PQC constraints (Help Net Security, Nov 2025): https://www.helpnetsecurity.com/2025/11/24/ludovic-monnerat-swiss-armed-forces-securing-satellite-architecture/
- UTC survey, 60% of utilities use satellite communications (older press release): https://prnewswire.com/news-releases/utc-survey-shows-that-60-of-utilities-currently-use-satellite-communications-146082335.html
- Everything grid-protocol-specific (DNP3, IEC 61850, NERC CIP, Gidney qubit estimates): see `../Labs/WRITEUP.md` and its sources.
- Value slide, "2,000+ public power utilities": American Public Power Association, "Public Power" stats page (about 2,000 community-owned electric utilities in the U.S.): https://www.publicpower.org/public-power. **Not yet opened by us: check the number before quoting it.**
- Value slide, "500× faster key setup": ML-KEM-768 vs RSA-2048 key generation (0.071 ms vs 37.8 ms), our measurement on qBraid Lab, `../Labs/WRITEUP.md` Step 2. "$0.6–1.8M saved": our estimate, $100K–300K per QKD link, 3 links instead of 9.
