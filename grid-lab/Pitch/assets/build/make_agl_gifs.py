"""Run: python make_agl_gifs.py ../gifs

Animated GIFs of the UT Intelligence Agile Grid Link (AGL) scenarios, matching Comp/Pitch/demo/agile_link.py.

Scenarios:  1 normal day · 2 fiber tapped (QKD alarm) · 3 lattice math broken (policy revoke) · 4 both at once
Output: agl_1_normal.gif … agl_4_both.gif and agl_story.gif (all four with title cards).
"""
import io
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Circle
from PIL import Image

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
OUT.mkdir(parents=True, exist_ok=True)

W, H, DPI = 9.6, 5.4, 100          # 960 x 540 px
FPS = 12
BG, PANEL, INK, MUTED = "#0b1626", "#13233a", "#e8eef7", "#8a9bb3"
GOLD, GREEN, RED, AMBER, GREY = "#f2b632", "#3ccf8e", "#ff5c5c", "#ffb347", "#4a5568"
ALARM = 1.5                         # % : the alarm level from WRITEUP Step 1 Part 3 (H2 emulator noise)

LANES = [  # (key, label, family, y)
    ("pqc", "ML-KEM-768", "lattice math", 3.55),
    ("qkd", "BB84 quantum key", "physics", 2.55),
    ("psk", "Pre-shared AES-256 key", "symmetric", 1.55),
]
X0, X1 = 1.75, 6.65                 # lane start / end (data units, axes 0..10 x 0..5.625)


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def draw(state, title, subtitle):
    """state: dict with lane states, qber, spy, policy text, banner, status, frame counter."""
    fig = plt.figure(figsize=(W, H), dpi=DPI, facecolor=BG)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 10); ax.set_ylim(0, 5.625); ax.axis("off")

    ax.text(0.3, 5.25, title, color=GOLD, fontsize=17, fontweight="bold", va="center")
    ax.text(0.3, 4.9, subtitle, color=MUTED, fontsize=10.5, va="center")

    # end points
    for x, name, sub in [(0.95, "Control\ncenter", "CC1"), (7.45, "Substation", "S1")]:
        ax.add_patch(FancyBboxPatch((x - 0.62, 1.15), 1.24, 2.85, boxstyle="round,pad=0.02,rounding_size=0.12",
                                    fc=PANEL, ec="#2c4366", lw=1.5))
        ax.text(x, 3.35, name, color=INK, fontsize=10.5, ha="center", va="center", fontweight="bold")
        ax.text(x, 2.85, sub, color=GOLD, fontsize=11, ha="center", va="center")

    # breaker / power at substation
    on = state["power"]
    ax.add_patch(Circle((7.45, 1.95), 0.22, fc=GREEN if on else RED, ec="none", alpha=0.95))
    ax.text(7.45, 1.95, "ON" if on else "OFF", color=BG, fontsize=8, ha="center", va="center", fontweight="bold")
    ax.text(7.45, 1.5, "Breaker 12\npower on", color=MUTED, fontsize=7.5, ha="center", va="center")

    # lanes
    f = state["f"]
    for key, label, fam, y in LANES:
        st = state["lanes"][key]                      # "ok" | "alarm" | "down" | "revoked"
        col = {"ok": GOLD, "alarm": RED, "down": GREY, "revoked": GREY}[st]
        ls = "-" if st in ("ok", "alarm") else (0, (4, 4))
        ax.plot([X0, X1], [y, y], color=col, lw=3 if st == "ok" else 2, ls=ls, solid_capstyle="round",
                alpha=1 if st != "revoked" else 0.6)
        ax.text(X0 + 0.05, y + 0.25, label, color=INK if st == "ok" else MUTED, fontsize=9.5, va="center")
        ax.text(X0 + 0.05, y - 0.24, fam, color=MUTED, fontsize=8, va="center", style="italic")
        if st == "ok":                                # moving key packets
            for k in range(3):
                p = ((f / 22.0) + k / 3.0 + (0.13 if key == "qkd" else 0.27 if key == "psk" else 0)) % 1.0
                x = X0 + 0.15 + p * (X1 - X0 - 0.3)
                ax.add_patch(Circle((x, y), 0.07, fc=col, ec="none"))
        tag = {"alarm": ("ALARM: key discarded", RED), "down": ("off: alarm tripped", MUTED),
               "revoked": ("revoked by policy", MUTED)}.get(st)
        if tag:
            ax.text((X0 + X1) / 2 + 0.9, y - 0.24, tag[0], color=tag[1], fontsize=8.5, va="center",
                    fontweight="bold")

    # spy on the QKD fiber
    if state["spy"] > 0:
        a = state["spy"]
        sx, sy = 4.0, 2.55
        ax.add_patch(Circle((sx, sy + 0.42), 0.17, fc=RED, ec="none", alpha=a))
        ax.plot([sx, sx], [sy + 0.25, sy + 0.05], color=RED, lw=2, alpha=a)
        ax.text(sx + 0.25, sy + 0.45, "tap", color=RED, fontsize=9, va="center", alpha=a, fontweight="bold")

    # QBER meter (right panel)
    mx, my, mw, mh = 8.55, 1.5, 0.38, 2.5
    ax.text(mx + mw / 2, 4.2, "QKD errors", color=INK, fontsize=9, ha="center")
    ax.add_patch(FancyBboxPatch((mx, my), mw, mh, boxstyle="round,pad=0.01,rounding_size=0.05",
                                fc=PANEL, ec="#2c4366", lw=1.2))
    scale = 30.0
    q = state["qber"]
    hq = mh * min(q, scale) / scale
    ax.add_patch(FancyBboxPatch((mx + 0.04, my + 0.03), mw - 0.08, max(hq - 0.06, 0.02),
                                boxstyle="square,pad=0", fc=RED if q > ALARM else GREEN, ec="none"))
    ya = my + mh * ALARM / scale
    ax.plot([mx - 0.08, mx + mw + 0.08], [ya, ya], color=AMBER, lw=1.5)
    ax.text(mx + mw + 0.12, ya, f"alarm\n{ALARM:g}%", color=AMBER, fontsize=7, va="center")
    ax.text(mx + mw / 2, my - 0.22, f"{q:.1f}%", color=RED if q > ALARM else GREEN, fontsize=11,
            ha="center", va="center", fontweight="bold")

    # combiner -> key
    alive = [k for k, *_ in LANES if state["lanes"][k] == "ok"]
    n = len(alive)
    ax.add_patch(FancyBboxPatch((1.75, 0.38), 4.9, 0.5, boxstyle="round,pad=0.02,rounding_size=0.1",
                                fc=PANEL, ec=GOLD if n >= 2 else (AMBER if n == 1 else RED), lw=1.5))
    names = {"pqc": "ML-KEM", "qkd": "BB84", "psk": "PSK"}
    mix = " + ".join(names[k] for k in alive) if alive else "nothing"
    ax.text(4.2, 0.63, f"One AES-256 key = HKDF( {mix} )", color=INK, fontsize=10, ha="center", va="center",
            family="DejaVu Sans Mono")

    # policy line
    ax.text(0.3, 0.12, "policy:", color=MUTED, fontsize=9, va="center", family="DejaVu Sans Mono")
    ax.text(1.05, 0.12, state["policy"], color=GOLD if state["policy_hot"] else INK, fontsize=9, va="center",
            family="DejaVu Sans Mono")

    # status
    st_text, st_col = state["status"]
    ax.add_patch(FancyBboxPatch((6.95, 0.38), 2.75, 0.5, boxstyle="round,pad=0.02,rounding_size=0.1",
                                fc=st_col, ec="none"))
    ax.text(8.32, 0.63, st_text, color=BG, fontsize=10, ha="center", va="center", fontweight="bold")

    # banner (news / alerts)
    if state["banner"]:
        txt, col = state["banner"]
        ax.add_patch(FancyBboxPatch((3.0, 4.38), 6.7, 0.36, boxstyle="round,pad=0.02,rounding_size=0.08",
                                    fc=col, ec="none", alpha=0.95))
        ax.text(6.35, 4.56, txt, color=BG, fontsize=9.5, ha="center", va="center", fontweight="bold")

    buf = io.BytesIO()
    fig.savefig(buf, format="png", facecolor=BG)
    plt.close(fig)
    buf.seek(0)
    return Image.open(buf).convert("RGB")


