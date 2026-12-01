"""UT Intelligence Link Calibrator (qBraid Award side project, separate from the main pitch).

Sets a quantum-key link's alarm from noise measured on real devices. Each qBraid device stands in for one
fiber link: we run the same batched BB84 circuit as Labs/1_bb84_eavesdropper.ipynb with no spy, measure the error
rate (QBER), and turn it into an alarm level, a false-alarm rate and how much a careful spy could hide.

Outputs (write_outputs):
  calibration_results.json   every number and job ID
  calibration_report.html    one self-contained page: publish it as a qBraid artifact
"""
from __future__ import annotations

import base64
import datetime as _dt
import io
import json
import math
from pathlib import Path

import numpy as np
from qiskit import QuantumCircuit

HERE = Path(__file__).resolve().parent
BB84_LIMIT = 0.11          # above this error rate BB84 can't make any secret key (Shor-Preskill)
FALSE_ALARM_TARGET = 0.01  # noise alone may trip the alarm on at most 1% of keys
ROUNDS_PER_CIRCUIT = 16    # qubits per batched circuit, as in Part 1

# ---------------------------------------------------------------- rounds and circuits (identical to Part 1)

def notebook_rounds(n_bits: int = 200, seed: int = 42):
    """Alice's bits and bases and Bob's bases, drawn exactly as 1_bb84_eavesdropper.ipynb draws them.
    Using the same seed means the circuits match Part 1's jobs, so those jobs can be reused by ID."""
    rng = np.random.default_rng(seed)
    alice_bits = rng.integers(0, 2, n_bits)
    alice_bases = rng.integers(0, 2, n_bits)
    bob_bases = rng.integers(0, 2, n_bits)
    return alice_bits, alice_bases, bob_bases


def batch_args(block: int):
    """Rounds for circuit number `block`: block 0 = rounds 0-15 (Part 1's hardware circuit), block 1 = 16-31, ..."""
    bits, bases, bob = notebook_rounds()
    s = slice(block * ROUNDS_PER_CIRCUIT, (block + 1) * ROUNDS_PER_CIRCUIT)
    return bits[s], bases[s], bob[s]


def bb84_batch_circuit(bits, bases, bob_bases) -> QuantumCircuit:
    """One BB84 round per qubit, no spy: Alice prepares, Bob measures in his basis."""
    k = len(bits)
    qc = QuantumCircuit(k, k)
    for q in range(k):
        if bits[q] == 1:
            qc.x(q)
        if bases[q] == 1:
            qc.h(q)
        if bob_bases[q] == 1:
            qc.h(q)
    qc.measure(range(k), range(k))
    return qc


def count_errors(counts: dict, bits, bases, bob_bases):
    """(errors, compared bits) over the sifted rounds and every shot."""
    keep = [q for q in range(len(bits)) if bases[q] == bob_bases[q]]
    errors = total = 0
    for bitstring, c in counts.items():
        bob = str(bitstring).replace(" ", "").zfill(len(bits))[::-1]   # qubit 0 is the LAST character
        for q in keep:
            errors += c * (int(bob[q]) != int(bits[q]))
            total += c
    return errors, total

# ---------------------------------------------------------------- the alarm math (same model as the notebook and demo)

def binom_tail(n: int, p: float, k: int) -> float:
    """P(X >= k) for X ~ Binomial(n, p)."""
    if k <= 0:
        return 1.0
    if k > n:
        return 0.0
    p = min(max(p, 1e-12), 1 - 1e-12)
    log_pmf, total, r = n * math.log(1 - p), 0.0, math.log(p / (1 - p))
    for i in range(n + 1):
        if i >= k:
            total += math.exp(log_pmf)
        if i == n:
            break
        log_pmf += math.log((n - i) / (i + 1)) + r
    return min(1.0, total)


def h2(p: float) -> float:
    return 0.0 if p <= 0 or p >= 1 else -p * math.log2(p) - (1 - p) * math.log2(1 - p)


def wilson(errors: int, n: int, z: float = 1.96):
    """95% confidence interval for an error rate."""
    if n == 0:
        return 0.0, 1.0
    p = errors / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


