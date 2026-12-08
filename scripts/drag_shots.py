"""Drag-rotate a 3D step of turn.html, reset it, and scroll on. usage: drag_shots.py <outdir>"""
import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1400, "height": 850})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/turn.html"); pg.wait_for_selector("#loading", state="detached")
    def scroll_to(k):
        y0 = pg.evaluate("scrollY"); y1 = pg.evaluate(f"document.querySelectorAll('.step')[{k}].getBoundingClientRect().top + scrollY - innerHeight * 0.45")
        y = y0
        while y < y1: y = min(y1, y + 170); pg.evaluate(f"window.scrollTo(0, {y})"); pg.wait_for_timeout(40)
        pg.wait_for_timeout(1700)
    active = lambda: pg.evaluate("[...document.querySelectorAll('.step')].findIndex(e => e.classList.contains('is-active'))")
    scroll_to(7); print("step", active(), "hint hidden:", pg.locator(".stagehint").is_hidden())
    pg.mouse.move(900, 420); pg.mouse.down(); pg.mouse.move(1010, 360, steps=10); pg.mouse.up(); pg.wait_for_timeout(300)
    print("reset visible:", pg.locator(".stagehint button").is_visible()); pg.screenshot(path=f"{out}/drag.png")
    pg.click(".stagehint button"); pg.wait_for_timeout(1700); pg.screenshot(path=f"{out}/reset.png")
    pg.mouse.move(900, 420); pg.mouse.down(); pg.mouse.move(980, 500, steps=10); pg.mouse.up()
    scroll_to(8); print("step", active(), "reset visible:", pg.locator(".stagehint button").is_visible()); pg.screenshot(path=f"{out}/next.png")
    scroll_to(11); print("step", active(), "hint hidden:", pg.locator(".stagehint").is_hidden())
    b.close()
