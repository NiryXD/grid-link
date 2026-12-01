"""Teaching prototype for combining ML-KEM-768 and a 256-bit pre-shared key.

Run after installing kyber-py: python agile_link.py [--scenario 1-5].
For the authenticated messenger protocol, see messenger/docs/gridlink.md.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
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
class PSKSource:
    """A 256-bit key loaded at commissioning and rotated on a schedule. Grover only halves it to 128 bits."""
    key: bytes = field(default_factory=lambda: secrets.token_bytes(32))
    name: str = "Pre-shared key"
    family: str = "symmetric"
    detail: str = "256-bit commissioning key"

    def establish(self) -> bytes:
        return self.key


# ---------- policy and combiner ----------

@dataclass
class Policy:
    """What an operator edits to move the link laterally. No code or hardware change."""
    revoked_families: set[str] = field(default_factory=set)
    min_families: int = 2
    fail_closed: bool = False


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
    key = hkdf(ikm, info) if used and (len(families) >= policy.min_families or not policy.fail_closed) else None
    if not used:
        status = "LINK DOWN: no key source available"
    elif key is None:
        status = "LINK DOWN: policy requires more key families"
    elif len(families) < policy.min_families:
        status = f"DEGRADED: key rests on {len(families)} family ({', '.join(families)}); fallback allowed"
    else:
        status = f"SECURE: key rests on {len(families)} independent families ({', '.join(families)})"
    return {"notes": notes, "status": status, "key": key}


# ---------- scenarios ----------

def scenarios():
    psk = PSKSource()  # same commissioning key across the demo
    return [
        ("Both sources available", [MLKEMSource(), psk], Policy()),
        ("Operator revokes ML-KEM", [MLKEMSource(), psk], Policy(revoked_families={"lattice"})),
        ("Operator revokes the pre-shared key", [MLKEMSource(), psk], Policy(revoked_families={"symmetric"})),
        ("ML-KEM revoked under fail-closed policy",
         [MLKEMSource(), psk], Policy(revoked_families={"lattice"}, fail_closed=True)),
        ("Both sources revoked",
         [MLKEMSource(), psk], Policy(revoked_families={"lattice", "symmetric"})),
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
            print(f"     session key fingerprint {hashlib.sha256(r['key']).hexdigest()[:16]}...")


if __name__ == "__main__":
    main()
