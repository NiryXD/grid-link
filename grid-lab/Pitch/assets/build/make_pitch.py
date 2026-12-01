"""Build UT Intelligence's pitch deck: a cover + the hackathon's five slides, in a plain federal-briefing style.

Style: white background, Arial only, navy/blue with one orange highlight, flat square shapes, numbered points,
a source line and page number on every slide. Built from a blank 16:9 deck (the hackathon template's five
sections, in the same order). Every slide is drawn twice: into the .pptx, and into a PNG preview
(assets/preview/) with Arial-metric fonts, so layout and text fit can be checked without PowerPoint.

Run:  python make_pitch.py        (needs python-pptx, matplotlib, pillow)
"""
from pathlib import Path
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt

HERE = Path(__file__).resolve().parent
PITCH = HERE.parents[1]                     # Comp/Pitch
ASSETS = PITCH / "assets"
PREVIEW = ASSETS / "preview"
OUT = PITCH / "UT_Intelligence_Pitch.pptx"
PREVIEW.mkdir(exist_ok=True)

# ---------- palette (U.S. Web Design System colors) ----------
NAVY, BLUE, ORANGE = "162E51", "005EA2", "C05600"
INK, GRAY, RULE, PANEL, PALE = "1B1B1B", "565C65", "DFE1E2", "F0F0F0", "E7F2F8"
WHITE = "FFFFFF"
FONT = "Arial"
W, H = 13.333, 7.5
L, R = 0.6, 12.733                           # left / right margins

# ---------- logo: crop the round seal out of its white square ----------
logo = Image.open(PITCH / "template" / "UTIntelligenceLogo.jpg").convert("RGBA")
x0, y0, x1, y1 = logo.convert("L").point(lambda v: 255 if v < 235 else 0).getbbox()
side = max(x1 - x0, y1 - y0)
cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
crop = logo.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)).resize((900, 900), Image.LANCZOS)
mask = Image.new("L", crop.size, 0)
ImageDraw.Draw(mask).ellipse((2, 2, 897, 897), fill=255)
crop.putalpha(mask)
SEAL = ASSETS / "ut_intelligence_seal.png"
crop.save(SEAL)


# ---------- network diagram, white ----------
def draw_network(out, size=(5.8, 3.75)):
    nodes = {"CC1": (470, 170, "Control center"), "CC2": (470, 330, "Backup center"),
             "S1": (110, 110, "3.4 km"), "S2": (110, 260, "10.2 km"), "S3": (470, 30, "8 km"), "S8": (470, 450, "90 km"),
             "S5": (830, 40, "30 km"), "S7": (830, 160, "60 km"), "S4": (830, 290, "12 km"), "S6": (830, 420, "35 km")}
    links = [("CC1", "S1", 1), ("CC1", "S2", 1), ("CC1", "CC2", 1), ("CC1", "S3", 0), ("CC1", "S5", 0),
             ("CC1", "S7", 0), ("CC2", "S4", 0), ("CC2", "S6", 0), ("CC2", "S8", 0)]
    fig, ax = plt.subplots(figsize=size, dpi=220)
    plt.rcParams["font.family"] = ["Arial", "Liberation Sans", "DejaVu Sans"]
    for a, b, q in links:
        (xa, ya, _), (xb, yb, _) = nodes[a], nodes[b]
        if q:
            ax.plot([xa, xb], [ya, yb], color="#" + ORANGE, lw=4, solid_capstyle="butt", zorder=1)
        else:
            ax.plot([xa, xb], [ya, yb], color="#" + BLUE, lw=1.4, ls=(0, (4, 3)), zorder=1)
    ax.text(482, 252, "15 km", color="#" + ORANGE, fontsize=8, fontweight="bold", zorder=3)
    for name, (x, y, sub) in nodes.items():
        cc = name.startswith("CC")
        bw, bh = (190, 62) if cc else (150, 54)
        ax.add_patch(Rectangle((x - bw / 2, y - bh / 2), bw, bh, fc="#" + (NAVY if cc else WHITE),
                               ec="#" + NAVY, lw=1.1, zorder=2))
        ax.text(x, y - 9, name if not cc else sub, ha="center", va="center", fontsize=8.5, fontweight="bold",
                color="#" + (WHITE if cc else INK), zorder=3)
        ax.text(x, y + 12, ("Substation " + name[1:] + ", " + sub) if not cc else name, ha="center", va="center",
                fontsize=6.6, color="#" + (WHITE if cc else GRAY), zorder=3)
    ly = 520
    ax.plot([0, 50], [ly, ly], color="#" + ORANGE, lw=4)
    ax.text(62, ly, "3 locks: math + shared secret + physics (short, high-value links)", fontsize=7.6, va="center", color="#" + INK)
    ax.plot([0, 50], [ly + 32, ly + 32], color="#" + BLUE, lw=1.4, ls=(0, (4, 3)))
    ax.text(62, ly + 32, "2 locks: math + shared secret (every other link)", fontsize=7.6, va="center", color="#" + INK)
    ax.set_xlim(-10, 920); ax.set_ylim(570, -10); ax.axis("off")
    fig.patch.set_facecolor("white")
    fig.tight_layout(pad=0.15)
    fig.savefig(out, facecolor="white"); plt.close(fig)


NETWORK = ASSETS / "network_diagram.png"
draw_network(NETWORK)
sys.path.insert(0, str(HERE))
from make_charts import build as build_charts   # noqa: E402
CHARTS = build_charts(ASSETS)
PRODUCT = "Agile Grid"                         # the product's name: change it here and rebuild
SHOTS = {k: ASSETS / f"product_{k}.png" for k in ("planner", "agile_link", "monitor")}   # from capture_product.py
GIFS = {k: ASSETS / "gif" / f"{k}.gif" for k in ("agile_grid_link", "demo_planner", "demo_agile_link", "demo_monitor")}  # make_gifs.py


