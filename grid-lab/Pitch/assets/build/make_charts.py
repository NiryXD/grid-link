"""Slide charts for the UT Intelligence deck: slide 1 (qubits needed), slide 2 (Mosca), slide 5 (BB84 evidence).

Federal style: white surface, Arial-metric type (Liberation Sans renders with Arial's widths), recessive gray grid.
Two data colors, checked with the dataviz validator on white (lightness band, chroma, CVD and contrast all pass):
BLUE #005EA2 = context, ORANGE #C05600 = the one thing to look at.
Every number here is from Labs/WRITEUP.md and its sources.
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FixedLocator, NullLocator

WHITE, INK, MUTED, GRID = "#FFFFFF", "#1B1B1B", "#565C65", "#DFE1E2"
BLUE, ORANGE = "#005EA2", "#C05600"
SIZE, DPI = (6.0, 4.1), 220
plt.rcParams.update({"font.family": ["Arial", "Liberation Sans", "DejaVu Sans"], "font.size": 10,
                     "text.color": INK, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": INK})


def _frame(ax):
    ax.set_facecolor(WHITE)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color("#A9AEB1")
    ax.tick_params(length=0)


def _title(ax, text, sub):
    ax.set_title(text, loc="left", fontsize=11.5, color=INK, fontweight="bold", pad=24)
    ax.text(0, 1.035, sub, transform=ax.transAxes, fontsize=9, color=MUTED, va="bottom")


def _save(fig, out):
    fig.patch.set_facecolor(WHITE)
    fig.tight_layout(pad=0.5)
    fig.savefig(out, facecolor=WHITE, dpi=DPI)
    plt.close(fig)


def qubits_needed(out):
    """Slide 1: the bar keeps falling. Log-scale horizontal bars."""
    rows = [("2019 estimate", "Gidney & Ekerå", 20_000_000, "20 million", BLUE),
            ("2025 estimate", "Gidney", 1_000_000, "under 1 million", BLUE),
            ("2026 estimate", "Alice & Bob, cat qubits", 22_593, "22,593", BLUE),
            ("Largest machine on qBraid today", "Rigetti Cepheus", 107, "107", ORANGE)]
    fig, ax = plt.subplots(figsize=SIZE)
    _frame(ax)
    ys = list(range(len(rows)))[::-1]
    for y, (name, sub, v, lab, c) in zip(ys, rows):
        ax.barh(y, v, height=0.52, color=c, left=1)
        ax.text(v * 1.5, y, lab, va="center", ha="left", fontsize=10.5, fontweight="bold", color=INK)
    ax.set_yticks(ys)
    ax.set_yticklabels([f"{n}\n{s}" for n, s, *_ in rows], fontsize=9.5)
    ax.set_xscale("log")
    ax.set_xlim(1, 5e9)
    ax.xaxis.set_major_locator(FixedLocator([1e2, 1e4, 1e6, 1e8]))
    ax.xaxis.set_minor_locator(NullLocator())
    ax.set_xticklabels(["100", "10,000", "1 million", "100 million"], fontsize=9)
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    _title(ax, "Qubits needed to break RSA-2048 encryption", "Each estimate is lower than the last. Log scale.")
    _save(fig, out)


def mosca(out, z=15):
    """Slide 2: x (years it must stay secret) + y (years to migrate) vs z (years to a quantum computer)."""
    rows = [("Firmware updates", 20, 7), ("Long-term planning data", 15, 3), ("Critical-load control", 12, 5),
            ("Routine control", 5, 5), ("Remote access (VPN)", 5, 2)]
    fig, ax = plt.subplots(figsize=SIZE)
    _frame(ax)
    ys = list(range(len(rows)))[::-1]
    for y, (name, x, m) in zip(ys, rows):
        late = x + m > z
        ax.barh(y, x, height=0.52, color=BLUE)
        ax.barh(y, m, left=x + 0.25, height=0.52, color=ORANGE)
        ax.text(x + m + 0.8, y, f"{x + m} yrs" + ("  late" if late else ""), va="center", fontsize=9.5,
                fontweight="bold" if late else "normal", color=INK if late else MUTED)
    ax.axvline(z, color=INK, lw=1.2, ls=(0, (4, 3)))
    ax.text(z + 0.4, len(rows) - 0.5, f"Quantum computer arrives (our estimate: {z} yrs)", fontsize=8.5,
            color=INK, va="bottom")
    ax.set_yticks(ys)
    ax.set_yticklabels([r[0] for r in rows], fontsize=9.5)
    ax.set_xlim(0, 34)
    ax.set_ylim(-1.45, len(rows) - 0.05)
    ax.set_xlabel("years from today", fontsize=9)
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    h = [plt.Rectangle((0, 0), 1, 1, color=BLUE), plt.Rectangle((0, 0), 1, 1, color=ORANGE)]
    ax.legend(h, ["Years the data must stay secret", "Years to switch to new encryption"], loc="lower right",
              fontsize=8.5, frameon=False, labelcolor=INK)
    _title(ax, "Which grid systems are already late?", "Past the dashed line, data recorded today can be read later.")
    _save(fig, out)


def bb84_evidence(out):
    """Slide 5: noise vs alarm vs spy, one linear scale (error rate, %)."""
    bars = [("Normal noise\nQuantinuum H2 emulator", 0.20, "0.2%", BLUE),
            ("Normal noise\nIonQ Forte noise model", 0.0, "0%", BLUE),
            ("Spy listening\nsimulator", 33.3, "33%", ORANGE)]
    fig, ax = plt.subplots(figsize=SIZE)
    _frame(ax)
    xs = range(len(bars))
    for x, (name, v, lab, c) in zip(xs, bars):
        ax.bar(x, v, width=0.55, color=c)
        ax.text(x, max(v + 1.0, 2.6), lab, ha="center", va="bottom", fontsize=12, fontweight="bold", color=INK)
    for yv, lab in ((1.5, "Our alarm: 1.5%"), (11, "Security limit: 11%")):
        ax.axhline(yv, color=MUTED, lw=1.0, ls=(0, (4, 3)))
        ax.text(3.15, yv + 0.5, lab, ha="right", va="bottom", fontsize=8.5, color=MUTED)
    ax.set_xticks(list(xs))
    ax.set_xticklabels([b[0] for b in bars], fontsize=9.5)
    for t in ax.get_xticklabels():
        t.set_color(INK)
    ax.set_ylim(0, 40)
    ax.set_xlim(-0.5, 3.2)
    ax.set_yticks([0, 10, 20, 30, 40])
    ax.set_yticklabels(["0%", "10%", "20%", "30%", "40%"], fontsize=9, color=MUTED)
    ax.grid(axis="y", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    _title(ax, "Errors in the quantum key: normal noise vs. a spy", "A listener disturbs the light, so errors jump.")
    _save(fig, out)


def build(assets: Path):
    paths = {"qubits": assets / "chart_qubits_needed.png", "mosca": assets / "chart_mosca.png",
             "bb84": assets / "chart_bb84_evidence.png"}
    qubits_needed(paths["qubits"]); mosca(paths["mosca"]); bb84_evidence(paths["bb84"])
    return paths


if __name__ == "__main__":
    print(build(Path(__file__).resolve().parents[1]))
