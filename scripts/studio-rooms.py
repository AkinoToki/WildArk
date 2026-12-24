"""Run after npx vite-node scripts/studio-light-demos.ts. Use --editor-only to omit the live walk."""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = root / '.review/rooms'
album.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 540, 'height': 360}, offline=True,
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
        page.set_viewport_size({'width': 1120, 'height': 720})
        page.locator('.wa-studio .st-model canvas').wait_for(state='visible')

    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    enter()
    def tool(name):
        print('plan',name,flush=True)
        page.locator(f'[data-fp="{name}"]').first.click()

    def restore(label):
        click('share')
        page.locator('.wa-studio textarea').fill((root/'.review'/(label+'-blueprint.json')).read_text())
        click('import')

    click('plan')
    tool('suite')
    tool('apply')
    click('lighting:1')
    for zone,wall,floor in [(0,0,1),(1,2,2),(2,1,3)]:
        click(f'zone:{zone}')
        click(f'wallStyle:{wall}')
        click(f'floorStyle:{floor}')
    capture('zones')
    click('top')
    capture('zones-top')
    click('back')
    click('share')
    exported=json.loads(page.locator('.wa-studio textarea').input_value())
    assert len(exported['design']['roomStyles'])==3
    click('import')
    click('floors:2')
    assert page.locator('[data-st="floors:1"]').get_attribute('aria-pressed')=='true'
    click('plan')
    tool('duplex')
    tool('level')
    page.wait_for_timeout(2000)
    capture('loft-plan')
    tool('apply')
    click('back')
    click('study')
    click('plan')
    tool('bay')
    tool('apply')
    click('level:1')
    capture('bay-upper')
    click('back')
    capture('bay')
    restore('Hearth')
    click('room')
    click('lighting:0')
    click('toggle:8')
    click('toggle:9')
    capture('unlit')
    click('toggle:9')
    click('toggle:8')
    click('lighting:2')
    click('toggle:10')
    assert '停止唱片机' in page.locator('.st-switches').inner_text()
    click('toggle:10')
    page.locator('.wa-studio .st-scroll').first.evaluate('el=>el.scrollTop=0')
    capture('hearth')
    click('level:1')
    capture('bedroom')
    click('back')
    click('share')
    exported=json.loads(page.locator('.wa-studio textarea').input_value())
    assert [f['on'] for f in exported['items'][-3:]]==[True,True,False]
    click('import')
    click('site')
    print(page.locator('.st-site-info').inner_text())
    click('build')
    capture('walk')
    if '--editor-only' in sys.argv:
        assert not errors, errors
        print('PASS · workshop', flush=True)
        browser.close()
        sys.exit(0)
    page.set_viewport_size({'width': 650, 'height': 430})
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
    page.mouse.move(648,210)
    page.mouse.down(button='right')
    page.mouse.move(0,210)
    page.mouse.up(button='right')
    capture('gate')
    page.keyboard.press('f')
    cue.filter(has_text='出门').wait_for(timeout=220000)
    print('entry',cue.inner_text())
    capture('inside')
    assert not page.locator('.wa-fielddesk').is_visible()
    print(move([['A', 6], ['', 3]]))
    print('appliance',cue.inner_text())
    assert '关闭阅读灯' in cue.inner_text()
    page.keyboard.press('f')
    cue.filter(has_text='点亮阅读灯').wait_for()
    capture('lamp-off')
    page.keyboard.press('f')
    cue.filter(has_text='关闭阅读灯').wait_for()
    capture('lamp-on')
    assert not errors,errors
    print('PASS',flush=True)
    browser.close()