# ---------- a tiny layout layer: each element goes into the .pptx AND the PNG preview ----------
PX = 120                                       # preview pixels per inch
FONTS = {False: "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
         True: "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"}
LINE = 1.2                                     # line height, x font size (PowerPoint single spacing for Arial is ~1.15)
_font_cache = {}
WARNINGS = []
SLIDES = []


def _font(bold, pt):
    key = (bold, pt)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(FONTS[bold], max(1, round(pt * PX / 72)))
    return _font_cache[key]


def _rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def layout(paras, width_in, size):
    """Greedy word wrap with Arial-metric widths. Returns lines: [(height_px, [(x_px, text, bold, color, pt)])]."""
    wpx = width_in * PX
    lines = []
    for para in paras:
        runs, psize, after, align = para["runs"], para.get("size", size), para.get("after", 0), para.get("align", "l")
        words = []                              # (word, bold, color, pt, trailing_space)
        for text, bold, color in runs:
            parts = text.split(" ")
            for i, p in enumerate(parts):
                if p == "" and i > 0:
                    continue
                words.append([p, bold, color, psize, i < len(parts) - 1 or text.endswith(" ")])
        cur, x = [], 0.0
        for wd, bold, color, pt, sp in words:
            f = _font(bold, pt)
            ww = f.getlength(wd)
            if cur and x + ww > wpx:
                lines.append((psize * LINE * PX / 72, cur, align, wpx))
                cur, x = [], 0.0
            cur.append((x, wd, bold, color, pt))
            x += ww + (f.getlength(" ") if sp else 0)
        lines.append((psize * LINE * PX / 72, cur, align, wpx))
        if after:
            lines.append((after * PX / 72, [], align, wpx))
    return lines


class Slide:
    def __init__(self, prs, n):
        self.s = prs.slides.add_slide(prs.slide_layouts[6])
        self.n = n
        self.img = Image.new("RGB", (round(W * PX), round(H * PX)), "white")
        self.d = ImageDraw.Draw(self.img)
        SLIDES.append(self)

    def rect(self, x, y, w, h, fill=None, line=None, lw=0.75):
        sh = self.s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
        sh.shadow.inherit = False
        if fill:
            sh.fill.solid(); sh.fill.fore_color.rgb = RGBColor.from_string(fill)
        else:
            sh.fill.background()
        if line:
            sh.line.color.rgb = RGBColor.from_string(line); sh.line.width = Pt(lw)
        else:
            sh.line.fill.background()
        box = [x * PX, y * PX, (x + w) * PX, (y + h) * PX]
        self.d.rectangle(box, fill=_rgb(fill) if fill else None,
                         outline=_rgb(line) if line else None, width=max(1, round(lw * PX / 72)) if line else 0)

    def hline(self, x, y, w, color=RULE, lw=1.0):
        c = self.s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x), Inches(y), Inches(x + w), Inches(y))
        c.line.color.rgb = RGBColor.from_string(color); c.line.width = Pt(lw)
        self.d.line([x * PX, y * PX, (x + w) * PX, y * PX], fill=_rgb(color), width=max(1, round(lw * PX / 72)))

    def image(self, path, x, y, w):
        iw, ih = Image.open(path).size
        h = w * ih / iw
        self.s.shapes.add_picture(str(path), Inches(x), Inches(y), Inches(w), Inches(h))
        im = Image.open(path).convert("RGBA").resize((round(w * PX), round(h * PX)), Image.LANCZOS)
        self.img.paste(im, (round(x * PX), round(y * PX)), im)
        return h

    def image_fit(self, path, x, y, w, h, border="A9AEB1"):
        """Place an image inside a w x h box (scaled to fit, centered), with a thin border around the box."""
        iw, ih = Image.open(path).size
        s = min(w / iw, h / ih)
        dw, dh = iw * s, ih * s
        self.rect(x, y, w, h, fill="F7F7F7")
        self.image(path, x + (w - dw) / 2, y + (h - dh) / 2, dw)
        self.rect(x, y, w, h, line=border, lw=0.75)

    def text(self, x, y, w, h, paras, size=14, anchor="t", name=""):
        """paras: list of dicts {runs: [(text, bold, color)], size?, after? (pt), align? 'l'|'r'|'c'}."""
        tb = self.s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.auto_size = MSO_AUTO_SIZE.NONE
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE, "b": MSO_ANCHOR.BOTTOM}[anchor]
        for i, para in enumerate(paras):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.alignment = {"l": PP_ALIGN.LEFT, "r": PP_ALIGN.RIGHT, "c": PP_ALIGN.CENTER}[para.get("align", "l")]
            p.space_after = Pt(para.get("after", 0))
            for t, bold, color in para["runs"]:
                r = p.add_run()
                r.text = t
                r.font.name = FONT
                r.font.size = Pt(para.get("size", size))
                r.font.bold = bold
                r.font.color.rgb = RGBColor.from_string(color)
        # preview + fit check
        lines = layout(paras, w, size)
        total = sum(lh for lh, *_ in lines)
        if total > h * PX + 1:
            WARNINGS.append(f"slide {self.n}: text box '{name or paras[0]['runs'][0][0][:30]}' needs "
                            f"{total / PX:.2f} in, has {h:.2f} in")
        yy = y * PX + {"t": 0, "m": max(0, (h * PX - total) / 2), "b": max(0, h * PX - total)}[anchor]
        for lh, words, align, wpx in lines:
            if words:
                lw_ = words[-1][0] + _font(words[-1][2], words[-1][4]).getlength(words[-1][1])
                off = {"l": 0, "r": wpx - lw_, "c": (wpx - lw_) / 2}[align]
                base = max(pt for *_, pt in words)
                for wx, wd, bold, color, pt in words:
                    self.d.text((x * PX + off + wx, yy + (base - pt) * PX / 72 * 0.8), wd,
                                font=_font(bold, pt), fill=_rgb(color))
            yy += lh

    def notes(self, text):
        self.s.notes_slide.notes_text_frame.text = text

    def save_preview(self):
        self.img.save(PREVIEW / f"slide_{self.n}.png")


