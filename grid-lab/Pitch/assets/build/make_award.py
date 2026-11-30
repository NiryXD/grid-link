"""Fill the repo's qBraid Award template for UT Intelligence, and draw the two figures it and the writeup use."""
import copy
from math import comb
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from pptx import Presentation
from pptx.util import Inches

ROOT = Path(__file__).resolve().parents[3]   # Comp/ (this file is Comp/Pitch/assets/build/)
TRACK = ROOT / "Labs"
AWARD = ROOT / "Pitch" / "qbraid-award"

# ---------- figure 1: the alarm chart (same model as the notebook and the demo) ----------
def tail(n, p, k):
    return sum(comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))

def alarm_count(n, e0):
    return next(k for k in range(n + 2) if tail(n, max(e0, 1e-9), k) <= 0.01)

e0, n = 0.014, 1000
k = alarm_count(n, e0)
T = k / n
fr = [i / 100 for i in range(101)]
q = [e0 * (1 - 0.25 * f) + 0.25 * f * (1 - e0) for f in fr]
fig, ax = plt.subplots(figsize=(7, 4.35), dpi=200)
ax.plot([f * 100 for f in fr], [x * 100 for x in q], color="#0F6B62", lw=2.5, label="Error rate on the line")
ax.axhline(T * 100, color="#B46A00", lw=2, ls="--", label=f"Our alarm ({T:.1%})")
ax.axhline(11, color="#B3261E", lw=1.5, ls=":", label="11%: BB84 can't make a key")
hide = (T - e0) / (0.25 * (1 - 2 * e0))
ax.axvspan(0, hide * 100, color="#B46A00", alpha=0.12)
ax.annotate(f"spy hidden below {hide:.0%} of the light", xy=(hide * 100, 3.2), xytext=(hide * 100 + 6, 6.5),
            color="#8a5300", fontsize=9, arrowprops=dict(arrowstyle="->", color="#8a5300"))
ax.set_xlabel("Share of the light the spy reads (%)")
ax.set_ylabel("Error rate (%)")
ax.set_title("A spy shows up as errors (quiet fiber, 1.4% noise, 1,000 bits checked)", fontsize=10)
ax.set_xlim(0, 100); ax.set_ylim(0, 30)
ax.grid(alpha=0.25); ax.legend(loc="upper left", fontsize=8, frameon=False)
for s in ("top", "right"): ax.spines[s].set_visible(False)
fig.tight_layout()
chart = ROOT / "Pitch" / "demo" / "alarm_chart.png"
fig.savefig(chart); plt.close(fig)

# ---------- figure 2: the network diagram (SVG, for the writeup) ----------
nodes = {"CC1": (470, 195, "control center"), "CC2": (470, 425, "backup center"),
         "S1": (100, 128, "3.4 km"), "S2": (100, 338, "10.2 km"), "S3": (470, 38, "8 km"), "S8": (470, 582, "90 km"),
         "S5": (840, 58, "30 km"), "S7": (840, 208, "60 km"), "S4": (840, 368, "12 km"), "S6": (840, 528, "35 km")}
links = [("CC1", "S1", 1), ("CC1", "S2", 1), ("CC1", "CC2", 1), ("CC1", "S3", 0), ("CC1", "S5", 0),
         ("CC1", "S7", 0), ("CC2", "S4", 0), ("CC2", "S6", 0), ("CC2", "S8", 0)]
out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 980 720" font-family="Arial, sans-serif">',
       '<rect x="-20" y="-20" width="980" height="720" fill="#F3F5F2"/>']
for a, b, qk in links:
    (x1, y1, _), (x2, y2, _) = nodes[a], nodes[b]
    style = 'stroke="#0F6B62" stroke-width="8"' if qk else 'stroke="#8A9A97" stroke-width="3" stroke-dasharray="10 8"'
    out.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" {style} stroke-linecap="round"/>')
out.append('<text x="486" y="318" font-size="20" font-weight="bold" fill="#0F6B62">15 km</text>')
for name, (x, y, sub) in nodes.items():
    cc = name.startswith("CC")
    w, h = (220, 90) if cc else (200, 76)
    out.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="8" fill="#FBFCFA" stroke="{"#10201F" if cc else "#C3D0CC"}" stroke-width="{3 if cc else 2}"/>')
    out.append(f'<text x="{x}" y="{y - 4}" text-anchor="middle" font-size="22" font-weight="bold" fill="#10201F">{name}</text>')
    out.append(f'<text x="{x}" y="{y + 22}" text-anchor="middle" font-size="18" fill="#3B4F4C">{sub}</text>')
