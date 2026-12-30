"""After npm run build:offline, run python3 scripts/check-m0-offline.py OUT.
Uses a fresh, offline Chromium context. Only rAF timestamps are synthetic.
This checks the production render loop, not GPU throughput.
"""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / 'dist' / 'WildArk.html'
CLOCK = """
const raf = window.requestAnimationFrame.bind(window);
let last, stamp;
window.beginPressure = () => { stamp = performance.now(); window.slow = true; };
window.requestAnimationFrame = callback => raf(now => {
    if (last !== now) {
        last = now;
        stamp = window.slow && stamp != null ? stamp + 100 : now;
    }
    callback(stamp);
});
"""
CANVAS = """() => {
    const c = document.querySelector('#app > canvas');
    return [c.width, c.height, c.clientWidth, c.clientHeight];
}"""


def verify(page, out):
    page.set_default_timeout(240000)
    page.add_init_script(CLOCK)
    page.goto(HTML.as_uri(), wait_until='domcontentloaded')
    page.wait_for_function("() => document.querySelector('#wa-deploy-btn:enabled')")
    print('Offline title ready', flush=True)
    assert page.evaluate('typeof window.waReview') == 'undefined'
    page.locator('#wa-deploy-btn').evaluate('button => button.click()')
    page.wait_for_selector('#wa-title.hidden', state='attached')
    print('Entered world', flush=True)
    arrival=page.locator('.wa-showcase:not([hidden])')
    arrival.wait_for()
    site=arrival.get_attribute('data-region')
    visited=page.evaluate("JSON.parse(localStorage.getItem('wildark.visits.v1')).visitedRegions")
    assert site and visited==[site], (site,visited)
    print('Offline arrival',site,arrival.locator('h1').inner_text(),flush=True)
    page.keyboard.press('Space')
    page.wait_for_selector('.wa-showcase',state='hidden')
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel[open]')
    mode = page.locator('#wa-resolution')
    assert mode.input_value() == 'auto'
    assert page.locator('#wa-pixel-mode').input_value() == 'table'
    # Switch through native to reset any samples collected on the title screen.
    mode.select_option('native')
    page.wait_for_function("() => document.querySelector('#wa-fx-panel output').value.endsWith(' PX')")
    native = page.evaluate(CANVAS)
    assert native == [1024, 576, 1024, 576], native
    print('Native canvas and viewport', native, flush=True)
    mode.select_option('auto')
    page.wait_for_function("() => document.querySelector('#wa-fx-panel output').value.endsWith('1.00×')")
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel', state='hidden')
    # Closing G resets the app clock. Anchor the synthetic sequence *after*
    # this event, even when a real software-rendered frame takes seconds.
    page.evaluate('window.beginPressure()')
    page.wait_for_function("() => document.querySelector('#app > canvas').width < innerWidth")
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel[open]')
    auto = page.evaluate(CANVAS)
    meter = page.locator('#wa-fx-panel output').evaluate('meter => meter.value')
    print('Native', native, 'Auto under simulated pressure', auto, meter, flush=True)
    assert native[2:] == auto[2:]
    assert .75 <= auto[0]/native[0] < 1 and .75 <= auto[1]/native[1] < 1
    assert meter.startswith(f'{auto[0]} × {auto[1]} PX') and meter.endswith('×')
    # Allow the native dropdown arrow its own 20 px after text and padding.
    room = page.locator('#wa-resolution, #wa-pixel-mode').evaluate_all("""items => {
        const ctx = document.createElement('canvas').getContext('2d');
        return items.map(item => {
            const style = getComputedStyle(item);
            ctx.font = style.font;
            return item.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
                - ctx.measureText(item.selectedOptions[0].text).width;
        });
    }""")
    print('Select text clearance in px', room, flush=True)
    page.screenshot(path=out/'graphics.png')
    assert len(room) == 2 and min(room) >= 20, room
    page.evaluate('window.slow = false')
    page.keyboard.press('g')
    page.wait_for_selector('#wa-fx-panel', state='hidden')
    page.keyboard.press('o')
    page.wait_for_selector('.wa-atlas')
    assert page.locator('.wa-atlas-replays [data-replay]:enabled').count()==1
    assert page.locator('.wa-atlas [data-pin^="sector-"]').count() == 7
    page.screenshot(path=out/'map.png')
    page.locator('.wa-atlas [data-pin="sector-whitecove"] > text').click()
    page.wait_for_selector('.wa-atlas', state='hidden')
    page.wait_for_selector('.wa-field-pin')
    marker = page.locator('.wa-field-pin').inner_text()
    assert '白汀湾旧城聚落' in marker
    page.screenshot(path=out/'waypoint.png')
    print('Seven regions, waypoint', marker, flush=True)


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