def P(*runs, size=None, after=0, align="l"):
    d = {"runs": list(runs), "after": after, "align": align}
    if size:
        d["size"] = size
    return d


# ---------- shared slide furniture ----------
FOOTER = "UT Intelligence   |   Tennessee Quantum Hackathon 2026   |   Track 1: Secure the Grid"


def chrome(sl, number, section, headline, sources):
    sl.rect(0, 0, W, 0.09, fill=NAVY)
    sl.text(L, 0.36, 9, 0.3, [P((f"{number:02d}   {section.upper()}", True, BLUE))], size=12)
    sl.image(SEAL, 12.08, 0.24, 0.65)
    sl.text(L, 0.72, 11.2, 1.0, [P((headline, True, NAVY))], size=27, anchor="m", name="headline")
    sl.hline(L, 1.86, R - L, color=NAVY, lw=1.25)
    sl.text(L, 6.6, R - L, 0.26, [P((sources, False, GRAY))], size=9, name="sources")
    sl.hline(L, 6.95, R - L)
    sl.text(L, 7.03, 9, 0.25, [P((FOOTER, False, GRAY))], size=9.5)
    sl.text(R - 1.5, 7.03, 1.5, 0.25, [P((f"{sl.n}", True, NAVY), align="r")], size=9.5)


def numbered(sl, x, y, w, items, gap=1.17, title_size=16, body_size=13.5):
    """Federal-style numbered findings: a blue numeral, a bold lead, one plain sentence."""
    for i, (lead, body) in enumerate(items):
        yy = y + i * gap
        sl.text(x, yy - 0.04, 0.4, 0.5, [P((str(i + 1), True, BLUE))], size=24)
        sl.text(x + 0.48, yy, w - 0.48, gap - 0.08,
                [P((lead, True, NAVY), size=title_size, after=3), P((body, False, INK))], size=body_size, name=lead)


def callout(sl, x, y, w, h, runs, size=15):
    sl.rect(x, y, w, h, fill=PALE)
    sl.rect(x, y, 0.09, h, fill=NAVY)
    sl.text(x + 0.3, y, w - 0.45, h, [P(*runs)], size=size, anchor="m", name="callout")


def band(sl, x, y, w, h, runs, size=15):
    sl.rect(x, y, w, h, fill=NAVY)
    sl.text(x + 0.3, y, w - 0.6, h, [P(*runs)], size=size, anchor="m", name="band")


prs = Presentation()
prs.slide_width, prs.slide_height = Inches(W), Inches(H)

# ================= COVER =================
c = Slide(prs, 1)
c.rect(0, 0, W, 0.09, fill=NAVY)
c.image(SEAL, L, 1.15, 2.25)
c.text(3.25, 1.15, 9.4, 0.3, [P(("UT INTELLIGENCE   |   TENNESSEE QUANTUM HACKATHON 2026   |   TRACK 1: SECURE THE GRID", True, BLUE))], size=12)
c.text(3.25, 1.5, 9.4, 0.85, [P((PRODUCT, True, NAVY))], size=46, name="title")
c.text(3.25, 2.42, 9.4, 0.85, [P(("Security software that keeps the power grid safe through the quantum era", False, GRAY))],
       size=22, name="subtitle")
c.hline(L, 3.85, R - L, color=NAVY, lw=1.25)
c.text(L, 4.12, 4, 0.3, [P(("WHAT WE’RE PITCHING", True, BLUE))], size=12)
callout(c, L, 4.5, R - L, 1.05,
        [("Every grid link on two or more locks. If one breaks, switch it off with one setting: ", False, INK),
         ("no new hardware, no outage.", True, NAVY)], size=18)
c.text(L, 5.78, 3, 0.3, [P(("THE TEAM", True, BLUE))], size=12)
for i, (school, names) in enumerate([("University of Tennessee, Knoxville", "Ahmed Ofoli, Niry, Tristan Lopez"),
                                     ("University of Alabama in Huntsville", "Matthew"),
                                     ("University of Tennessee at Chattanooga", "Preston Allen")]):
    c.text(L + i * 4.08, 6.1, 3.95, 0.6, [P((names, True, NAVY), after=2), P((school, False, GRAY), size=11.5)],
           size=14, name=school)
c.hline(L, 6.95, R - L)
c.text(L, 7.03, 9, 0.25, [P(("Chattanooga, Tennessee   |   November 15, 2026", False, GRAY))], size=9.5)
c.notes("COVER (10 seconds; one presenter for the whole deck, then straight to the team slide).\n"
        f"“Good morning. We’re UT Intelligence, and we’re pitching {PRODUCT}: security software that keeps every grid link on at "
        "least two different kinds of locks, so if one is ever broken, the grid switches to the others with one setting. "
        "No new hardware, no outage. First, who we are.”\n"
        "Technical words, if a judge asks: ‘locks’ are independent cryptographic families. Math lock = ML-KEM (lattice), "
        "shared-secret lock = pre-shared AES-256 key (symmetric), physics lock = BB84 quantum key distribution.")

