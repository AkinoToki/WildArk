"""Offline browser acceptance for the building workshop. Uses a new, isolated profile."""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = root / '.review/studio'
album.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 720, 'height': 480}, offline=True,
                                  locale='zh-CN', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(150000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda e: errors.append(e.text[:400]) if e.type == 'error' else None)
    page.on('request', lambda req: errors.append(req.url[:200])
            if req.url.startswith(('https:', 'http:')) else None)
    page.add_init_script("""localStorage.setItem('wildark.graphics.v1',
        JSON.stringify({pointer:'free',high:false,clouds:false,fps:30}));""")

    def click(action):
        print(action, flush=True)
        page.locator(f'[data-st="{action}"]').click()

    def capture(name):
        page.wait_for_timeout(350)
        page.screenshot(path=album / (name + '.png'))
        print(name, flush=True)
        assert not errors, errors

    def enter():
        print('Entering 07', flush=True)
        page.locator('#wa-recovery-btn:enabled').evaluate('button => button.click()')
        print('Opening field kit', flush=True)
        for _ in range(24):
            page.wait_for_timeout(600)
            page.keyboard.press('i')
            page.wait_for_timeout(600)
            if page.locator('.wa-fielddesk').is_visible():
                break
        # Leave the continuously rendered outdoor construction mode before resizing.
        page.locator('.wa-fielddesk [data-mode="studio"]').evaluate('button => button.click()')
        page.set_viewport_size({'width': 1160, 'height': 750})
        page.locator('.wa-studio .st-model canvas').wait_for(state='visible')

    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    enter()
    capture('catalogue')
    click('compare')
    assert page.locator('.st-compare button').count() == 6
    assert page.locator('.wa-fielddesk').get_attribute('data-view') == 'studio'
    capture('choices')
    click('dismiss')
    click('kind:gallery')
    click('curve')
    page.locator('canvas[data-path]').scroll_into_view_if_needed()
    path = page.locator('canvas[data-path]').bounding_box()
    x, y = path['x'] + path['width'] / 2, path['y'] + path['height'] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y - 22, steps=3)
    page.mouse.up()
    capture('gallery')
    click('share')
    design = json.loads(page.locator('.st-modal textarea').input_value())['design']
    assert design['smooth'] and design['path'][2] < 0
    click('dismiss')
    click('kind:cabin')
    click('floors:2')
    click('study')
    click('room')
    click('level:1')
    capture('upstairs')
    click('clear')
    click('item:bed')
    page.keyboard.press('r')
    click('drop')
    click('undo')
    click('redo')
    click('back')
    click('share')
    assert '"bed"' in page.locator('.st-modal textarea').input_value()
    click('import')
    click('site')
    assert not page.locator('.st-model canvas').is_visible()
    assert '地基可用' in page.locator('.st-site-info').inner_text()
    capture('site')
    click('build')
    capture('welcome')
    page.keyboard.down('a')
    page.wait_for_timeout(600)
    page.keyboard.up('a')
    click('room')
    click('level:1')
    assert '1 / 24' in page.locator('.st-scroll small').inner_text()
    click('item:plant')
    click('drop')
    page.set_viewport_size({'width': 390, 'height': 844})
    capture('phone')
    page.set_viewport_size({'width': 720, 'height': 480})
    page.get_by_role('button', name='完成布置', exact=True).click()
    click('leave')
    capture('outdoors')
    page.reload(wait_until='domcontentloaded')
    enter()
    click('houses')
    click('visit:1')
    click('level:1')
    capture('restored')
    click('room')
    assert '2 / 24' in page.locator('.st-scroll small').inner_text()
    assert not errors, errors
    print('PASS', flush=True)
    browser.close()
