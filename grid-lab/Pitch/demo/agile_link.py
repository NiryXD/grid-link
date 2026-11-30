"""UT Intelligence Agile Link: a crypto-agile key setup for one grid link (teaching prototype).

The idea: a link never depends on one kind of cryptography. It draws key material from several
independent families (lattice math, physics, a pre-shared symmetric key) and combines them, so the key
stays safe while ANY one family holds. When a family fails (the QKD alarm trips, or a break in lattice
math is announced) the operator changes a policy line, not the hardware: the link moves laterally to
the families that are still standing and keeps running.

Key sources:
  ML-KEM-768   real FIPS 203 key exchange (kyber-py)                       family: lattice
  BB84         SIMULATED quantum key distribution with an error-rate alarm   family: physics
  PSK          a pre-shared 256-bit key, rotated by hand (Grover-safe)       family: symmetric

Run:  pip install kyber-py==1.2.0
      python agile_link.py              (all scenarios)
      python agile_link.py --scenario 3

NOT production crypto. The combiner below is a simple HKDF over labelled secrets; real systems use a
reviewed combiner that also binds the ciphertexts (see draft-ietf-lamps-pq-composite-kem) and an
authenticated channel for QKD's classical side.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import math
import secrets
from dataclasses import dataclass, field

from kyber_py.ml_kem import ML_KEM_768


class SourceDown(Exception):
    """A key source could not deliver a trustworthy secret this round."""


# ---------- key sources ----------

class MLKEMSource:
    name, family = "ML-KEM-768", "lattice"

    def establish(self) -> bytes:
        ek, dk = ML_KEM_768.keygen()            # substation B's key pair
        secret_a, ct = ML_KEM_768.encaps(ek)    # control center A encapsulates to B
        secret_b = ML_KEM_768.decaps(dk, ct)    # B recovers the same secret
        if secret_a != secret_b:
            raise SourceDown("decapsulation mismatch")
        self.detail = f"public key {len(ek)} B, ciphertext {len(ct)} B"
        return secret_a


@dataclass
class BB84Source:
    """Simulated BB84 on a fiber with normal noise e0 and a spy reading a share `spy` of the photons."""
    e0: float = 0.022          # the link's measured noise floor
    alarm: float = 0.055       # alarm level for 200 test bits (1% false alarms; see Labs/WRITEUP.md)
    spy: float = 0.0
    photons: int = 4000
    test_bits: int = 200
    name: str = "BB84 (simulated)"
    family: str = "physics"
    detail: str = ""

    def establish(self) -> bytes:
        rng = secrets.SystemRandom()
        sifted_a, sifted_b = [], []
        for _ in range(self.photons):
            bit, basis_a, basis_b = rng.getrandbits(1), rng.getrandbits(1), rng.getrandbits(1)
            sent_bit, sent_basis = bit, basis_a
            if rng.random() < self.spy:                     # intercept-resend
                basis_e = rng.getrandbits(1)
                sent_bit = bit if basis_e == basis_a else rng.getrandbits(1)
                sent_basis = basis_e
            got = sent_bit if basis_b == sent_basis else rng.getrandbits(1)
            if rng.random() < self.e0:                      # line noise
                got ^= 1
            if basis_a == basis_b:
                sifted_a.append(bit)
                sifted_b.append(got)
        test = rng.sample(range(len(sifted_a)), self.test_bits)
        qber = sum(sifted_a[i] != sifted_b[i] for i in test) / self.test_bits
        self.detail = f"error rate {qber:.1%} on {self.test_bits} test bits (alarm {self.alarm:.1%})"
        if qber > self.alarm:
            raise SourceDown(f"QKD alarm: error rate {qber:.1%} > {self.alarm:.1%}, key discarded")
        test_set = set(test)
        key_a = [b for i, b in enumerate(sifted_a) if i not in test_set]
        # Error correction is skipped here (we use Alice's copy); privacy amplification shrinks the key
        # to BB84's secret fraction 1 - 2h(Q) before hashing.
        keep = 1 - 2 * _h(max(qber, 1e-9))
        bits = key_a[: int(len(key_a) * keep)]
        if len(bits) < 256:
            raise SourceDown("too little key left after privacy amplification")
        return hashlib.sha256(bytes(bits)).digest()


@dataclass
class PSKSource:
    """A 256-bit key loaded at commissioning and rotated on a schedule. Grover only halves it to 128 bits."""
    key: bytes = field(default_factory=lambda: secrets.token_bytes(32))
    name: str = "Pre-shared key"
    family: str = "symmetric"
    detail: str = "256-bit, rotated quarterly"

    def establish(self) -> bytes:
        return self.key


def _h(p: float) -> float:
    return -p * math.log2(p) - (1 - p) * math.log2(1 - p)


# ---------- policy and combiner ----------

@dataclass
class Policy:
    """What an operator edits to move the link laterally. No code or hardware change."""
    revoked_families: set[str] = field(default_factory=set)
    min_families: int = 2      # the key must rest on at least this many independent families


def hkdf(ikm: bytes, info: bytes, salt: bytes = b"UT-Intelligence-agile-link-v1", length: int = 32) -> bytes:
    prk = hmac.new(salt, ikm, hashlib.sha256).digest()
    out, block, i = b"", b"", 1
    while len(out) < length:
        block = hmac.new(prk, block + info + bytes([i]), hashlib.sha256).digest()
        out, i = out + block, i + 1
    return out[:length]


def establish_link(sources: list, policy: Policy) -> dict:
    used, notes = [], []
    for s in sources:
        if s.family in policy.revoked_families:
            notes.append(f"  - {s.name:18s} skipped: family '{s.family}' revoked by policy")
            continue
        try:
            secret = s.establish()
            used.append((s, secret))
            notes.append(f"  + {s.name:18s} ok ({s.detail})")
        except SourceDown as e:
            notes.append(f"  ! {s.name:18s} DOWN: {e}")
    families = sorted({s.family for s, _ in used})
    # Combine: every secret goes in, each labelled with its source, so the result is secret if ANY input is.
    ikm = b"".join(s.name.encode() + b"\x00" + sec for s, sec in used)
    info = ("|".join(s.name for s, _ in used)).encode()
    key = hkdf(ikm, info) if used else None
    if not used:
        status = "LINK DOWN: no key source available"
    elif len(families) < policy.min_families:
        status = f"DEGRADED: key rests on {len(families)} family ({', '.join(families)}); SOC alerted, link stays up"
    else:
        status = f"SECURE: key rests on {len(families)} independent families ({', '.join(families)})"
    return {"notes": notes, "status": status, "key": key}


# ---------- scenarios ----------

def scenarios():
    psk = PSKSource()  # same commissioning key across the demo
    return [
        ("Normal day", [MLKEMSource(), BB84Source(), psk], Policy()),
        ("Someone taps the fiber (spy reads 60% of photons)", [MLKEMSource(), BB84Source(spy=0.6), psk], Policy()),
        ("A break in lattice math is announced: operator revokes 'lattice'",
         [MLKEMSource(), BB84Source(), psk], Policy(revoked_families={"lattice"})),
        ("Lattice revoked AND the fiber is tapped",
         [MLKEMSource(), BB84Source(spy=0.6), psk], Policy(revoked_families={"lattice"})),
        ("Substation with no QKD fiber (most links)", [MLKEMSource(), psk], Policy()),
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--scenario", type=int, help="run one scenario (1-5)")
    args = ap.parse_args()
    for i, (title, sources, policy) in enumerate(scenarios(), 1):
        if args.scenario and i != args.scenario:
            continue
        r = establish_link(sources, policy)
        print(f"\n[{i}] {title}")
        print("\n".join(r["notes"]))
        print(f"  => {r['status']}")
        if r["key"]:
            print(f"     session key fingerprint {r['key'].hex()[:16]}...")


if __name__ == "__main__":
    main()
