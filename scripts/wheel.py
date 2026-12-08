"""Scroll the page the way a reader does and record which scene each step triggers. usage: wheel.py <outdir> [steps to shoot]"""
import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]; want = {int(x) for x in sys.argv[2:]}
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1400, "height": 850})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/"); pg.wait_for_selector("#loading", state="detached")
    seen, total = [], pg.evaluate("document.body.scrollHeight")
    y = 0
    while y < total:
        y += 170; pg.evaluate(f"window.scrollTo(0, {y})"); pg.wait_for_timeout(60)
        k = pg.evaluate("[...document.querySelectorAll('.step')].findIndex(e => e.classList.contains('is-active'))")
        if k >= 0 and (not seen or seen[-1] != k):
            seen.append(k)
            if k in want: pg.wait_for_timeout(1700); pg.screenshot(path=f"{out}/w-{k:02d}.png")
    print("activation order:", seen)
    b.close()
