"""Screenshot the three product tools for the deck's product slide.

Writes assets/product_planner.png, assets/product_agile_link.png and assets/product_monitor.png.
Every image is the real tool: Grid Planner and Link Monitor are the demo/ pages driven by a headless
browser; Agile Link is agile_link.py's actual output for scenarios 2-4, drawn in a console window.

Run:  pip install playwright kyber-py==1.2.0 pillow && python -m playwright install chromium
      python capture_product.py
make_pitch.py only reads the PNGs, so this needs re-running only when a tool changes.
"""
import html
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent
DEMO = ASSETS.parent / "demo"
TMP = Path(tempfile.mkdtemp())


def crop(src, box, out):
    Image.open(src).crop(box).save(out)


def agile_link_page():
    out = "".join(subprocess.run([sys.executable, "agile_link.py", "--scenario", str(n)], cwd=DEMO,
                                 capture_output=True, text=True, check=True).stdout for n in (2, 3, 4)).rstrip("\n")

    def color(line):
        e = html.escape(line)
        if "=> SECURE" in line:
            return f'<b style="color:#00703C">{e}</b>'
        if "=> DEGRADED" in line:
            return f'<b style="color:#B50909">{e}</b>'
        return f"<b>{e}</b>" if line.startswith("[") else e

    body = "\n".join(color(l) for l in out.splitlines())
    page = TMP / "agile_link.html"
    page.write_text(f"""<!doctype html><meta charset=utf-8><style>
body{{margin:0;background:#fff;font-family:Arial,sans-serif}}
.win{{width:1060px;border:1px solid #8a8f94}}
.bar{{background:#f3f3f3;border-bottom:1px solid #d0d0d0;padding:9px 14px;font-size:15px;color:#1b1b1b}}
pre{{margin:0;padding:18px 22px 22px;color:#0037DA;font:16.5px/1.42 'DejaVu Sans Mono','Liberation Mono',monospace}}
</style><div class=win><div class=bar>UT Intelligence - Agile Link</div><pre><b>  UT INTELLIGENCE  |  AGILE LINK</b>
  Every key rests on at least two independent locks. When one fails, the link moves to the others.

{body}</pre></div>""", encoding="utf-8")
    return page


with sync_playwright() as p:
    b = p.chromium.launch()
    # Grid Planner, stress test: lattice math falls, every link moves laterally
    pg = b.new_page(viewport={"width": 1440, "height": 1400}, device_scale_factor=1.5)
    pg.goto((DEMO / "grid_planner.html").as_uri()); pg.wait_for_timeout(800)
    pg.click('button[data-mode="stress"]'); pg.wait_for_timeout(900)
    pg.screenshot(path=TMP / "planner.png")
    crop(TMP / "planner.png", (174, 363, 1980, 1452), ASSETS / "product_planner.png")
    # Link Monitor, someone taps the fiber
    pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5)
    pg.goto((DEMO / "bb84_alarm_demo.html").as_uri()); pg.wait_for_timeout(1500)
    pg.click('button[data-story="tap"]'); pg.wait_for_timeout(4000)
    pg.screenshot(path=TMP / "monitor.png")
    crop(TMP / "monitor.png", (178, 59, 1982, 1220), ASSETS / "product_monitor.png")
    # Agile Link, real output
    pg = b.new_page(viewport={"width": 1062, "height": 800}, device_scale_factor=2)
    pg.goto(agile_link_page().as_uri())
    pg.locator(".win").screenshot(path=ASSETS / "product_agile_link.png")
    b.close()
print("wrote", *(ASSETS / f"product_{n}.png" for n in ("planner", "agile_link", "monitor")))
