# 3-minute presentation

Slides: https://claude.ai/artifact/8aR2qe8NWmz6ofqDiJ7H32. The link is private until it is shared
from the deck's Share menu, which can also export it to PowerPoint or PDF.

Six slides at about 30 seconds each, roughly 430 words in total. Times are guides.

**1. Grid Link (~20 s).** Hi, we’re Ar-Raniry, Alex, Magnus and Tristan. Our project is Grid Link: a
key exchange for power-grid links that stays secure even when one of its key sources fails. We built
it, tested it, measured it and put it inside a working encrypted messenger.

**2. The problem (~30 s).** Grid equipment stays in service for decades. Attackers can record control
traffic today and decrypt it once quantum computers break RSA. But no single replacement is safe
either. Post-quantum schemes are new, and some have been broken outright: SIDH, Rainbow. QKD catches
eavesdroppers, but it’s short-range and a cut fiber means no key. A pre-shared key is quantum-safe,
but if it leaks, that link is open. Each of these can fail within a grid asset’s lifetime.

**3. The design (~35 s).** Grid Link collects up to three secrets: an ML-KEM-768 shared secret, a
pre-shared 256-bit key, and a QKD key from a simulated BB84 link, fetched over the same ETSI
interface real QKD hardware uses. An HKDF combiner mixes them with labels and a hash of the whole
handshake, so the key stays secret as long as any one family holds, and nobody can quietly strip a
family out. When a family fails, the operator revokes it with one checkbox, or the QKD alarm drops it
automatically. The link reports SECURE, DEGRADED or DOWN, and the operator chooses whether to fail
open or closed.

**4. Inside the messenger (~30 s).** A teammate asked us to integrate Grid Link with his messenger.
The handshake rides inside the messenger’s normal signed and encrypted messages, so it’s
authenticated without any new keys. Each message carries a badge showing which families protect it.
Here the link goes from three families to two when we tap the fiber, down to one when we also revoke
the lattice, and back again. The server only ever sees ciphertext.

**5. Results (~30 s).** A full three-family handshake takes 13 milliseconds, about a third of the
time the messenger already spends encrypting a single RSA message. Falling back when QKD fails costs
nothing extra. All 16 combinations of failed families behaved as designed, and in 300 sessions with
almost a third of fibers tapped, every session stayed secure. 24 automated tests pass, and a scripted
two-browser run covers every scenario.

**6. Honest limits (~25 s).** The QKD alarm usually misses an eavesdropper who touches only a few
percent of the photons; privacy amplification has to cover that. Authentication still relies on RSA
signatures, so ML-DSA is next. And our QKD is simulated, so the next step there is a real key manager.
We used Claude Code throughout, and the report documents how. Thanks — questions?