# ================= 01 THE TEAM =================
s = Slide(prs, 2)
chrome(s, 1, "The team", "Who we are: five students, three campuses, one product",
       "UTK: University of Tennessee, Knoxville. UAH: University of Alabama in Huntsville. UTC: University of Tennessee at Chattanooga.")
team = [("Ahmed Ofoli", "UTK", "Computer Science, Data and AI", "The quantum threat"),
        ("Preston Allen", "UTC", "Entrepreneurship. Air Force veteran, ICBM systems", "Customer and business model"),
        ("Niry", "UTK", "Computer Science, AI and Cybersecurity", "Quantum-key alarm, Agile Link"),
        ("Matthew", "UAH", "Computer Science, AI and Data", "Grid Planner, demos"),
        ("Tristan Lopez", "UTK", "Computer Science, Cybersecurity", "Migration plan")]
cw, cg = 2.3, 0.157
for i, (name, school, prog, built) in enumerate(team):
    x = L + i * (cw + cg)
    s.rect(x, 2.1, cw, 3.4, fill=PANEL)
    s.rect(x, 2.1, cw, 0.09, fill=NAVY)
    s.text(x + 0.2, 2.35, cw - 0.4, 0.62, [P((name, True, NAVY))], size=17, name=name)
    s.text(x + 0.2, 2.98, cw - 0.4, 0.3, [P((school, True, BLUE))], size=12)
    s.text(x + 0.2, 3.32, cw - 0.4, 1.12, [P((prog, False, INK))], size=12, name=name + " program")
    s.hline(x + 0.2, 4.45, cw - 0.4, color="A9AEB1", lw=0.75)
    s.text(x + 0.2, 4.55, cw - 0.4, 0.3, [P(("BUILT", True, GRAY))], size=9.5)
    s.text(x + 0.2, 4.8, cw - 0.4, 0.66, [P((built, False, INK))], size=11.5, name=name + " built")
callout(s, L, 5.72, R - L, 0.72, [("Why us: ", True, NAVY),
                                  ("quantum, security, AI and business, plus Air Force experience keeping systems secure for decades.",
                                   False, INK)], size=15)
s.notes("THE TEAM (about 30 seconds). Introduce everyone before any problem or product.\n"
        "One line each, in the third person: name, school, what they built. Teammates in the room raise a hand as they are named.\n"
        "Ahmed (UTK, CS with a Data and AI concentration): the quantum-threat estimate. "
        "Preston (UTC, Entrepreneurship): U.S. Air Force veteran who worked with ICBM systems, equipment that has to stay secure and "
        "working for decades, which is exactly the grid’s problem; owns the customer, pricing and business model. "
        "Niry (UTK, CS with AI and Cybersecurity minors): the quantum-key alarm, the network design, the Agile Link prototype. "
        "Matthew (UAH, CS with an AI and Data concentration): Grid Planner, ML-KEM speed tests, the live demo. "
        "Tristan (UTK, CS with a Cybersecurity minor): the post-quantum migration plan against NIST and NERC CIP.\n"
        "Point: we cover the quantum, the security, the grid, and the business. That’s what a utility needs from one vendor.\n"
        f"Transition: “Here’s the problem {PRODUCT} solves.”\n"
        "(Check the BUILT lines match who did what before submitting.)")

# ================= 02 THE PROBLEM =================
s = Slide(prs, 3)
chrome(s, 2, "The problem", "Today’s grid encryption won’t outlast the grid",
       "Sources: Gidney & Ekerå 2019; Gidney 2025; Alice & Bob 2026 (IACR ePrint 2026/2665); NIST IR 8547; Castryck & Decru 2022 (SIKE).")
numbered(s, L, 2.12, 6.05, [
    ("Record now, read later", "Grid traffic copied today can be unlocked by a future quantum computer."),
    ("Grid hardware outlives its locks", "Relays run 20+ years. Today’s encryption is retired after 2035."),
    ("New locks can fail too", "One proposed replacement was broken in an hour on an ordinary computer."),
])
s.image(CHARTS["qubits"], 6.95, 2.0, 5.75)
callout(s, L, 5.72, 6.05, 0.72, [("Bottom line: ", True, NAVY), ("no single lock is safe for a 40-year grid.", False, INK)], size=16)
s.notes("THE PROBLEM (about 45 seconds).\n"
        "“Utilities like EPB control the grid over fiber, protected by encryption like RSA. A big enough quantum computer "
        "running Shor’s algorithm breaks RSA. Attackers can record traffic today and read it later: harvest now, decrypt later.\n"
        "For a grid the worse risk is trust: the signatures that prove a software update is genuine use the same math, and "
        "relays stay installed 20+ years. A forged update could take over a relay still running in 2045. NIST disallows RSA after 2035.\n"
        "THE CHART: qubits needed to break RSA-2048 fell from 20 million (2019) to under a million (2025), and a 2026 cat-qubit "
        "estimate says 22,593. The biggest machine on qBraid today has 107. Far away, but the bar keeps dropping. Mosca’s rule: "
        "if it must stay safe longer than the time until a quantum computer, you’re already late.\n"
        "And the replacements can fail too. SIKE, a post-quantum candidate experts trusted for a decade, fell to a single "
        "processor core of an ordinary computer in about an hour in 2022. So no single lock is safe for a 40-year grid.”\n"
        "Sources: Gidney & Ekerå 2019; Gidney 2025; Alice & Bob 2026 (IACR ePrint 2026/2665, an estimate); NIST IR 8547; Castryck & Decru 2022.")
s1 = s

# ================= 03 CUSTOMER =================
s = Slide(prs, 4)
chrome(s, 3, "Customer", "First customers: city utilities that own their fiber",
       "Sources: NIST IR 8547 (RSA retired after 2035); NERC CIP standards; EPB quantum network (Evans et al. 2021). "
       "Costs are our estimates: QKD vendors do not publish prices.")
