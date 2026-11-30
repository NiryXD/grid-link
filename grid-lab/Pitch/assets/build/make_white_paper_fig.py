"""Figure 1 of the white paper: probability that the BB84 alarm fires vs. eavesdropped fraction."""
from math import comb
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams.update({"font.family": "serif", "font.serif": ["Times New Roman", "Liberation Serif"],
                     "mathtext.fontset": "stix", "font.size": 8, "axes.linewidth": 0.6,
                     "xtick.major.width": 0.6, "ytick.major.width": 0.6, "pdf.fonttype": 42})

def tail(n, p, k):
    return sum(comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))

e0 = 0.002
fig, ax = plt.subplots(figsize=(3.3, 1.3))
for n, ls in ((200, "-"), (1000, "--")):
    k = next(k for k in range(n) if tail(n, e0, k) <= 0.01)
    fs = [i / 1000 for i in range(0, 201)]
    ax.plot([100 * f for f in fs], [tail(n, e0 + f * (0.25 - e0), k) for f in fs], ls, color="k", lw=0.9,
            label=rf"$n={n}$, $\tau={100*k/n:.1f}\%$")
    fstar = (k / n - e0) / (0.25 - e0)
    ax.axvline(100 * fstar, color="0.55", lw=0.5, ls=ls)
ax.set_xlim(0, 20); ax.set_ylim(0, 1.02); ax.set_xticks(range(0, 21, 5))
ax.set_xlabel(r"Intercepted fraction $f$ (%)"); ax.set_ylabel(r"$\Pr[\mathrm{alarm}]$")
ax.legend(frameon=False, loc="lower right")
fig.tight_layout(pad=0.2)
out = Path(__file__).resolve().parent.parent
fig.savefig(out / "wp_fig_alarm.pdf")
fig.savefig(out / "wp_fig_alarm.svg")  # used by WHITE_PAPER.md
