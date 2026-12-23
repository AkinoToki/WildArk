"""Build a duplex offline, test stair clearance, ascend, edit the current floor and descend."""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = root / '.review/stairs'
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
        JSON.stringify({pointer:'free',high:false,clouds:false,fps:60}));""")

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
        page.set_viewport_size({'width': 860, 'height': 570})
        page.locator('.wa-studio .st-model canvas').wait_for(state='visible')

    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    enter()
    click('floors:2')
    click('study')
    click('room')
    capture('ground-plan')
    click('level:1')
    capture('upper-plan')
    click('clear')
    click('item:chair')
    for _ in range(4):
        page.keyboard.press('ArrowUp')
    assert page.locator('[data-st="drop"]').is_disabled()
    assert '楼梯' in page.locator('.st-bottom').inner_text()
    capture('blocked')
    click('cancel')
    click('undo')
    click('back')
    click('site')
    print(page.locator('.st-site-info').inner_text())
    click('build')
    page.locator('[data-st="leave"]').evaluate('b=>b.click()')
    cue = page.locator('.wa-field-cue')

    # Advance controls by rendered frames, even on a software WebGL renderer.
    def move(steps):
        return page.evaluate("""async steps=>{
          const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:'Key'+code,key:code.toLowerCase(),bubbles:true}));
          const f=()=>new Promise(res=>requestAnimationFrame(res));
          let last=await f(), trace=[];
          for(const [keys,n] of steps){
            for(const k of keys)key(k,true);
            for(let i=0;i<n;i++){
              const ts=await f();trace.push(Math.round(ts-last));last=ts
            }
            for(const k of keys)key(k,false);
          }
          return trace;
        }""",steps)

    def pos():
        page.keyboard.press('o')
        loc = page.locator('.wa-atlas > g[pointer-events="none"]')
        loc.wait_for(state='visible')
        point = loc.get_attribute('transform')[10:-1].split()
        x, z = [float(a) / 3 - 50 for a in point]
        print('map', x, z, flush=True)
        page.keyboard.press('Escape')
        return x, z

    print(move([['AS', 8], ['A', 6], ['', 2]]))
    for _ in range(6):
        if cue.is_visible() and '进入' in cue.inner_text():
            break
        x, z = pos()
        dx, dz = 48.62 - x, 3.5 - z
        if abs(dx) > abs(dz):
            key, dist = ('A' if dx < 0 else 'D'), abs(dx)
        else:
            key, dist = ('W' if dz < 0 else 'S'), abs(dz)
        print('adjust', key, move([[key, max(1, round(dist / .37))], ['', 3]]))
    print('prompt',cue.is_visible(),cue.inner_text())
    assert cue.is_visible() and '进入' in cue.inner_text()
    page.mouse.move(775,290)
    page.mouse.down(button='right')
    page.mouse.move(120,290)
    page.mouse.up(button='right')
    capture('gate')
    page.keyboard.press('f')
    cue.filter(has_text='出门').wait_for(timeout=220000)
    print('entry',cue.inner_text())
    capture('inside')
    assert not page.locator('.wa-fielddesk').is_visible()
    print(move([['D', 9], ['', 4]]))
    print('base:',cue.inner_text())
    capture('base')
    assert '上楼' in cue.inner_text()
    page.keyboard.press('f')
    cue.filter(has_text='下楼 · 二层').wait_for(timeout=300000)
    capture('upstairs')
    assert not page.locator('.wa-fielddesk').is_visible()
    page.keyboard.press('i')
    page.locator('[data-st="level:1"][aria-pressed="true"]').wait_for()
    capture('editing')
    count = int(page.locator('.st-scroll small').inner_text().split('/')[0])
    click('item:plant')
    click('drop')
    capture('furnished')
    assert int(page.locator('.st-scroll small').inner_text().split('/')[0]) == count + 1
    page.get_by_role('button', name='完成布置', exact=True).click()
    click('leave')
    page.locator('.wa-fielddesk').wait_for(state='hidden')
    # Wait for gameplay to resume before using the cue from the previous frame.
    print('resumed', move([['', 4]]), cue.inner_text())
    cue.filter(has_text='下楼 · 二层').wait_for(timeout=90000)
    page.keyboard.press('f')
    for _ in range(18):
        print('descent', move([['', 6]]), cue.inner_text())
        if '上楼 · 一层' in cue.inner_text():
            break
    if '上楼 · 一层' not in cue.inner_text():
        capture('descent-check')
    cue.filter(has_text='上楼 · 一层').wait_for(timeout=180000)
    capture('downstairs')
    assert not page.locator('.wa-fielddesk').is_visible()
    print('PASS', flush=True)
    browser.close()
