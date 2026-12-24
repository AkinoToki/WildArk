"""Run after vite-node scripts/studio-garden-demos.ts. Pass --life after the HTML path to check seating and storage."""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = root / '.review/garden'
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
        page.set_viewport_size({'width': 1280, 'height': 800})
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

    if '--life' in sys.argv:
        album = root / '.review/living'
        album.mkdir(parents=True, exist_ok=True)
        restore('Life')
        click('site')
        print(page.locator('.st-site-info').inner_text())
        click('build')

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

        page.keyboard.press('f')
        cue.filter(has_text='出门').wait_for(timeout=220000)
        print('entry',cue.inner_text())

        assert not page.locator('.wa-fielddesk').is_visible()
        print(move([['A', 6], ['', 3]]))
        print('life',cue.inner_text())
        capture('choice')
        for _ in range(5):
            if '坐下' in cue.inner_text(): break
            page.keyboard.press('ArrowRight')
            print(move([['',2]]),cue.inner_text())
        assert '坐下' in cue.inner_text()
        page.keyboard.press('f')
        title = cue.locator(':scope > :first-child')
        title.filter(has_text='起身').wait_for()
        capture('seated')
        page.keyboard.press('f')
        print(move([['',2]]),cue.inner_text())
        title.filter(has_text='坐下 · 靠背椅').wait_for()
        capture('stood')
        for _ in range(5):
            if '打开餐边柜' in cue.inner_text(): break
            page.keyboard.press('ArrowRight')
            print(move([['',2]]),cue.inner_text())
        assert '打开餐边柜' in cue.inner_text()
        page.keyboard.press('f')
        cue.filter(has_text='柜中').wait_for()
        page.keyboard.press('f')
        cue.filter(has_text='柜中 1').wait_for()
        capture('locker')
        page.keyboard.press('Shift+f')
        cue.filter(has_text='柜中 0').wait_for()
        assert not errors,errors
        print('PASS',flush=True)
        browser.close()
        sys.exit(0)

    click('plan')
    tool('sky')
    capture('plan')
    tool('fill')
    tool('void')

    def point(x,z):
        svg=page.locator('.st-plan svg')
        p=svg.evaluate('(el,[x,z])=>{const p=new DOMPoint(x,z).matrixTransform(el.getScreenCTM());return [p.x,p.y]}',[x,z])
        page.mouse.click(*p)

    point(-2.75,-.25)
    point(-.75,1.25)
    tool('extend2')
    tool('undo')
    tool('apply')
    capture('new-upper')
    click('decor:art1')
    click('decor:next')
    click('decor:curtain2')
    click('decor:frame3')
    click('decor:rug2')
    click('level:0')
    click('decor:curtain1')
    click('decor:art2')
    click('decor:rug1')
    click('lighting:1')
    capture('lower')
    click('back')
    capture('building')
    click('share')
    plan=json.loads(page.locator('.wa-studio textarea').input_value())['design']
    assert plan['upperOutline'][0]['z']==1.75 and plan['balcony']==1.5
    assert plan['atrium']=={'x':-1.75,'z':.5,'w':2,'d':1.5}
    assert plan['decor']['upper']['art']==1 and plan['decor']['lower']['curtain']==1
    click('import')
    click('study')
    restore('sky')
    click('room')
    click('level:1')
    capture('sky')
    click('top')
    capture('overlook')
    click('level:0')
    capture('parlor')
    click('back')
    click('site')
    print(page.locator('.st-site-info').inner_text())
    assert '地基可用' in page.locator('.st-site-info').inner_text()
    click('build')
    capture('visit')
    click('level:1')
    capture('landing')
    page.keyboard.down('s')
    page.wait_for_timeout(1550)
    page.keyboard.up('s')
    capture('walk')
    print('PASS',flush=True)
    browser.close()