def status_for(lanes):
    n = sum(v == "ok" for v in lanes.values())
    if n >= 2:
        return (f"SECURE: {n} families", GREEN)
    if n == 1:
        return ("DEGRADED: team paged", AMBER)
    return ("LINK DOWN", RED)


def base(f):
    return {"f": f, "lanes": {"pqc": "ok", "qkd": "ok", "psk": "ok"}, "qber": 0.2 + 0.05 * ((f * 7) % 3),
            "spy": 0.0, "policy": "revoked = { }     min_families = 2", "policy_hot": False,
            "banner": None, "power": True}


def tap(s, f, start):
    """Spy taps the QKD fiber at `start`; errors climb to ~25%; alarm trips; QKD lane drops out."""
    if f < start:
        return
    s["spy"] = ease((f - start) / 6)
    s["qber"] = 0.2 + 24.8 * ease((f - start - 4) / 14)
    if s["qber"] > ALARM:
        s["lanes"]["qkd"] = "alarm" if f < start + 24 else "down"
        s["banner"] = ("QKD alarm: errors over 1.5%, quantum key thrown away", RED)


def lattice(s, f, start, extra=""):
    """A lattice break is announced at `start`; the operator types one policy word; ML-KEM is revoked."""
    if f < start:
        return
    if f < start + 12:
        s["banner"] = ("News: new attack on lattice cryptography", AMBER)
        return
    word = "lattice"
    k = min(len(word), (f - start - 12) // 2 + 1)
    s["policy"] = "revoked = { " + word[:k] + (" }" if k == len(word) else "") + "     min_families = 2"
    s["policy_hot"] = True
    if k == len(word):
        s["lanes"]["pqc"] = "revoked"
        s["banner"] = ("Operator revoked one word. No truck roll, no new hardware" + extra, GOLD)


def scenario(n):
    frames = []
    T = 84                                   # 7 s at 12 fps
    for f in range(T):
        s = base(f)
        if n == 2:
            tap(s, f, 18)
        elif n == 3:
            lattice(s, f, 16)
        elif n == 4:
            tap(s, f, 12)
            lattice(s, f, 40)
            if f >= 40 + 12 + 14:
                s["banner"] = ("Only one family left: security team paged. Power stays on", AMBER)
        if s["lanes"]["qkd"] == "down" and n in (2, 4) and s["banner"] and s["banner"][1] == RED and f > 50:
            s["banner"] = ("Link kept running on the other families", GREEN) if n == 2 else s["banner"]
        s["status"] = status_for(s["lanes"])
        frames.append(s)
    return frames


TITLES = {
    1: ("Normal day: three locks, one key", "Every link mixes independent families. The key is secret if any one holds."),
    2: ("Someone taps the fiber", "Physics catches the spy. The quantum key is discarded; the link keeps running."),
    3: ("Lattice math is broken", "One word of policy moves the link to the other families."),
    4: ("Both at once", "Down to one family: degraded, people are paged, and the lights stay on."),
}
NAMES = {1: "agl_1_normal", 2: "agl_2_fiber_tap", 3: "agl_3_lattice_break", 4: "agl_4_both"}


def title_card(text, sub):
    fig = plt.figure(figsize=(W, H), dpi=DPI, facecolor=BG)
    ax = fig.add_axes([0, 0, 1, 1]); ax.axis("off"); ax.set_xlim(0, 10); ax.set_ylim(0, 5.625)
    ax.text(5, 3.1, text, color=GOLD, fontsize=26, ha="center", va="center", fontweight="bold")
    ax.text(5, 2.4, sub, color=INK, fontsize=13, ha="center", va="center")
    ax.text(5, 0.5, "UT Intelligence · Agile Grid Link", color=MUTED, fontsize=10, ha="center")
    buf = io.BytesIO(); fig.savefig(buf, format="png", facecolor=BG); plt.close(fig); buf.seek(0)
    return Image.open(buf).convert("RGB")


def save(imgs, path, hold_last=24):
    imgs = imgs + [imgs[-1]] * hold_last
    pal = [im.quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for im in imgs]
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=int(1000 / FPS), loop=0, optimize=True)
    print(path, f"{len(imgs)} frames, {path.stat().st_size / 1e6:.2f} MB")


story = [title_card("The Agile Grid Link", "No single lock is safe for a 40-year grid.")] * 24
for n in (1, 2, 3, 4):
    t, sub = TITLES[n]
    imgs = [draw(s, f"{n}. {t}", sub) for s in scenario(n)]
    save(imgs, OUT / f"{NAMES[n]}.gif")
    story += [title_card(f"{n}. {t}", sub)] * 18 + imgs + [imgs[-1]] * 18
story += [title_card("When a lock breaks, the grid moves to the others.", "One line of policy. The lights stay on.")] * 36
save(story, OUT / "agl_story.gif", hold_last=0)
