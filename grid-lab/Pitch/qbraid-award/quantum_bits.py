"""Quantum random bits for Photon Patrol, measured through qBraid.

A Hadamard on every qubit puts each one in an equal blend of 0 and 1; measuring picks one at random. On a real
quantum computer that randomness comes from physics (the same idea as the warm-up's QRNG). The bits are written
straight into the game file, so the published game stays one self-contained page.
"""
from __future__ import annotations

import datetime as _dt
import json
import re
from pathlib import Path

from qiskit import QuantumCircuit

HERE = Path(__file__).resolve().parent
GAME = HERE / "game" / "photon_patrol.html"


def qrng_circuit(n_qubits: int = 16) -> QuantumCircuit:
    qc = QuantumCircuit(n_qubits, n_qubits)
    qc.h(range(n_qubits))
    qc.measure(range(n_qubits), range(n_qubits))
    return qc


def _bits_from_result(data, n_qubits: int):
    """Shot-by-shot bits if the result has them; otherwise rebuild from counts (see note)."""
    meas = getattr(data, "measurements", None)
    if callable(meas):
        meas = meas()
    if meas is not None:
        try:
            rows = [list(map(int, row)) for row in meas]
            if rows and len(rows[0]) >= 1:
                return [b for row in rows for b in row], "per-shot measurements"
        except Exception:
            pass
    # Counts lose the shot order, and some backends return them sorted, which makes the high bits run in order.
    # Keep only the low 8 bits of each outcome: those stay unpredictable even when the outcomes are sorted.
    counts = data.get_counts()
    bits = []
    for bitstring, c in counts.items():
        s = str(bitstring).replace(" ", "").zfill(n_qubits)[-8:]
        for _ in range(int(c)):
            bits.extend(int(ch) for ch in s)
    return bits, "counts (low 8 bits per outcome)"


def measure_bits(device_id: str = "qbraid:qbraid:sim:qir-sv", n_qubits: int = 16, shots: int = 1000,
                 options: dict | None = None, job_id: str | None = None) -> dict:
    """Run (or reload) the random-bit circuit on a qBraid device and return the bits with their provenance."""
    from qbraid.runtime import QbraidProvider, load_job
    import warnings
    warnings.filterwarnings("ignore", message="Circuit contains measurement gates")
    if job_id:
        job = load_job(job_id)
    else:
        job = QbraidProvider().get_device(device_id).run(qrng_circuit(n_qubits), shots=shots, **(options or {}))
    bits, how = _bits_from_result(job.result().data, n_qubits)
    kind = "real quantum computer" if ":qpu:" in device_id else ("emulator" if "emulator" in device_id else "simulator")
    return {"device": device_id, "kind": kind, "job_id": str(job.id), "shots": shots, "qubits": n_qubits,
            "source": how, "bits": bits, "share_of_ones": sum(bits) / max(len(bits), 1),
            "generated": _dt.datetime.now().strftime("%Y-%m-%d %H:%M")}


def measure_bits_local(n_qubits: int = 16, shots: int = 1000) -> dict:
    """Offline pipeline test on Qiskit Aer. NOT quantum randomness from hardware; never ship it as such."""
    from qiskit_aer import AerSimulator
    mem = AerSimulator().run(qrng_circuit(n_qubits), shots=shots, memory=True).result().get_memory()
    bits = [int(ch) for shot in mem for ch in shot]
    return {"device": "local:aer", "kind": "local test", "job_id": "local", "shots": shots, "qubits": n_qubits,
            "source": "per-shot memory", "bits": bits, "share_of_ones": sum(bits) / len(bits),
            "generated": _dt.datetime.now().strftime("%Y-%m-%d %H:%M")}


def inject(result: dict, game_path: Path | str = GAME, device_name: str | None = None, max_bits: int = 20000) -> Path:
    """Write the bits into the game's <script id="qbits"> block, keeping it a single self-contained file."""
    game_path = Path(game_path)
    with open(game_path, encoding="utf-8", newline="") as f:      # keep the file's own line endings
        html = f.read()
    payload = {k: result[k] for k in ("device", "kind", "job_id", "shots", "qubits", "generated")}
    payload["device_name"] = device_name or result["device"]
    payload["bits"] = result["bits"][:max_bits]
    block = '<script id="qbits">window.QUANTUM_BITS = ' + json.dumps(payload, separators=(",", ":")) + ";</script>"
    new, n = re.subn(r'<script id="qbits">.*?</script>', lambda _m: block, html, count=1, flags=re.S)
    if n != 1:
        raise RuntimeError(f'No <script id="qbits"> block found in {game_path}')
    with open(game_path, "w", encoding="utf-8", newline="") as f:
        f.write(new)
    return game_path
