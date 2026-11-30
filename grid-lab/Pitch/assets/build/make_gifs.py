"""Animated GIFs for the deck: the Agile Grid Link explainer and one GIF per product demo.

Writes, into assets/gif/:
  agile_grid_link.gif   the product in 20 seconds: one link, three locks, a tap, a math break, lights stay on
  demo_planner.gif      Grid Planner, recorded in a headless browser: today -> our design -> stress test
  demo_agile_link.gif   Agile Link: agile_link.py's real output, scenarios 1-4, typed out
  demo_monitor.gif      Link Monitor, recorded in a headless browser: normal day -> someone taps the fiber

PowerPoint plays animated GIFs in the slide show (and in Normal view), so no clicks are needed.
The first frame of every GIF is a meaningful still: it's what the static previews and PDF exports show.

Run:  pip install playwright kyber-py==1.2.0 pillow && python -m playwright install chromium
      python make_gifs.py
"""
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent
DEMO = ASSETS.parent / "demo"
OUT = ASSETS / "gif"
OUT.mkdir(exist_ok=True)
TMP = Path(tempfile.mkdtemp())

NAVY, BLUE, ORANGE, INK, GRAY = "#162E51", "#005EA2", "#C05600", "#1B1B1B", "#565C65"
GREEN, RED, PANEL, PALE, RULE = "#00703C", "#B50909", "#F0F0F0", "#E7F2F8", "#DFE1E2"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
SANS_B = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"
MONO_B = "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf"
_fc = {}


def F(path, size):
    if (path, size) not in _fc:
        _fc[(path, size)] = ImageFont.truetype(path, size)
    return _fc[(path, size)]