out.append('<line x1="0" y1="660" x2="40" y2="660" stroke="#0F6B62" stroke-width="8"/><text x="50" y="667" font-size="18" fill="#10201F">Quantum keys (QKD) + post-quantum crypto</text>')
out.append('<line x1="480" y1="660" x2="520" y2="660" stroke="#8A9A97" stroke-width="3" stroke-dasharray="10 8"/><text x="530" y="667" font-size="18" fill="#10201F">Post-quantum crypto only</text>')
out.append("</svg>")
(TRACK / "network_diagram.svg").write_text("\n".join(out), encoding="utf-8")

# ---------- the award slides ----------
import os
# Artifact links: publish first (qbraid artifacts publish ... --visibility public), then rerun with
#   REPORT_URL=<link> GAME_URL=<link> python make_award.py
REPORT_URL = os.environ.get("REPORT_URL", "https://account.qbraid.com/user-artifacts/15c8268ed4e943759289fc1246320f1e")
GAME_URL = os.environ.get("GAME_URL", "https://account.qbraid.com/user-artifacts/28ce3aeaa232477e8ddaf89172389753")
prs = Presentation(AWARD / "qbraid-award-template.pptx")

def set_text(shape, text):
    tf = shape.text_frame
    first = tf.paragraphs[0]
    runs = first.runs
    if runs:
        runs[0].text = text
        for r in runs[1:]:
            r._r.getparent().remove(r._r)
    else:
        first.text = text
    for p in tf.paragraphs[1:]:
        p._p.getparent().remove(p._p)

def by_name(slide, name):
    return next(s for s in slide.shapes if s.name == name)

s1, s2, s3 = prs.slides
set_text(by_name(s1, "Team name"), "UT Intelligence")
set_text(by_name(s1, "Track"), "Secure the Grid")
set_text(by_name(s1, "Team members"), "Niry, Ahmed Ofoli, Tristan Lopez, Matthew, Preston Allen")
set_text(by_name(s1, "The challenge"), "A power utility’s control network has to stay secret today and after large quantum computers can break today’s encryption. We showed how quantum physics catches an eavesdropper, and designed the network that handles both threats.")
set_text(by_name(s1, "Why it matters"), "City utilities like EPB control the grid over fiber, and their equipment stays installed 20+ years. Traffic recorded now, or a forged firmware update later, could put the grid at risk.")
set_text(by_name(s1, "What we built"), "A Link Calibrator that sets each quantum-key link’s alarm from noise measured on qBraid devices, and Photon Patrol, a game where you catch a spy you can’t see, played on quantum random bits from qBraid.")

table = by_name(s2, "Feature table").table
rows = {
    1: ("Quantum hardware", "We sent our BB84 circuit to IonQ Forte (200 shots), and ran it free on IonQ’s simulator with the Forte-1 noise model: 0 errors in 3,000 bits.", "aws:ionq:qpu:forte-1-8e61-qjob-6af882f6c8f5265fb3f1b9d5"),
    2: ("Simulators and emulator", "The Calibrator ran the same BB84 circuit on 4 qBraid backends: noise 0.00% (QIR simulator), 0.03% (IonQ, Aria noise), 0.00% (IonQ, Forte-1 noise), 0.20% (H2 emulator). Each gets its own alarm, so a utility must measure its own link.", "8 jobs, e.g. quantinuum:…h2-emulator-ae95-qjob-6af87c8bc8f5265fb3f1b510, ionq:…simulator-ae95-qjob-6af8c746c8f5265fb3f206e2 (Forte-1 noise); QRNG: qir-sv-ae95-qjob-6af87d02c8f5265fb3f1b541"),
    4: ("Claude Code agent", "Helped build and test the Calibrator, the game and the notebooks; we checked every result against theory and reran it in qBraid Lab.", "Pitch/qbraid-award/qbraid_award_tools.ipynb, game/"),
    5: ("qBraid artifacts", "Two published pages: the Link Calibration Report (interactive alarm per device), and Photon Patrol, our game.", "Both published as public qBraid artifacts; links on slide 3"),
    6: ("Agent Canvas", "Opened the calibration report next to the notebook while it ran, to check each device’s alarm live.", "qbraid-canvas calibration_report.html"),
}
for i, (a, b, c) in rows.items():
    for cell, text in zip(table.rows[i].cells, (a, b, c)):
        set_text(cell, text)