def alarm_for(e0: float, n_test: int = 1000, target: float = FALSE_ALARM_TARGET) -> dict:
    """Where to put the alarm for a link whose normal noise is e0, checking n_test bits per key."""
    base = max(e0, 1e-9)
    k = next(k for k in range(n_test + 2) if binom_tail(n_test, base, k) <= target)
    T = k / n_test
    return {
        "n_test": n_test,
        "alarm_errors": k,
        "alarm_rate": T,
        "false_alarm_rate": binom_tail(n_test, base, k),
        "spy_hidden_up_to": max(0.0, min(1.0, (T - e0) / (0.25 * (1 - 2 * e0)))),
        "key_left_after_cleanup": max(0.0, 1 - 2 * h2(e0)),
        "qkd_ok": T < BB84_LIMIT,
    }

# ---------------------------------------------------------------- running on qBraid

def device_kind(device_id: str) -> str:
    if ":qpu:" in device_id:
        return "QPU"
    if "emulator" in device_id or "1le" in device_id:
        return "emulator"
    return "simulator"


def calibrate(links: list[dict], shots: int = 200, verbose: bool = True) -> list[dict]:
    """Run (or reload) the BB84 calibration circuits for each link.

    links: [{"name": "...", "device": "<qBraid device id>", "blocks": [0, 1],
             "options": {...run kwargs...}, "job_ids": {0: "<existing job id>"}}]
      blocks   which 16-round circuits to use (0 = Part 1's hardware circuit)
      job_ids  reuse jobs you already ran (for example Part 1's IonQ Forte job, block 0): nothing is re-run or re-paid
    """
    from qbraid.runtime import QbraidProvider, load_job
    import warnings
    warnings.filterwarnings("ignore", message="Circuit contains measurement gates")
    provider = QbraidProvider()

    results = []
    for link in links:
        entry = {"name": link["name"], "device": link["device"], "kind": device_kind(link["device"]),
                 "jobs": [], "errors": 0, "compared": 0, "failed": []}
        device = None
        for block in link.get("blocks", [0]):
            args = batch_args(block)
            try:
                reuse = link.get("job_ids", {}).get(block)
                if reuse:
                    job = load_job(reuse)
                else:
                    if device is None:
                        device = provider.get_device(link["device"])
                    job = device.run(bb84_batch_circuit(*args), shots=shots, **link.get("options", {}))
                counts = job.result().data.get_counts()
                e, n = count_errors(counts, *args)
                entry["errors"] += e
                entry["compared"] += n
                entry["jobs"].append({"block": block, "job_id": str(job.id), "reused": bool(reuse), "errors": e, "compared": n})
                if verbose:
                    print(f"{link['name']:32s} rounds {16*block:>2}-{16*block+15:<2} job {job.id}  QBER {e / max(n, 1):.4f}" + ("  (reused)" if reuse else ""))
            except Exception as exc:   # keep going: a failed or queued job is recorded, not fatal
                entry["failed"].append({"block": block, "error": str(exc)[:300]})
                if verbose:
                    print(f"{link['name']:32s} rounds {16*block:>2}-{16*block+15:<2} FAILED: {exc}")
        results.append(finish(entry))
    return results


def calibrate_local(readout_error: float = 0.02, shots: int = 200) -> list[dict]:
    """Offline test of the whole pipeline on Qiskit Aer with a readout-error model. NOT a qBraid result."""
    from qiskit_aer import AerSimulator
    from qiskit_aer.noise import NoiseModel, ReadoutError
    noise = NoiseModel()
    noise.add_all_qubit_readout_error(ReadoutError([[1 - readout_error, readout_error], [readout_error, 1 - readout_error]]))
    out = []
    for name, model in (("Local test, no noise", None), (f"Local test, {readout_error:.0%} readout error", noise)):
        sim = AerSimulator(noise_model=model) if model else AerSimulator()
        entry = {"name": name, "device": "local:aer", "kind": "local test", "jobs": [], "errors": 0, "compared": 0, "failed": []}
        for block in (0, 1):
            args = batch_args(block)
            counts = sim.run(bb84_batch_circuit(*args), shots=shots).result().get_counts()
            e, n = count_errors(counts, *args)
            entry["errors"] += e; entry["compared"] += n
            entry["jobs"].append({"block": block, "job_id": "local", "reused": False, "errors": e, "compared": n})
        out.append(finish(entry))
    return out


def finish(entry: dict) -> dict:
    n, e = entry["compared"], entry["errors"]
    entry["qber"] = e / n if n else None
    entry["ci95"] = list(wilson(e, n)) if n else None
    entry["alarm"] = {str(t): alarm_for(entry["qber"], t) for t in (200, 1000)} if n else None
    return entry