def save_gif(frames, durations, out, colors=128):
    """frames: RGB images; durations: ms per frame. One shared palette keeps colors steady between frames."""
    picks = frames[:: max(1, len(frames) // 8)][:8] + [frames[-1]]
    w, h = frames[0].size
    sheet = Image.new("RGB", (w, h * len(picks)))
    for i, f in enumerate(picks):
        sheet.paste(f, (0, i * h))
    pal = sheet.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    q[0].save(out, save_all=True, append_images=q[1:], duration=durations, loop=0, optimize=False, disposal=1)
    print(f"wrote {out.name}: {len(frames)} frames, {sum(durations) / 1000:.1f} s, {out.stat().st_size / 1e6:.1f} MB")


def caption(img, step, text, sub=None, color=NAVY):
    """A plain-language caption band across the bottom of a demo frame (readable from the back of the room)."""
    W, H = img.size
    bh = 96 if sub else 74
    out = Image.new("RGB", (W, H + bh), "white")
    out.paste(img, (0, 0))
    d = ImageDraw.Draw(out)
    d.rectangle([0, H, W, H + bh], fill=color)
    d.rectangle([0, H, 120, H + bh], fill="#0B1A33")
    d.text((60, H + bh / 2), step, font=F(SANS_B, 40), fill="white", anchor="mm")
    d.text((146, H + (26 if sub else bh / 2)), text, font=F(SANS_B, 34), fill="white", anchor="lm" if not sub else "lt")
    if sub:
        d.text((146, H + 66), sub, font=F(SANS, 22), fill="#DCE4EF", anchor="lt")
    return out


# =====================================================================================================
# 1. The product: Agile Grid Link, drawn frame by frame
# =====================================================================================================
def agile_grid_link():
    S = 2                                       # draw at 2x, downsample for smooth edges
    W, H = 1280, 720
    fps = 12
    # story: (seconds, caption, sub, state)
    beats = [
        (2.4, "One grid link. Up to three different locks.", "Each lock is a different kind of protection. They all feed one key.", "intro"),
        (3.2, "A spy taps the fiber.", "The physics lock catches them: the quantum key is thrown away.", "tap"),
        (2.4, "Still secure: two locks hold.", "The link never goes dark.", "tap_hold"),
        (3.4, "Years later, the math lock is broken.", "The operator turns it off with one setting. No truck roll.", "mathbreak"),
        (2.4, "Still secure: two locks hold.", "No new hardware. No outage.", "math_hold"),
        (3.0, "Agile Grid Link: never bet on one lock.", "When a lock breaks, the grid switches. The lights stay on.", "end"),
    ]
    locks = [("Math lock", "new federal standard", BLUE), ("Shared-secret lock", "a key the utility installs", BLUE),
             ("Physics lock", "quantum keys", ORANGE)]

    def s(v):
        return int(round(v * S))

    def lock_icon(d, cx, cy, r, color, state):
        """A padlock. state: ok | broken | off"""
        body = [s(cx - r), s(cy - r * 0.15), s(cx + r), s(cy + r * 1.25)]
        col = {"ok": color, "broken": RED, "off": "#A9AEB1"}[state]
        if state == "broken":     # shackle popped open
            d.arc([s(cx - r * 0.62), s(cy - r * 1.35), s(cx + r * 0.62), s(cy + r * 0.1)], 180, 330, fill=col, width=s(r * 0.22))
        else:
            d.arc([s(cx - r * 0.62), s(cy - r * 1.05), s(cx + r * 0.62), s(cy + r * 0.4)], 180, 360, fill=col, width=s(r * 0.22))
            d.line([s(cx - r * 0.62), s(cy - r * 0.33), s(cx - r * 0.62), s(cy - r * 0.1)], fill=col, width=s(r * 0.22))
            d.line([s(cx + r * 0.62), s(cy - r * 0.33), s(cx + r * 0.62), s(cy - r * 0.1)], fill=col, width=s(r * 0.22))
        d.rounded_rectangle(body, radius=s(r * 0.18), fill=col)
        d.ellipse([s(cx - r * 0.17), s(cy + r * 0.3), s(cx + r * 0.17), s(cy + r * 0.64)], fill="white")
        d.rectangle([s(cx - r * 0.07), s(cy + r * 0.55), s(cx + r * 0.07), s(cy + r * 0.95)], fill="white")
        if state == "broken":
            d.line([s(cx - r * 0.55), s(cy + r * 0.05), s(cx + r * 0.1), s(cy + r * 0.6), s(cx - r * 0.2), s(cy + r * 1.2)],
                   fill="white", width=s(4))

    def bulb(d, cx, cy, on, t):
        if on:
            for k in range(3):
                rr = 46 + k * 14 + 4 * math.sin(t * 4)
                d.ellipse([s(cx - rr), s(cy - rr), s(cx + rr), s(cy + rr)], outline="#FFE08A", width=s(3))
        d.ellipse([s(cx - 34), s(cy - 34), s(cx + 34), s(cy + 34)], fill="#FFC72C" if on else "#C9CCCF")
        d.rectangle([s(cx - 16), s(cy + 30), s(cx + 16), s(cy + 52)], fill=GRAY)

    def switch(d, x, y, on, label):
        d.rounded_rectangle([s(x), s(y), s(x + 74), s(y + 36)], radius=s(18), fill=GREEN if on else "#A9AEB1")
        kx = x + (56 if on else 18)
        d.ellipse([s(kx - 14), s(y + 4), s(kx + 14), s(y + 32)], fill="white")
        d.text((s(x + 90), s(y + 18)), label, font=F(SANS_B, s(20)), fill=INK, anchor="lm")

    frames, durs = [], []
    total = 0
    for sec, cap, sub, state in beats:
        n = int(sec * fps)
        for i in range(n):
            t = total + i / fps
            p = i / max(1, n - 1)               # progress through this beat
            im = Image.new("RGB", (W * S, H * S), "white")
            d = ImageDraw.Draw(im)
            d.rectangle([0, 0, s(W), s(8)], fill=NAVY)
            d.text((s(48), s(40)), "THE AGILE GRID LINK", font=F(SANS_B, s(22)), fill=BLUE, anchor="lm")
            # ---- lock states ----
            physics = "ok"
            mathl = "ok"
            if state == "tap":
                physics = "broken" if p > 0.35 else "ok"
            elif state == "tap_hold":
                physics = "broken"
            elif state == "mathbreak":
                mathl = "broken" if p < 0.6 else "off"
            elif state in ("math_hold", "end"):
                mathl = "off"
            show = 3 if state != "intro" else min(3, 1 + int(p * 3.4))
            if i == 0 and state == "intro":
                show = 3                         # first frame: the full picture (poster frame)
            states = [mathl, "ok", physics]
            # ---- the link ----
            y = 430
            ax, bx = 210, 1070
            d.rounded_rectangle([s(ax - 150), s(y - 70), s(ax + 110), s(y + 70)], radius=s(8), fill=NAVY)
            d.text((s(ax - 20), s(y - 18)), "Control center", font=F(SANS_B, s(24)), fill="white", anchor="mm")
            d.text((s(ax - 20), s(y + 16)), "EPB, Chattanooga", font=F(SANS, s(18)), fill="#C9D3E2", anchor="mm")
            d.rounded_rectangle([s(bx - 110), s(y - 70), s(bx + 150), s(y + 70)], radius=s(8), fill="white",
                                outline=NAVY, width=s(3))
            d.text((s(bx + 20), s(y - 18)), "Substation", font=F(SANS_B, s(24)), fill=NAVY, anchor="mm")
            d.text((s(bx + 20), s(y + 16)), "relays + breakers", font=F(SANS, s(18)), fill=GRAY, anchor="mm")
            x0, x1 = ax + 110, bx - 110
            d.line([s(x0), s(y), s(x1), s(y)], fill="#7A8FAE", width=s(6))
            # packets: always flowing (the link never goes dark)
            for k in range(6):
                px = x0 + ((t * 160 + k * (x1 - x0) / 6) % (x1 - x0))
                d.rounded_rectangle([s(px - 14), s(y - 9), s(px + 14), s(y + 9)], radius=s(4), fill=GREEN)
            # spy on the fiber
            if state in ("tap", "tap_hold"):
                sx = (x0 + x1) / 2
                d.line([s(sx), s(y), s(sx), s(y + 92)], fill=RED, width=s(4))
                d.ellipse([s(sx - 26), s(y + 92), s(sx + 26), s(y + 144)], fill=RED)
                d.text((s(sx), s(y + 118)), "SPY", font=F(SANS_B, s(17)), fill="white", anchor="mm")
                if physics == "broken":
                    d.text((s(sx + 40), s(y + 118)), "caught by the physics lock", font=F(SANS_B, s(20)), fill=RED, anchor="lm")
            # ---- the three locks above the link, feeding one key ----
            lx = [430, 640, 850]
            ly = 190
            key_x, key_y = 640, 330
            for j in range(3):
                name, what, col = locks[j]
                if j >= show:
                    continue
                st = states[j]
                tint = {"ok": PALE if col == BLUE else "#FBEBDD", "broken": "#F9E0E0", "off": PANEL}[st]
                d.rounded_rectangle([s(lx[j] - 96), s(ly - 88), s(lx[j] + 96), s(ly + 62)], radius=s(10), fill=tint)
                lock_icon(d, lx[j], ly - 30, 26, col, st)
                d.text((s(lx[j]), s(ly + 26)), name, font=F(SANS_B, s(19)), fill=NAVY if st != "off" else GRAY, anchor="mm")
                lbl = {"ok": what, "broken": "BROKEN", "off": "switched off"}[st]
                d.text((s(lx[j]), s(ly + 48)), lbl, font=F(SANS_B if st != "ok" else SANS, s(15)),
                       fill={"ok": GRAY, "broken": RED, "off": GRAY}[st], anchor="mm")
                lc = "#7A8FAE" if st == "ok" else "#D5D8DB"
                d.line([s(lx[j]), s(ly + 62), s(key_x), s(key_y - 20)], fill=lc, width=s(3))
            holding = sum(1 for j in range(min(show, 3)) if states[j] == "ok")
            # key badge
            ok = holding >= 2
            kc = GREEN if ok else ORANGE
            d.rounded_rectangle([s(key_x - 200), s(key_y - 22), s(key_x + 200), s(key_y + 22)], radius=s(22), fill=kc)
            d.text((s(key_x), s(key_y)), f"ONE KEY  ·  SECURE  ·  {holding} lock{'s' if holding != 1 else ''} holding",
                   font=F(SANS_B, s(17)), fill="white", anchor="mm")
            d.line([s(key_x), s(key_y + 22), s(key_x), s(y - 8)], fill=kc, width=s(3))
            # operator switch for the math lock
            if state in ("mathbreak", "math_hold", "end"):
                switch(d, 70, 150, mathl == "ok" or (state == "mathbreak" and p < 0.6), "math lock")
                d.text((s(70), s(126)), "OPERATOR POLICY", font=F(SANS_B, s(14)), fill=GRAY, anchor="lm")
                if state == "mathbreak" and p >= 0.6:
                    d.text((s(70), s(212)), "one setting changed", font=F(SANS_B, s(16)), fill=GREEN, anchor="lm")
            # lights
            bulb(d, 1150, 210, True, t)
            d.text((s(1150), s(290)), "LIGHTS ON", font=F(SANS_B, s(16)), fill=GREEN, anchor="mm")
            # caption
            d.rectangle([0, s(H - 128), s(W), s(H)], fill=NAVY if state != "end" else BLUE)
            d.text((s(48), s(H - 88)), cap, font=F(SANS_B, s(36)), fill="white", anchor="lm")
            d.text((s(48), s(H - 42)), sub, font=F(SANS, s(24)), fill="#DCE4EF", anchor="lm")
            frames.append(im.resize((W, H), Image.LANCZOS))
            durs.append(1500 if (i == 0 and state == "intro") else int(1000 / fps))
        total += sec
    save_gif(frames, durs, OUT / "agile_grid_link.gif", colors=128)


# =====================================================================================================
# 2. Agile Link: the prototype's real output, typed out one scenario at a time
# =====================================================================================================
def agile_link():
    out = subprocess.run([sys.executable, "agile_link.py"], cwd=DEMO, capture_output=True, text=True, check=True).stdout
    blocks = [b.strip("\n").splitlines() for b in out.strip().split("\n\n")][:4]
    plain = {1: ("Normal day: 3 locks hold.", "Secure."),
             2: ("Someone taps the fiber: the quantum key is thrown away.", "Still secure on 2 locks."),
             3: ("The math lock is broken: the operator switches it off.", "One setting. Still secure on 2 locks."),
             4: ("Both at once.", "Security team paged. The link stays up.")}
    W, H = 1280, 470
    frames, durs = [], []

    def draw(lines, n, show_cap):
        im = Image.new("RGB", (W, H), "#0C0C0C")
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, W, 40], fill="#F3F3F3")
        d.text((16, 20), "UT Intelligence - Agile Link", font=F(SANS, 18), fill=INK, anchor="lm")
        d.text((34, 72), "AGILE LINK  |  every key rests on at least two independent locks", font=F(MONO_B, 22), fill="#F2F2F2")
        yy = 130
        for ln in lines:
            col, f = "#CCCCCC", F(MONO, 25)
            if ln.startswith("["):
                col, f = "#FFFFFF", F(MONO_B, 26)
            elif ln.lstrip().startswith("+"):
                col = "#16C60C"
            elif ln.lstrip().startswith("!"):
                col = "#F05454"
            elif ln.lstrip().startswith("-"):
                col = "#9A9A9A"
            if "=> SECURE" in ln:
                col, f = "#16C60C", F(MONO_B, 26)
            if "=> DEGRADED" in ln:
                col, f = "#F9A825", F(MONO_B, 26)
            d.text((34, yy), ln.replace(" (simulated)", "  (sim.)  "), font=f, fill=col)
            yy += 50 if ln.startswith("[") else 44
        img = im
        if show_cap:
            a, b = plain[n]
            col = NAVY if n < 4 else ORANGE
            img = caption(im, str(n), a, b, color=col)
        else:
            img = caption(im, str(n), plain[n][0], " ", color=NAVY)
        return img

    for n, block in enumerate(blocks, 1):
        if n == 1:
            frames.append(draw(block, 1, True)); durs.append(1600)   # poster frame
        for k in range(1, len(block) + 1):
            frames.append(draw(block[:k], n, k == len(block)))
            durs.append(350 if k < len(block) else 2800)
    save_gif(frames, durs, OUT / "demo_agile_link.gif", colors=128)