tbl = table._tbl
for i in (3,):  # unused row: "qBraid AI Chat" (fill it in instead if you ask AI Chat something useful)
    tbl.remove(table.rows[i]._tr)

ph = by_name(s3, "Visual placeholder: paste your visual, then delete this")
left, top, width, height = ph.left, ph.top, ph.width, ph.height
ph._element.getparent().remove(ph._element)
shot = AWARD / "game" / "photon_patrol_title.png"
from PIL import Image as _Im
_w, _h = _Im.open(shot).size
_scale = min(width / _w, height / _h)
s3.shapes.add_picture(str(shot), left + int((width - _w * _scale) / 2), top + int((height - _h * _scale) / 2), width=int(_w * _scale), height=int(_h * _scale))
_al = by_name(s3, "Artifact link")
set_text(_al, f"Game: {GAME_URL}")
_al.text_frame._txBody.append(copy.deepcopy(_al.text_frame.paragraphs[0]._p))
_al.text_frame.paragraphs[1].runs[0].text = f"Report: {REPORT_URL}"
from pptx.util import Pt
for _p in _al.text_frame.paragraphs:
    for _r in _p.runs:
        _r.font.size = Pt(10)
_al.height = Inches(0.5)
set_text(by_name(s3, "The result"), "H2 emulator noise 0.20%, so its alarm goes at 0.7%; IonQ’s simulator 0.03%, the perfect simulator 0%. A spy reading every pulse adds about 25% errors, far over every line. IonQ’s Forte noise model: 0%.")
set_text(by_name(s3, "What surprised us"), "IonQ’s simulator showed almost no noise: its noise model sits on two-qubit gates, and BB84 has none. Every device needs its own alarm.")
set_text(by_name(s3, "What's next"), "Calibrate one real utility fiber link over weeks, and run the game’s random bits on a real QPU.")

NOTES = {
    0: "VIDEO 0:00–0:45. “We’re UT Intelligence, Track 1, Secure the Grid. A city utility like EPB runs its grid over fiber, and quantum keys (BB84) catch anyone tapping it by the errors they leave. But every link has its own normal noise, so the alarm has to be set from measured noise, not a textbook number. So we built a Link Calibrator that runs BB84 on qBraid devices and turns each device’s noise into an alarm level, and Photon Patrol, a game where you catch a spy you can’t see.”",
    1: "VIDEO 0:45–3:15. Go row by row, then SHOW it live in qBraid: (1) our BB84 notebook in qBraid Lab with outputs; (2) the Jobs page: the H2 emulator, IonQ simulator and QIR jobs, and the IonQ Forte QPU job we sent; (3) the free Forte-1 noise-model run: 0 errors in 3,000 bits, because that model puts its noise on two-qubit gates and BB84 has none; (4) Claude Code running inside qBraid Lab: it built the calibrator, reran every notebook and built our deck; (5) the published Link Calibration Report. Say what each did for the challenge, not just that it ran.",
    2: "VIDEO 3:15–4:30. Open the Link Calibration Report: the H2 emulator’s 0.20% noise puts the alarm at 1.5% (200 test bits); a spy reading every qubit causes about 25–33% errors, far past every line. Surprise: the IonQ simulators show almost no noise for BB84, so a utility can’t set its alarm from a simulator; it has to measure its own link. Then play Photon Patrol for 20 seconds: its random bits came from qBraid job qir-sv-ae95-qjob-6af87d02c8f5265fb3f1b541. LAST 30 s: “Next we’d calibrate a real utility fiber link over weeks, read our Forte run, and draw the game’s bits from a real QPU. Thanks for watching.”",
}
for i, sl in enumerate((s1, s2, s3)):
    sl.notes_slide.notes_text_frame.text = NOTES[i]

out_path = AWARD / "UT_Intelligence_qbraid_award.pptx"
prs.save(out_path)
print("saved", out_path, "chart", chart, "alarm", T, "hide", round(hide, 3))
