"""Enter M3 from the production file in a network-disabled browser."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

HTML = Path(__file__).resolve().parents[1]/'dist'/'WildArk.html'

def verify(page, out):
    page.set_default_timeout(150000)
    page.goto(HTML.as_uri(), wait_until='domcontentloaded')
    page.wait_for_selector('#wa-village-select:enabled')
    assert page.evaluate('typeof window.waReview')=='undefined'
    menu=page.locator('#wa-village-select')
    assert menu.locator('option:enabled').count()==4
    page.screenshot(path=out/'title.png')
    menu.select_option('maplevale')
    page.wait_for_selector('#wa-title.hidden',state='attached')
    arrival=page.locator('.wa-showcase:not([hidden])')
    arrival.wait_for()
    assert arrival.get_attribute('data-region')=='maplevale'
    print('First arrival',arrival.locator('h1').inner_text(),flush=True)
    page.keyboard.press('Space')
    page.wait_for_selector('.wa-showcase',state='hidden')
    def frames(n):
        page.evaluate('''n=>new Promise(ok=>{
          function tick(){if(n--<=0)ok();else requestAnimationFrame(tick)}
          requestAnimationFrame(tick)
        })''',n)
    frames(9)
    page.screenshot(path=out/'farm-pixel.png')
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel[open]')
    style=page.locator('#wa-pixel-mode')
    assert style.input_value()=='table'
    style.select_option('off')
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel',state='hidden')
    frames(6)
    page.screenshot(path=out/'farm-original.png')
    print('Maplevale pixel and original modes passed',flush=True)
    assert page.evaluate("JSON.parse(localStorage.getItem('wildark.visits.v1')).visitedRegions")==['maplevale']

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