# =====================================================================================================
# 3 + 4. Grid Planner and Link Monitor, recorded in a headless browser
# =====================================================================================================
def browser_demos():
    from playwright.sync_api import sync_playwright

    def shot(pg, box, width=1200):
        p = TMP / "f.png"
        pg.screenshot(path=p)
        im = Image.open(p).convert("RGB").crop(box)
        return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)

    with sync_playwright() as p:
        b = p.chromium.launch()
        # ---- Grid Planner ----
        pg = b.new_page(viewport={"width": 1440, "height": 1400})
        pg.goto((DEMO / "grid_planner.html").as_uri()); pg.wait_for_timeout(800)
        box = (116, 228, 1320, 954)
        frames, durs = [], []
        pg.click('button[data-mode="design"]'); pg.wait_for_timeout(500)
        frames.append(caption(shot(pg, box), "1", "Readiness review: every link mapped and scored.")); durs.append(1600)
        pg.click('button[data-mode="rsa"]'); pg.wait_for_timeout(400)
        for z in (15, 13, 11, 9, 7, 5, 4):
            pg.evaluate(f"""() => {{ const e = document.getElementById('z'); e.value = {z};
                              e.dispatchEvent(new Event('input')); }}""")
            pg.wait_for_timeout(120)
            frames.append(caption(shot(pg, box), "1", f"Today: quantum computer in {z} years?",
                                  "Links that must stay secret longer turn red.", color=RED if z < 11 else NAVY))
            durs.append(500)
        durs[-1] = 2200
        pg.click('button[data-mode="design"]'); pg.wait_for_timeout(500)
        frames.append(caption(shot(pg, box), "2", "Our design: every link on 2+ locks.",
                              "Quantum keys only on the 3 short, high-value links.", color=GREEN)); durs.append(2800)
        pg.click('button[data-mode="stress"]'); pg.wait_for_timeout(700)
        frames.append(caption(shot(pg, box), "3", "Stress test: the math lock falls.",
                              "Every link switches to its other locks. None exposed.", color=GREEN)); durs.append(3400)
        save_gif(frames, durs, OUT / "demo_planner.gif")

        # ---- Link Monitor ----
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.goto((DEMO / "bb84_alarm_demo.html").as_uri()); pg.wait_for_timeout(1500)
        box = (119, 39, 1321, 813)
        frames, durs = [], []

        def record(seconds, step, text, sub, color):
            import time
            end = time.time() + seconds
            while time.time() < end:
                t0 = time.time()
                frames.append(caption(shot(pg, box), step, text, sub, color))
                durs.append(max(120, int((time.time() - t0) * 1000)))

        pg.click('button[data-story="normal"]'); pg.wait_for_timeout(600)
        record(4.0, "1", "Normal day: quantum keys flowing.", "Errors stay under the alarm line.", NAVY)
        pg.click('button[data-story="tap"]')
        record(2.0, "2", "Someone taps the fiber...", " ", RED)
        record(5.0, "2", "Caught. The quantum key is thrown away.",
               "The link switches to its other locks. The power stays on.", RED)
        durs[-1] = 2600
        save_gif(frames, durs, OUT / "demo_monitor.gif")
        b.close()


if __name__ == "__main__":
    which = set(sys.argv[1:]) or {"product", "agile", "browser"}
    if "product" in which:
        agile_grid_link()
    if "agile" in which:
        agile_link()
    if "browser" in which:
        browser_demos()