numbered(s, L, 2.12, 6.05, [
    ("Who", "City utilities that own their fiber, like EPB in Chattanooga."),
    ("Who decides", "The security chief uses it. The CFO and board sign off."),
    ("Why now", "Every utility must replace today’s encryption by 2035. With us, they switch once, not twice."),
], gap=1.12)
s.image(CHARTS["mosca"], 6.95, 2.0, 5.75)
# what we sell: three steps
s.text(L, 5.62, 6, 0.3, [P((f"WHAT WE SELL: {PRODUCT.upper()}, IN THREE STEPS", True, BLUE))], size=11)
steps = [("1", "Readiness review", "with Grid Planner"), ("2", "Switchable encryption", "with Agile Link"),
         ("3", "Monitoring, per link per year", "with Link Monitor")]
bx, bw_, gap_ = L, 3.95, 0.14
for i, (n, t, tool) in enumerate(steps):
    x = bx + i * (bw_ + gap_)
    s.rect(x, 5.92, bw_, 0.58, fill=PANEL)
    s.rect(x, 5.92, 0.5, 0.58, fill=NAVY)
    s.text(x, 5.92, 0.5, 0.58, [P((n, True, WHITE), align="c")], size=15, anchor="m")
    s.text(x + 0.68, 5.92, bw_ - 0.8, 0.58, [P((t, True, NAVY)), P((tool, False, GRAY), size=11)], size=13.5, anchor="m",
           name=t)
s.notes("IDEAL CUSTOMER (about 1 minute).\n"
        "“Our first customers are city-owned utilities that run their own fiber, like EPB, which already tested quantum keys on its network.\n"
        "Three people say yes. The security lead wants a plan that passes NERC CIP audits and meets NIST’s 2035 cutoff. Operations "
        "wants no outages: our system never fails open. The CFO and board want spending that matches risk: most of our fix is "
        "software, and quantum keys are an optional, staged add-on.\n"
        "Who signs: the utility’s CISO or grid security lead, with the board. A municipal utility can’t afford to migrate twice.\n"
        "Our edge: quantum key networks need guarded relay sites, and utilities already fence and guard their substations.\n"
        "What it’s worth (OUR ESTIMATE, say it that way): PQC and agility are software, gateways and key handling. QKD is the only "
        "hardware cost: at $100,000–300,000 per link, QKD on our 3 links is about $0.3–0.9 million, versus $0.9–2.7 million for "
        "QKD on all 9 links plus relays for the long ones. And an agile grid migrates once instead of twice.\n"
        "THE CHART: each bar is how long a system’s secrets must last (blue) plus how long it takes to switch (orange). Past the "
        "dashed line, traffic recorded today gets read. Firmware updates (27 years), long-term planning data and critical-load "
        "control are already past it: that’s the fix-first list.\n"
        "How we make money, one tool per step: a readiness review with Grid Planner, then the move to switchable encryption with "
        "Agile Link, then a yearly subscription per link for Link Monitor.”\n"
        "Big picture: every US utility faces the same 2035 deadline, and the playbook fits water systems and pipelines.")

# ================= 04 THE PRODUCT =================
s = Slide(prs, 5)
chrome(s, 4, "The product", f"{PRODUCT}: every link on two or more locks",
       "Math lock = ML-KEM (NIST FIPS 203). Shared-secret lock = pre-shared AES-256 key. Physics lock = BB84 quantum keys. "
       "Animation: the Agile Grid Link; it plays by itself in the slide show.")
# the product in motion: one link, three locks, a tap, a math break, lights stay on
s.image_fit(GIFS["agile_grid_link"], L, 2.05, 7.3, 4.11)
rx, rw = 8.15, R - 8.15
s.rect(rx, 2.05, rw, 1.15, fill=NAVY)
s.text(rx + 0.25, 2.05, rw - 0.45, 1.15, [P(("The rule", True, WHITE), size=15, after=2),
                                         P(("Every key needs 2+ locks. If one breaks, switch it off with one setting.", False, WHITE))],
       size=13.5, anchor="m", name="rule")
locks = [("Math lock", "every link", BLUE), ("Shared-secret lock", "every link", BLUE), ("Physics lock", "3 short links", ORANGE)]
for i, (name, where, col) in enumerate(locks):
    y = 3.36 + i * 0.44
    s.rect(rx, y, 0.07, 0.34, fill=col)
    s.text(rx + 0.22, y, 2.4, 0.34, [P((name, True, NAVY))], size=13.5, anchor="m", name=name)
    s.text(rx + 2.6, y, rw - 2.6, 0.34, [P((where, False, GRAY), align="r")], size=12, anchor="m", name=name + " where")
s.hline(rx, 4.76, rw, color=RULE)
s.text(rx, 4.86, rw, 0.3, [P(("THREE TOOLS, ONE PER SALES STEP", True, BLUE))], size=10.5)
for i, (name, step) in enumerate([("Grid Planner", "readiness review"), ("Agile Link", "switchable encryption"),
                                  ("Link Monitor", "yearly subscription")]):
    y = 5.2 + i * 0.33
    s.text(rx, y, 2.4, 0.3, [P((f"{i + 1}  {name}", True, NAVY))], size=13, name=name)
    s.text(rx + 2.2, y, rw - 2.2, 0.3, [P((step, False, INK), align="r")], size=12, name=step)
s.text(L, 6.26, R - L, 0.3, [P(("Why quantum: ", True, NAVY),
                              ("quantum computers are the threat; quantum keys are the one lock based on physics, not math.",
                               False, INK))], size=12.5, name="why quantum")
