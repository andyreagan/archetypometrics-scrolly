"""Exercise hover, the rotating axis, pickers and the quiz. usage: ... interact.py <outdir>"""
import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1400, "height": 850})
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto("http://127.0.0.1:8765/"); pg.wait_for_selector("#loading", state="detached")
    def step(k): pg.evaluate(f"document.querySelectorAll('.step')[{k}].scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(1800)
    step(4); pg.mouse.move(700, 400); pg.wait_for_timeout(200); pg.screenshot(path=f"{out}/i-matrix.png")
    step(5); pg.click("#snap-best"); pg.wait_for_timeout(1200); print(pg.locator("#overlay text").all_inner_texts()[-1]); pg.screenshot(path=f"{out}/i-pair.png")
    step(6); pg.mouse.move(1259, 510); pg.wait_for_timeout(200); print("tip:", pg.locator("#tooltip").inner_text().replace("\n", " | "))
    step(3); pg.select_option("#trait-select", label="nerd ⇔ jock"); pg.wait_for_timeout(1600); pg.screenshot(path=f"{out}/i-trait.png")
    step(16); pg.select_option("#story-select", index=3); pg.wait_for_timeout(1600); pg.screenshot(path=f"{out}/i-story.png")
    step(17)
    pg.fill("#who", "Andy")
    for k, v in enumerate([-30, -35, -20, 30, 10, -25, 40, -10, 35, -30, -30, 20]):
        pg.locator("#quiz input").nth(k).evaluate(f"e => {{ e.value = {v}; e.dispatchEvent(new Event('input', {{bubbles: true}})); }}")
    pg.wait_for_timeout(300)
    print(pg.locator("#result").inner_text())
    pg.locator("#result").scroll_into_view_if_needed(); pg.wait_for_timeout(500); pg.screenshot(path=f"{out}/i-build.png")
    link = pg.evaluate("(() => { document.getElementById('copy-result'); return null })()")
    b.close()
