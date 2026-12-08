import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1400, "height": 850})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.on("console", lambda m: print("console:", m.type, m.text) if m.type == "error" else None)
    pg.goto("http://127.0.0.1:8765/3d.html"); pg.wait_for_timeout(2500)
    pg.screenshot(path=f"{out}/3d-12.png")
    pg.click("[data-view='13']"); pg.wait_for_timeout(700); pg.screenshot(path=f"{out}/3d-mid.png")
    pg.wait_for_timeout(1500); pg.screenshot(path=f"{out}/3d-13.png")
    pg.click("[data-view='iso']"); pg.wait_for_timeout(2200); pg.mouse.move(900, 400); pg.wait_for_timeout(300); pg.screenshot(path=f"{out}/3d-iso.png")
    pg.mouse.move(800, 400); pg.mouse.down(); pg.mouse.move(950, 470, steps=8); pg.mouse.up(); pg.wait_for_timeout(600); pg.screenshot(path=f"{out}/3d-drag.png")
    b.close()