# ---------------------------------------------------------------- outputs

def write_outputs(results: list[dict], out_dir: Path | str = HERE, local_test: bool = False) -> dict:
    out_dir = Path(out_dir)
    stamp = _dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    payload = {"generated": stamp, "local_test": local_test, "false_alarm_target": FALSE_ALARM_TARGET,
               "bb84_limit": BB84_LIMIT, "links": results}
    paths = {"json": out_dir / "calibration_results.json", "html": out_dir / "calibration_report.html"}
    paths["json"].write_text(json.dumps(payload, indent=2), encoding="utf-8")
    paths["html"].write_text(report_html(payload), encoding="utf-8")
    return paths


def run_record_rows(results: list[dict], shots: int = 200) -> str:
    """Markdown rows for the WRITEUP.md run record."""
    rows = []
    for r in results:
        for j in r["jobs"]:
            rows.append(f"| Link calibration, {r['name']} (rounds {16*j['block']}-{16*j['block']+15}) | `{r['device']}` | {r['kind']} | "
                        f"{j['job_id']}{' (reused)' if j['reused'] else ''} | {shots} | completed, QBER {j['errors'] / max(j['compared'], 1):.4f} |")
        for f in r["failed"]:
            rows.append(f"| Link calibration, {r['name']} (rounds {16*f['block']}-{16*f['block']+15}) | `{r['device']}` | {r['kind']} | n/a | {shots} | failed: {f['error'][:80]} |")
    return "\n".join(rows)


def _seal_data_uri() -> str:
    seal = next((p for p in (HERE / "ut_intelligence_seal.png", HERE.parent / "assets" / "ut_intelligence_seal.png") if p.exists()),
                HERE / "ut_intelligence_seal.png")
    try:
        from PIL import Image
        im = Image.open(seal); im.thumbnail((160, 160))
        buf = io.BytesIO(); im.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return ""