s.notes(f"THE PRODUCT (about 40 seconds; the animation plays by itself, talk over it, no clicks).\n"
        "Animation beats: three locks feed one key; a spy taps the fiber and the physics lock catches them; years later the "
        "math lock breaks and the operator switches it off with one setting; the lights never go out.\n"
        f"“This is {PRODUCT}. It rests on one rule: no link bets on one kind of cryptography. Every key mixes at least two "
        "independent locks: a math lock, ML-KEM, NIST’s new post-quantum standard, and a shared-secret lock, a pre-shared AES-256 "
        "key. The three short, high-value links add a physics lock, BB84 quantum keys. The key stays secret if any lock holds.\n"
        "Why quantum: it’s both the threat and part of the defense. Shor’s algorithm is why RSA has to go, and BB84 is the only lock "
        "whose security comes from physics, not math, so no math break can touch it. We use it where it pays, not everywhere.\n"
        "The product is three tools, one per step of what we sell. Grid Planner is the readiness review: it maps every link and "
        "stress-tests the design. Agile Link is the switch: it builds each key from the locks, and a broken lock is revoked with one "
        "setting. Link Monitor is the subscription: it watches the quantum fiber live.”\n"
        "(Old live-demo notes, now the next slide's GIFs.) DEMO 1, Link Monitor: 3_Link_Monitor.bat. “Normal day: keys flowing.” Click Someone taps the fiber: “Caught. The "
        "quantum key is thrown away, the link keeps running on its other two locks, the power stays on.”\n"
        "DEMO 2, Agile Link (35 s): 2_Agile_Link.bat, opened beforehand, one scenario per key press. Scenario 2: “Fiber tapped: the quantum alarm "
        "trips, the key still rests on two locks. Secure.” Scenario 3: “Someone breaks lattice math. The operator revokes one word, "
        "lattice. Still two locks. No truck roll.” Scenario 4: “Both at once: degraded, the security team is paged, the lights stay on.”\n"
        "If asked why Agile Link’s alarm says 5.5% while slide 6 says 1.5%: each link’s alarm is set from its own measured noise. "
        "Agile Link models a noisier real fiber (2.2% noise, so a 5.5% alarm); the H2 emulator’s 0.20% gives 1.5%. That is the point.\n"
        "What’s unproven: real-fiber noise, prices, and long links need relays.\n"
        "Backup if the laptop fails: the screens on this slide, and Grid Planner (1_Grid_Planner.bat), Stress test button.")

# ================= 05 SEE IT WORK: the three demos as GIFs =================
s = Slide(prs, 6)
chrome(s, 5, "See it work", "Three working tools, one per sales step",
       "Recordings of our real tools on a made-up network; Agile Link’s quantum key is simulated, its math lock is real ML-KEM. "
       "Live versions: demo/Start_Here.bat.")
demos = [("1", "Grid Planner", "READINESS REVIEW", GIFS["demo_planner"], "Finds what to fix, then tests our design."),
         ("2", "Agile Link", "SWITCHABLE ENCRYPTION", GIFS["demo_agile_link"], "A lock breaks; one setting switches it off."),
         ("3", "Link Monitor", "MONITORING SUBSCRIPTION", GIFS["demo_monitor"], "A fiber tap is caught; power stays on.")]
tw, tg = 3.95, 0.14
for i, (n, name, step, gif, desc) in enumerate(demos):
    x = L + i * (tw + tg)
    s.image_fit(gif, x, 2.05, tw, 2.95)
    s.text(x, 5.12, 2.2, 0.32, [P((f"{n}  {name}", True, NAVY))], size=16, name=name)
    s.text(x + 1.75, 5.18, tw - 1.75, 0.25, [P((step, True, BLUE), align="r")], size=9.5, name=step)
    s.text(x, 5.48, tw, 0.4, [P((desc, False, INK))], size=13, name=name + " desc")
band(s, L, 6.0, R - L, 0.5, [("When a lock breaks, the grid moves to the others with one setting, and the lights stay on.",
                              True, WHITE)], size=15)
s.notes("SEE IT WORK (about 45 seconds; all three GIFs loop by themselves, no Alt+Tab).\n"
        "Point left to right, one sentence each:\n"
        "1 Grid Planner: “Today, if a quantum computer comes in 5 years, every link is exposed. Our design: every link on two "
        "locks. Stress test: the math lock falls, and no link is exposed.”\n"
        "2 Agile Link: “Fiber tapped: still two locks. The math lock is broken: the operator switches it off, one word. Still "
        "two locks. No truck roll, no outage.” (Slow down here: our most compelling moment.)\n"
        "3 Link Monitor: “Someone taps the fiber. Caught: the quantum key is thrown away and the power stays on.”\n"
        "Then read the band.\n"
        "Backup: the live tools run offline from demo/Start_Here.bat if a judge wants to click.\n"
        "If asked why Agile Link’s alarm says 5.5% while the last slide says 1.5%: each link’s alarm is set from its own measured "
        "noise. Agile Link models a noisier real fiber (2.2% noise, so a 5.5% alarm); the H2 emulator’s 0.20% gives 1.5%.")

# ================= 06 VALUE =================
s = Slide(prs, 7)
chrome(s, 6, "Value", "What Agile Grid is worth to a utility",
       "Quantum keys: our estimate, $100K–300K per link. Speed: ML-KEM-768 vs RSA-2048 key generation, measured "
       "on qBraid Lab (Labs/WRITEUP.md). Utility count: American Public Power Association.")
tiles = [("$0.6–1.8M", "saved", "vs. quantum keys on every link: we put them on 3 links, not 9", "OUR ESTIMATE", ORANGE),
         ("1", "migration, not 2", "the 2035 switch is the last rip-and-replace; the next broken lock is one setting", "BY DESIGN", BLUE),
         ("500×", "faster key setup", "than today’s RSA, for 1.7 KB more per connection: nothing on fiber", "MEASURED", BLUE),
         ("2,000+", "public power utilities", "in the U.S., all facing the same 2035 deadline", "MARKET", BLUE)]
