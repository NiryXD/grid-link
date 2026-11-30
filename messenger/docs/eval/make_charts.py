"""Charts for the report from docs/eval/results.json.  Run: python docs/eval/make_charts.py"""
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

here = Path(__file__).parent
d = json.loads((here / "results.json").read_text())
BLUE, ORANGE, INK, MUTED, GRID = "#2a78d6", "#eb6834", "#1f1f1e", "#6b6a63", "#e4e3dc"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": MUTED, "axes.labelcolor": INK,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False, "axes.spines.right": False,
})

# 1. Latency per step, log scale (one series; text in ink, not series colour).
rows = [r for r in d["speed"] if "key generation" not in r["label"]]
rows.sort(key=lambda r: r["median"])
fig, ax = plt.subplots(figsize=(6.4, 3.6))
y = range(len(rows))
colors = [ORANGE if "OpenPGP" in r["label"] else BLUE for r in rows]
ax.barh(y, [r["median"] for r in rows], color=colors, height=0.6)
ax.set_yticks(list(y), [r["label"] for r in rows])
ax.set_xscale("log")
ax.set_xlabel("median time (ms, log scale)")
ax.grid(axis="x", color=GRID, linewidth=0.8)
ax.set_axisbelow(True)
for i, r in enumerate(rows):
    ax.text(r["median"] * 1.08, i, f"{r['median']:.2f}", va="center", color=INK, fontsize=8)
ax.legend(handles=[plt.Rectangle((0, 0), 1, 1, color=BLUE), plt.Rectangle((0, 0), 1, 1, color=ORANGE)],
          labels=["Grid Link (new)", "messenger's OpenPGP layer"], frameon=False, loc="lower right")
fig.tight_layout()
fig.savefig(here / "latency.png", dpi=220)
fig.savefig(here / "latency.pdf")

# 2. BB84 alarm: two small multiples instead of a dual axis.
spy = d["spySweep"]
noise = d["noiseSweep"]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(6.6, 2.7))
a1.plot([s["spy"] * 100 for s in spy], [s["alarmRate"] * 100 for s in spy], color=BLUE, lw=2, marker="o", ms=4)
a1.set_xlabel("photons intercepted by eavesdropper (%)")
a1.set_ylabel("sessions where alarm trips (%)")
a1.set_title("Detection", color=INK, fontsize=9, loc="left")
a2.plot([n["noise"] * 100 for n in noise], [n["falseAlarmRate"] * 100 for n in noise], color=BLUE, lw=2, marker="o", ms=4)
a2.axvline(2.2, color=MUTED, lw=0.8, ls="--")
a2.text(2.35, 50, "lab noise floor 2.2%", color=MUTED, fontsize=7)
a2.set_xlabel("line noise, no eavesdropper (%)")
a2.set_ylabel("false alarms (%)")
a2.set_title("False alarms", color=INK, fontsize=9, loc="left")
for ax in (a1, a2):
    ax.grid(color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    ax.set_ylim(-3, 103)
fig.tight_layout()
fig.savefig(here / "bb84_alarm.png", dpi=220)
fig.savefig(here / "bb84_alarm.pdf")
print("charts written")
