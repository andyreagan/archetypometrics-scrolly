import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 390, "height": 780})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/#for=Andy&k=12&r=-30.-35.-20.30.10.-25.40.-10.35.-30.-30.x")
    pg.wait_for_selector("#loading", state="detached"); pg.wait_for_timeout(2500)
    print(pg.locator("#result h3").inner_text(), "| name:", pg.input_value("#who"))
    pg.screenshot(path=f"{out}/hash.png")
    pg.evaluate("window.scrollTo(0, document.querySelectorAll('.step')[4].getBoundingClientRect().top + scrollY - innerHeight * 0.62)"); pg.wait_for_timeout(2000)
    pg.screenshot(path=f"{out}/m-matrix.png")
    b.close()