tw4, tg4 = 2.92, 0.15
for i, (big, unit, what, tag, col) in enumerate(tiles):
    x = L + i * (tw4 + tg4)
    s.rect(x, 2.05, tw4, 2.35, fill=PANEL)
    s.rect(x, 2.05, tw4, 0.07, fill=col)
    s.text(x + 0.22, 2.25, tw4 - 0.4, 0.25, [P((tag, True, col))], size=10, name=tag)
    s.text(x + 0.22, 2.5, tw4 - 0.4, 0.75, [P((big, True, NAVY))], size=36, anchor="m", name=big)
    s.text(x + 0.22, 3.27, tw4 - 0.4, 0.3, [P((unit, True, NAVY))], size=15, name=unit)
    s.text(x + 0.22, 3.6, tw4 - 0.4, 0.75, [P((what, False, INK))], size=12, name=what)
s.text(L, 4.62, 8, 0.3, [P(("HOW WE MAKE MONEY", True, BLUE))], size=11)
model = [("1", "Readiness review", "one-time · Grid Planner"), ("2", "Migration", "project · Agile Link"),
         ("3", "Monitoring subscription", "per link, per year · Link Monitor")]
for i, (n, t, how) in enumerate(model):
    x = L + i * (3.95 + 0.14)
    s.rect(x, 4.92, 3.95, 0.62, fill=PANEL if i < 2 else PALE)
    s.rect(x, 4.92, 0.5, 0.62, fill=NAVY)
    s.text(x, 4.92, 0.5, 0.62, [P((n, True, WHITE), align="c")], size=15, anchor="m")
    s.text(x + 0.68, 4.92, 3.15, 0.62, [P((t, True, NAVY)), P((how, False, GRAY), size=11)], size=14, anchor="m", name=t)
band(s, L, 5.85, R - L, 0.55, [("The recurring subscription makes it a business. ", True, WHITE),
                               ("First customer: EPB. Prices get set in the pilot.", False, WHITE)], size=15)
s.notes("VALUE (about 30 seconds). Read the four big numbers, then the money model. Label the estimate as an estimate.\n"
        "“What’s it worth? Quantum keys cost about 100 to 300 thousand dollars a link, our estimate. Putting them only on the 3 links "
        "where they pay saves 0.6 to 1.8 million versus all 9. The utility migrates once: after 2035, the next broken lock is a setting, "
        "not a new project. It costs no speed: we measured new keys about 500 times faster than RSA. And there are more than 2,000 public "
        "power utilities facing the same deadline.\n"
        "We make money in three steps: a readiness review, the migration, then a yearly subscription per link. That last one is recurring.”\n"
        "Facts behind the numbers: QKD 3 links $0.3–0.9M vs 9 links $0.9–2.7M plus relays for long links (our estimate). ML-KEM-768 keygen "
        "0.071 ms vs RSA-2048 37.8 ms (≈ 530×), 2,272 vs 550 bytes per handshake; about 2 s extra on a 9,600 bit/s serial link, which is "
        "why legacy links get gateways. Market: APPA counts about 2,000 community-owned (public power) utilities in the U.S. "
        "Prices for the review and subscription are not set: we say so, and set them in the EPB pilot.")

# ================= 07 HOW IT COMPARES =================
s = Slide(prs, 8)
chrome(s, 7, "How it compares", f"Every alternative bets on one lock. {PRODUCT} never does.",
       "NIST IR 8547; NIST FIPS 203; Micius satellite QKD (Yin et al. 2017, Liao et al. 2017); SIKE: Castryck & Decru 2022; "
       "Rainbow: Beullens 2022. QKD cost: our estimate.")
GOOD, BAD, MID = "00703C", "B50909", ORANGE
cols = ["Today’s encryption (RSA)", "Quantum keys alone", "Satellite quantum keys", "Quantum-safe math alone", PRODUCT]
rows = [
    ("Safe from a quantum computer?",
     [("No", "a quantum computer breaks it", BAD), ("Yes", "based on physics", GOOD), ("Yes", "based on physics", GOOD),
      ("Yes", "unless its math breaks", MID), ("Yes", "on every link", GOOD)]),
    ("If that one lock breaks?",
     [("Exposed", "no backup", BAD), ("Exposed", "hardware hacks, no backup", BAD), ("Exposed", "one satellite, no backup", BAD),
      ("Exposed", "two candidates already fell", BAD), ("Still secure", "switch with one setting", GOOD)]),
    ("Practical for a utility?",
     [("Not for long", "retired after 2035", BAD), ("Partly", "about 100 km, $100Ks per link", MID),
      ("No", "night only, research demos", BAD), ("Yes", "a software update", GOOD), ("Yes", "mostly software; quantum keys on 3 links", GOOD)]),
]
lab_w, col_w, top, hh, rh = 2.13, 2.0, 2.02, 0.6, 1.12
for j, name in enumerate(cols):
    x = L + lab_w + j * col_w
    ours = j == len(cols) - 1
    s.rect(x + 0.03, top, col_w - 0.06, hh, fill=NAVY if ours else PANEL)
    s.text(x + 0.12, top, col_w - 0.24, hh, [P((name, True, WHITE if ours else NAVY), align="c")], size=13, anchor="m", name=name)
