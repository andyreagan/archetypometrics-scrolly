"""Scroll turn.html and capture the 3D steps, including a frame mid-turn. usage: turn_shots.py <outdir>"""
import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1400, "height": 850})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/turn.html"); pg.wait_for_selector("#loading", state="detached")
    seen, y, total = [], 0, pg.evaluate("document.body.scrollHeight")
    while y < total:
        y += 170; pg.evaluate(f"window.scrollTo(0, {y})"); pg.wait_for_timeout(60)
        k = pg.evaluate("[...document.querySelectorAll('.step')].findIndex(e => e.classList.contains('is-active'))")
        if k >= 0 and (not seen or seen[-1] != k):
            seen.append(k)
            if k in (7, 8, 9):
                pg.wait_for_timeout(450); pg.screenshot(path=f"{out}/t-{k:02d}-mid.png")
            if k in (6, 7, 8, 9, 10):
                pg.wait_for_timeout(1700); pg.screenshot(path=f"{out}/t-{k:02d}.png")
    print("activation order:", seen)
    b.close()
