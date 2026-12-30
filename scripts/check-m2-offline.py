"""Check the production single file in a fresh, network-disabled browser."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

HTML = Path(__file__).resolve().parents[1]/'dist'/'WildArk.html'

def verify(page, out):
    page.set_default_timeout(150000)
    page.goto(HTML.as_uri(), wait_until='domcontentloaded')
    page.wait_for_selector('#wa-wire-btn:enabled')
    assert page.evaluate('typeof window.waReview')=='undefined'
    page.screenshot(path=out/'title.png')
    page.locator('#wa-wire-btn').click()
    page.wait_for_selector('#wa-title.hidden',state='attached')
    arrival=page.locator('.wa-showcase:not([hidden])')
    arrival.wait_for()
    assert arrival.get_attribute('data-region')=='outpost07'
    print('07 first arrival',arrival.locator('h1').inner_text(),flush=True)
    page.keyboard.press('Space')
    page.wait_for_selector('.wa-showcase',state='hidden')
    page.wait_for_selector('.wa-wire:not([hidden])')
    print('Protocol hub',page.locator('.wa-wire').inner_text(),flush=True)
    assert page.evaluate('!!document.pointerLockElement')
    page.keyboard.press('e')
    page.wait_for_selector('.wa-wire.pulling:not([hidden])')
    page.keyboard.press('e')
    page.wait_for_function("""() => document.querySelector('[data-wire=action]').textContent==='立配电桩'""")
    page.keyboard.down('w')
    page.keyboard.down('Shift')
    page.wait_for_function("""() => parseFloat(document.querySelector('[data-wire=length]').textContent)>9""")
    page.keyboard.up('w')
    page.keyboard.up('Shift')
    page.wait_for_selector('.wa-wire.pulling:not(.blocked)')
    hud=page.locator('.wa-wire').bounding_box()
    assert hud and hud['y']+hud['height']<page.viewport_size['height']*.4,hud
    print('Compact HUD',hud,flush=True)
    page.screenshot(path=out/'pixel-pylon.png')
    page.mouse.down()
    page.mouse.up()
    page.wait_for_function("""() => document.querySelector('[data-wire=supply]').textContent.includes('7')""")
    print('Sub-pylon deployed',page.locator('.wa-wire').inner_text(),flush=True)
    page.keyboard.press('Escape')
    page.wait_for_selector('.wa-wire.pulling:not([hidden])',state='hidden')
    print('Pointer lock and cancellation passed',flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('out', type=Path)
    out = parser.parse_args().out
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=[
            '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
            '--disable-gpu-watchdog'])
        try:
            page = browser.new_page(offline=True, viewport={'width':1024,'height':576}, locale='zh-CN')
            errors, requests = [], []
            def report(error):
                errors.append(str(error))
                print('Browser error', error, flush=True)
            page.on('pageerror', report)
            page.on('console', lambda m: report(m.text) if m.type == 'error' else None)
            page.on('request', lambda r: requests.append(r.url[:160]) if r.url.startswith('http') else None)
            verify(page, out)
            print('HTTP(S)', requests, 'Errors', errors)
            assert not requests and not errors
        finally:
            browser.close()


if __name__ == '__main__':
    main()