s.rect(L + lab_w + 4 * col_w + 0.03, top + hh, col_w - 0.06, rh * len(rows), fill=PALE)
for i, (label, cells) in enumerate(rows):
    y = top + hh + i * rh
    s.hline(L, y, R - L, color=RULE, lw=0.75)
    s.text(L, y, lab_w - 0.1, rh, [P((label, True, NAVY))], size=14, anchor="m", name=label)
    for j, (verdict, detail, col) in enumerate(cells):
        x = L + lab_w + j * col_w
        paras = [P((verdict, True, col), size=16)]
        if detail:
            paras.append(P((detail, False, INK if j == 4 else GRAY), size=12))
        s.text(x + 0.14, y, col_w - 0.28, rh, paras, anchor="m", name=f"{label}/{j}")
s.hline(L, top + hh + len(rows) * rh, R - L, color=RULE, lw=0.75)
band(s, L, 6.02, R - L, 0.5, [("Bottom line: ", True, WHITE),
                              (f"when one lock breaks, {PRODUCT} switches to the others. No outage, no new hardware.",
                               False, WHITE)], size=15)
s.notes("HOW IT COMPARES (about 30 seconds). Read the bottom row of each column, not every cell.\n"
        "“Here is the honest comparison. The status quo, RSA, falls to a quantum computer and is retired after 2035. Quantum keys alone "
        "are safe from a quantum computer, but only reach about 100 kilometers, can’t prove who’s on the other end, and have nothing to "
        "fall back on when the hardware is hacked. Satellites stretch the distance, but only at night, in five-minute passes, and the "
        "satellite itself knows the key. Post-quantum math alone works anywhere, but SIKE and Rainbow show the math can break. "
        "Agile Grid is the only column with no single point of failure: when one lock breaks, the link switches to the others.”\n"
        "Facts behind the cells, for questions: Micius (2017) made keys over 1,200 km only at night in ~300-second passes and acted as a "
        "trusted relay; NSA and the UK NCSC put post-quantum ahead of QKD; QKD cannot authenticate, so it always needs PQC or a "
        "pre-shared key beside it; QKD per-link cost is our estimate ($100,000–300,000).")

# ================= 08 WHAT WE LEARNED =================
s = Slide(prs, 9)
chrome(s, 8, "What we learned", "Quantum keys catch spies, but no single lock lasts 40 years",
       "Noise runs: Quantinuum H2 emulator and IonQ Forte-1 noise model on qBraid (job IDs in Labs/WRITEUP.md). "
       "SIKE: Castryck & Decru 2022. Rainbow: Beullens 2022. HQC: NIST, March 2025.")
numbered(s, L, 2.12, 6.05, [
    ("Confirmed", "Quantum keys catch a spy: errors jumped from near 0% to 33%, run on qBraid."),
    ("Disproved: “just pick the best lock”", "Every lock has a weak spot."),
    ("Next", "A pilot with a utility on real fiber, and switchability in purchase contracts."),
], gap=1.14, body_size=13)
s.text(L + 0.48, 5.5, 5.6, 0.4, [P(("Not yet proven: real-fiber noise and prices (our estimates).", False, GRAY))], size=11, name="unproven")
s.image(CHARTS["bb84"], 6.95, 2.0, 5.75)
band(s, L, 5.95 + 0.07, R - L, 0.5, [("We’re not betting on quantum computers arriving. We’re making sure it doesn’t matter if they do.",
                                      True, WHITE)], size=15)
s.notes("WHAT WE LEARNED (about 45 seconds, then the close).\n"
        "Validated: BB84 catches a listener; in our run errors jumped from 0 to 33 percent. Grover only halves key strength, so AES-256 fixes it.\n"
        "Disproved: “pick the best algorithm.” Quantum keys can’t tell who’s on the other end and only reach about 100 km. Satellites "
        "don’t rescue them: China’s Micius satellite made keys only at night, in 5-minute passes, and held every key as a trusted relay. "
        "And post-quantum math has failed before: SIKE and Rainbow fell late in NIST’s process, and NIST itself picked HQC as a backup. "
        "A satellite can’t be fixed after launch, so whatever crypto it flies is locked in for 15 to 20 years: the strongest case for agility.\n"
        "THE CHART: normal noise (0.20% on the H2 emulator) sits under our 1.5% alarm; a spy reading every qubit pushes errors to 33%, "
        "far past the 11% security limit.\n"
        "Surprise: noise differs by device (H2 emulator 0.20%, IonQ’s Forte noise model 0%), and a careful spy can hide in it. That’s why "
        "the alarm is set per link from measured noise, and privacy amplification removes what the spy learned. Forte: we ran the same "
        "circuit on IonQ’s simulator with the Forte-1 noise model, free, and got 0 errors in 3,000 bits. That model puts its noise on "
        "two-qubit gates and BB84 has none, so the H2 emulator’s 0.20%, which models readout error, is the floor we set the alarm from. "
        "The real Forte job was submitted but couldn’t be read in time. And detector blinding hacked real QKD systems without raising "
        "any errors: the physics was fine, the hardware wasn’t.\n"
        "What failed or is unproven: prices are guesses; the agile-link BB84 is simulated; our key combiner is a teaching version; we "
        "didn’t measure real grid traffic.\n"
        "Close with the line on the slide.")

prs.save(OUT)
for obj in SLIDES:
    obj.save_preview()
print("saved", OUT)
print("previews in", PREVIEW)
for w_ in WARNINGS:
    print("FIT WARNING:", w_)

# ---------- backup PDF: every slide as its preview (GIFs show their first frame) ----------
BACKUP = PITCH / "UT_Intelligence_Pitch_BACKUP.pdf"
pages = [Image.open(PREVIEW / f"slide_{o.n}.png").convert("RGB") for o in SLIDES]
pages[0].save(BACKUP, save_all=True, append_images=pages[1:], resolution=PX)
print("backup PDF", BACKUP)