def report_html(payload: dict) -> str:
    """One self-contained page (no external files), dark navy and gold like the demo."""
    data = json.dumps(payload)
    seal = _seal_data_uri()
    seal_tag = f'<img src="{seal}" alt="UT Intelligence seal" width="72" height="72">' if seal else ""
    banner = "LOCAL TEST // NOT A QBRAID RESULT" if payload["local_test"] else "UNCLASSIFIED // MEASURED ON QBRAID // FOR DEMONSTRATION"
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>UT Intelligence · Link Calibration</title>
<style>
:root {{ --bg:#08131f; --panel:#0f2238; --line:#22405f; --ink:#e8eef6; --muted:#8fa5bf; --gold:#c9a44c; --gold2:#e3c578;
  --ok:#3fb97a; --trip:#ef5350; --serif:Georgia,"Times New Roman",serif; --sans:"Segoe UI",Arial,sans-serif; --mono:Consolas,"Courier New",monospace; color-scheme:dark; }}
* {{ box-sizing:border-box; }} body {{ margin:0; background:var(--bg); color:var(--ink); font-family:var(--sans); line-height:1.45; }}
.banner {{ background:{'#7a5b12' if payload['local_test'] else '#1d6b3a'}; color:#fff; text-align:center; font:600 12px var(--sans); letter-spacing:.18em; padding:6px; }}
.wrap {{ max-width:1100px; margin:0 auto; padding:18px 20px 32px; display:grid; gap:16px; }}
.mast {{ display:flex; gap:16px; align-items:center; padding:14px 18px; background:var(--panel); border:1px solid var(--line); border-top:3px solid var(--gold); flex-wrap:wrap; }}
.org {{ font:700 12px var(--sans); letter-spacing:.28em; color:var(--gold2); margin:0; }}
h1 {{ font:700 28px/1.15 var(--serif); margin:2px 0; }} p {{ margin:0; }}
.muted {{ color:var(--muted); }} .label {{ font:700 12px var(--sans); letter-spacing:.2em; color:var(--gold); text-transform:uppercase; }}
.panel {{ background:var(--panel); border:1px solid var(--line); padding:16px; display:grid; gap:12px; min-width:0; }}
.lede {{ font-size:17px; max-width:80ch; }}
table {{ width:100%; border-collapse:collapse; font-size:14px; }} th,td {{ text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); vertical-align:top; }}
th {{ color:var(--muted); font-weight:600; font-size:12px; letter-spacing:.08em; text-transform:uppercase; }}
td.num {{ font-family:var(--mono); white-space:nowrap; }} .scroll {{ overflow-x:auto; }}
.pill {{ display:inline-block; padding:2px 8px; border-radius:3px; font:700 12px var(--mono); }}
.ok {{ background:#0f2c22; color:var(--ok); border:1px solid var(--ok); }} .no {{ background:#351417; color:var(--trip); border:1px solid var(--trip); }}
.chips {{ display:flex; gap:8px; flex-wrap:wrap; align-items:center; }}
button {{ font:inherit; font-size:13px; padding:6px 12px; border:1px solid var(--line); background:#132a45; color:var(--ink); cursor:pointer; border-radius:3px; }}
button.on {{ border-color:var(--gold); background:#1a2f4b; }} button:focus-visible {{ outline:2px solid var(--gold2); outline-offset:2px; }}
svg {{ width:100%; height:auto; display:block; }} svg text {{ font-family:var(--sans); font-size:12px; fill:var(--muted); }}
.jobs {{ font:12px var(--mono); color:var(--muted); word-break:break-all; }}
</style></head><body>
<div class="banner">{banner}</div>
<div class="wrap">
  <header class="mast">{seal_tag}<div><p class="org">UT INTELLIGENCE</p><h1>Link Calibration Report</h1>
    <p class="muted">Generated {payload['generated']} · BB84 with no spy, {'run locally on Qiskit Aer (pipeline test)' if payload['local_test'] else 'run through qBraid'} · each device stands in for one fiber link</p></div></header>
  <section class="panel"><p class="lede" id="summary"></p>
    <p class="muted">How it works: Alice sends known quantum states and Bob measures them. With no spy, every error comes from the equipment, so the error rate is the link’s normal noise. We set the alarm just above it: noise alone may trip it on at most 1% of keys. Anything above that alarm means someone is reading the light. A link whose alarm would sit above 11% can’t make a secret key at all, so it runs on post-quantum encryption only.</p></section>
  <section class="panel"><div class="chips"><span class="label">Bits checked per key</span>
    <button type="button" data-n="200">200</button><button type="button" data-n="1000" class="on">1,000</button></div>
    <svg id="chart" viewBox="0 0 900 300" role="img" aria-label="Measured noise and alarm level for each device"></svg>
    <p class="muted">Bars: measured noise with its 95% range. Gold tick: the alarm level we’d set. Red dashed line: 11%, where BB84 can’t make a key.</p></section>
  <section class="panel scroll"><table><thead><tr><th>Link (device)</th><th>Type</th><th>Measured noise</th><th>Alarm at</th><th>False alarms</th><th>Spy hides up to</th><th>Verdict</th></tr></thead><tbody id="rows"></tbody></table></section>
  <section class="panel"><p class="label">Run record</p><div id="jobs" class="jobs"></div></section>
  <p class="muted" style="font-size:12.5px">UT Intelligence · Tennessee Quantum Hackathon 2026, Secure the Grid. Model: the alarm is the smallest error count noise alone reaches at most 1% of the time (binomial); a spy reading a share q of the light adds 0.25·q errors (intercept-resend). The same 16-round circuit is repeated for every shot, so this measures device noise (state preparation and readout), not channel loss. UT Intelligence is a student team, not a government agency.</p>
</div>
<script>
const DATA = {data};
const $ = (id) => document.getElementById(id);
const pct = (x, d=1) => x == null ? "n/a" : (100*x).toFixed(d) + "%";
let N = "1000";
function render() {{
  const links = DATA.links.filter(l => l.qber != null);
  const okCount = links.filter(l => l.alarm[N].qkd_ok).length;
  $("summary").textContent = links.length
    ? `Calibrated ${{links.length}} link${{links.length>1?"s":""}}. ` + (okCount === links.length
        ? `All of them can run quantum keys with an alarm under 11%.`
        : `${{okCount}} can run quantum keys with an alarm under 11%; the other ${{links.length-okCount}} should stay on post-quantum encryption.`) + ` Checking ${{Number(N).toLocaleString()}} bits per key.`
    : "No completed runs yet.";
  $("rows").innerHTML = "";
  for (const l of DATA.links) {{
    const tr = document.createElement("tr");
    if (l.qber == null) {{ tr.innerHTML = `<td>${{l.name}}<br><span class="jobs">${{l.device}}</span></td><td>${{l.kind}}</td><td colspan="5">No result: ${{(l.failed[0]||{{}}).error||"not run"}}</td>`; $("rows").appendChild(tr); continue; }}
    const a = l.alarm[N];
    tr.innerHTML = `<td>${{l.name}}<br><span class="jobs">${{l.device}}</span></td><td>${{l.kind}}</td>
      <td class="num">${{pct(l.qber,2)}}<br><span class="muted">${{pct(l.ci95[0],2)}}–${{pct(l.ci95[1],2)}} · ${{l.compared.toLocaleString()}} bits</span></td>
      <td class="num">${{pct(a.alarm_rate,1)}}</td><td class="num">${{pct(a.false_alarm_rate,2)}}</td><td class="num">${{pct(a.spy_hidden_up_to,0)}}</td>
      <td><span class="pill ${{a.qkd_ok?"ok":"no"}}">${{a.qkd_ok?"QKD OK":"PQC ONLY"}}</span></td>`;
    $("rows").appendChild(tr);
  }}
  const svg = $("chart"), ns = "http://www.w3.org/2000/svg"; svg.innerHTML = "";
  const el = (t, a, txt) => {{ const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }};
  const L=60, R=20, T=16, B=60, W=900, H=300;
  const maxY = Math.max(0.13, ...links.map(l => Math.max(l.ci95[1], l.alarm[N].alarm_rate))) * 1.1;
  const Y = v => H - B - v / maxY * (H - T - B);
  for (let t = 0; t <= maxY; t += maxY > 0.3 ? 0.1 : 0.02) {{ el("line", {{x1:L, x2:W-R, y1:Y(t), y2:Y(t), stroke:"#22405f"}}); el("text", {{x:L-8, y:Y(t)+4, "text-anchor":"end"}}, Math.round(t*100)+"%"); }}
  el("line", {{x1:L, x2:W-R, y1:Y(0.11), y2:Y(0.11), stroke:"#ef5350", "stroke-dasharray":"5 5", "stroke-width":1.5}});
  el("text", {{x:W-R, y:Y(0.11)-6, "text-anchor":"end", style:"fill:#ef5350"}}, "11%: no key possible");
  const bw = (W - L - R) / Math.max(links.length, 1);
  links.forEach((l, i) => {{
    const cx = L + bw * (i + 0.5), w = Math.min(70, bw * 0.45), a = l.alarm[N];
    el("rect", {{x:cx-w/2, y:Y(l.qber), width:w, height:Math.max(1, Y(0)-Y(l.qber)), fill: a.qkd_ok ? "#3fb97a" : "#ef5350", opacity:0.85}});
    el("line", {{x1:cx, x2:cx, y1:Y(l.ci95[0]), y2:Y(l.ci95[1]), stroke:"#e8eef6", "stroke-width":1.5}});
    el("line", {{x1:cx-w/2-8, x2:cx+w/2+8, y1:Y(a.alarm_rate), y2:Y(a.alarm_rate), stroke:"#e3c578", "stroke-width":3}});
    el("text", {{x:cx, y:H-B+18, "text-anchor":"middle", style:"fill:#e8eef6"}}, l.name.length > 26 ? l.name.slice(0, 25) + "…" : l.name);
    el("text", {{x:cx, y:H-B+34, "text-anchor":"middle"}}, pct(l.qber, 2) + " noise · alarm " + pct(a.alarm_rate, 1));
  }});
  document.querySelectorAll("[data-n]").forEach(b => b.classList.toggle("on", b.dataset.n === N));
}}
document.querySelectorAll("[data-n]").forEach(b => b.addEventListener("click", () => {{ N = b.dataset.n; render(); }}));
$("jobs").innerHTML = DATA.links.map(l => `<div><b style="color:#e8eef6">${{l.name}}</b> · ${{l.device}} · ` +
  (l.jobs.map(j => `rounds ${{16*j.block}}-${{16*j.block+15}}: ${{j.job_id}}${{j.reused?" (reused from Part 1)":""}}`).join(" · ") || "no jobs") +
  (l.failed.length ? ` · <span style="color:#ef5350">failed: ${{l.failed.map(f=>f.error).join("; ").slice(0,160)}}</span>` : "") + `</div>`).join("");
render();
</script></body></html>
"""
