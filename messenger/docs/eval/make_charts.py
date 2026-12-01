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

print("charts written")
