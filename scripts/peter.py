import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1300, "height": 950})
    pg.goto(sys.argv[1]); pg.wait_for_timeout(2500)
    pg.screenshot(path=sys.argv[2], full_page=len(sys.argv) > 3)
    b.close()
