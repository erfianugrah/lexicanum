"""The site's vim keys (src/components/house/Keys.astro), pressed in a real browser on a built site.

    bun run build && python3 -m http.server 23162 -d dist &
    uv run -q --with playwright python scripts/ci/keys.py http://127.0.0.1:23162 [chromium]

Exit 0 = all checks pass. Name the browser on a NixOS host (/run/current-system/sw/bin/chromium).
"""

import sys

from playwright.sync_api import sync_playwright

URL = sys.argv[1].rstrip("/")
DOC = "/reference/composer-gitops-compose-manager/"
failures = 0


def check(ok: bool, what: str) -> None:
    global failures
    failures += not ok
    print("PASS" if ok else "FAIL", what)


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"], **({"executable_path": sys.argv[2]} if len(sys.argv) > 2 else {}))
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    pg = ctx.new_page()
    pg.goto(URL + DOC, wait_until="networkidle")
    top = lambda: pg.evaluate("scrollY")
    inside = lambda part: pg.evaluate(f"!!document.activeElement.closest({part!r})")
    side, toc, listing = "nav.sidebar", ".right-sidebar", pg.locator("dialog.house-keys")

    def press(*keys: str) -> None:
        for k in keys:
            pg.keyboard.press(k)
        pg.wait_for_timeout(120)

    press("j", "j")
    check(top() > 100, "j scrolls the article")
    press("k", "k")
    check(top() == 0, "k scrolls back")
    press("Shift+G")
    end = pg.evaluate("document.documentElement.scrollHeight - innerHeight")
    check(abs(top() - end) < 3, "G goes to the end")
    press("g", "g")
    check(top() == 0, "gg goes to the top")

    press("h")
    check(inside(side), "h goes into the side bar")
    check(pg.evaluate("document.activeElement.getAttribute('aria-current')") == "page", "on the entry of this page")
    before = pg.evaluate("document.activeElement.textContent")
    press("j")
    check(inside(side) and pg.evaluate("document.activeElement.textContent") != before, "j goes to the next entry")
    press("l", "l")
    check(inside(toc), "l l goes to the list of headings")
    press("h", "j")
    check(top() > 0 and not inside(toc), "back in the article, j scrolls again")

    press("?")
    check(listing.count() == 1 and "next, previous row" in listing.inner_text(), "? lists the keys")
    press("Escape")
    listing.wait_for(state="detached", timeout=5_000)
    pg.locator("[data-keys-button]").first.click()
    check(listing.count() == 1, "so does the button")
    press("Escape")
    listing.wait_for(state="detached", timeout=5_000)

    pg.locator("button[data-open-modal]:not([disabled])").wait_for()
    press("/")
    field = pg.locator("dialog[open] input").first
    field.wait_for(timeout=10_000)
    here = top()
    field.press_sequentially("jgG?")
    check(field.input_value() == "jgG?" and top() == here and listing.count() == 0, "/ opens the search, whose field keeps its letters")
    press("Escape")
    press("Escape")
    pg.locator("dialog[open]").wait_for(state="detached", timeout=5_000)

    press("g", "h")
    pg.wait_for_url(URL + "/", timeout=5_000)
    check(True, "g h goes home")

    phone = b.new_context(viewport={"width": 390, "height": 800}, has_touch=True, is_mobile=True).new_page()
    phone.goto(URL + DOC, wait_until="networkidle")
    check(phone.locator("[data-keys-button]:visible").count() == 0, "no button on a phone")
    if len(sys.argv) > 3:
        pg.goto(URL + DOC, wait_until="networkidle")
        pg.screenshot(path=sys.argv[3])
    b.close()

print(f"{failures} failed")
sys.exit(1 if failures else 0)
