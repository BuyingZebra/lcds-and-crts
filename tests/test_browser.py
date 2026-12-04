"""LCDs and CRTs in a real browser: GPU physics, renderer contract, app smoke.

Runs tests/gpu-checks.mjs (the GPU equals each screen's JavaScript model,
every renderer meets the contract, a resize keeps the panel's state, the
Info tab's cell screen follows the DMG-01 panel), then opens the app,
switches through every screen and opens the Info tab.

    python tests/test_browser.py
"""

import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
browser_name = os.environ.get("BROWSER", "chromium")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def gpu_checks(page, base):
    page.goto(base + "/tests/", wait_until="domcontentloaded")
    results = page.evaluate("async () => (await import('/tests/gpu-checks.mjs')).runAll()")
    for r in results:
        print(("ok    " if r["ok"] else "FAIL  ") + r["name"] + ": " + r["detail"])
    return all(r["ok"] for r in results)


def app_smoke(page, base):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "/", wait_until="domcontentloaded")
    page.wait_for_function("window.lcdsAndCrts && window.lcdsAndCrts.renderer.info().width > 0", timeout=30000)
    ids = page.evaluate("[...document.querySelectorAll('[data-family]')].map(b => b.dataset.family)")
    seen = []
    for family in ids:
        page.click(f"[data-family={family}]")
        page.wait_for_timeout(600)
        # The picker shows only when a family has more than one screen.
        buttons = page.locator("#profiles button")
        picker = page.locator("#profiles").is_visible()
        for i in range(buttons.count() if picker else 1):
            if picker:
                buttons.nth(i).click()
                page.wait_for_timeout(600)
            screen = page.evaluate("window.lcdsAndCrts.screen.id")
            controls = page.locator("#device input").count()
            seen.append(f"{screen} ({controls} device controls)")
    # The vector screen refuses an off-palette file, saying why, and takes the good one.
    page.evaluate("window.lcdsAndCrts.selectScreen('dmg-01-stn-vector')")
    page.wait_for_timeout(600)
    page.evaluate("window.lcdsAndCrts.showContent('off-palette')")
    page.wait_for_timeout(300)
    refused = page.evaluate("!document.getElementById('error').hidden && document.getElementById('error').textContent")
    page.evaluate("window.lcdsAndCrts.showContent('card')")   # the archived test card, still loadable
    page.wait_for_timeout(300)
    accepted = page.evaluate("document.getElementById('error').hidden")
    page.evaluate("window.lcdsAndCrts.showContent('character')")
    page.wait_for_timeout(300)
    character = page.evaluate("document.getElementById('error').hidden && window.lcdsAndCrts.content")
    if not refused or "#777777" not in refused or not accepted or character != "character":
        errors.append("vector content switch: refused=%r accepted=%r character=%r" % (refused, accepted, character))
    seen.append("vector card ok, character ok, off-palette refused")
    # The diagnostic report: samples with pass timings after a few seconds on a DMG screen.
    page.wait_for_timeout(4500)
    text = page.evaluate("window.lcdsAndCrts.report()")
    for needle in ["LCDS AND CRTS / DIAGNOSTIC REPORT", "GPU: ", "Sample 1:", "PASSES (avg ms per frame, CPU/GPU): shapes"]:
        if needle not in text:
            errors.append("report is missing " + repr(needle))
    seen.append("report " + str(len(text.splitlines())) + " lines")
    print(text)
    # The Info tab runs the original panel under the defaults, whatever the controls say.
    page.locator("#device input").first.fill("0.9")
    page.locator("#device input").first.dispatch_event("input")
    page.click("#infoButton")
    page.wait_for_timeout(2500)
    facts = page.locator("#facts dt").count()
    cells = page.evaluate("""() => { const c = window.lcdsAndCrts.cells; if (!c) return null;
      const r = c.renderer, i = r.info(); return {cells: i.cells, fps: i.fps, width: i.width, contrast: r.contrast,
      main: window.lcdsAndCrts.renderer.contrast, light: r.lighting}; }""")
    print("cell screen:", cells)
    if not cells or cells["cells"] != [160, 144] or cells["width"] <= 0:
        errors.append("cell screen not running: %r" % (cells,))
    elif abs(cells["contrast"] - 1) > 1e-9 or abs(cells["main"] - 0.9) > 1e-9:
        errors.append("cell screen should keep the default contrast while the main screen is at 0.9: %r" % (cells,))
    page.click("#infoClose")
    print("app: " + ", ".join(seen) + f"; Info lists {facts} facts")
    ok = not errors and facts > 5 and page.locator("#error").is_hidden()
    if errors:
        print("page errors:", errors)
    return ok


with sync_playwright() as p:
    flags = (["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if browser_name == "chromium" else [])
    launch_args = {"headless": True, "args": flags}
    if browser_name == "chromium" and os.environ.get("USE_CHROME") == "1":
        launch_args["channel"] = "chrome"
    if os.environ.get("CHROME_PATH"):
        launch_args["executable_path"] = os.environ["CHROME_PATH"]
    browser = getattr(p, browser_name).launch(**launch_args)
    server, base = serve()
    try:
        page = browser.new_page(viewport={"width": 393, "height": 852})
        passed = gpu_checks(page, base)
        passed = app_smoke(page, base) and passed
    finally:
        server.shutdown()
        browser.close()

sys.exit(0 if passed else 1)
