"""Screenshot every step. usage: uv run --with playwright python scripts/shots.py <outdir> <width> <height> [steps...]"""
import sys
from playwright.sync_api import sync_playwright
out, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
want = [int(x) for x in sys.argv[4:]]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg.on("console", lambda m: print("console:", m.type, m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/")
    pg.wait_for_selector("#loading", state="detached")
    n = pg.locator(".step").count()
    for k in (want or range(n)):
        if w < 900:
            pg.evaluate(f"window.scrollTo(0, document.querySelectorAll('.step')[{k}].getBoundingClientRect().top + scrollY - innerHeight * 0.62)")
        else:
            pg.evaluate(f"document.querySelectorAll('.step')[{k}].scrollIntoView({{block:'center'}})")
        pg.wait_for_timeout(1900)
        pg.screenshot(path=f"{out}/{w}-{k:02d}.png")
    b.close()
