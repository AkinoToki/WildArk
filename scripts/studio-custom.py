"""Offline integration check for R15 exterior editing and optional R16 --diagonal round trip."""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = root / '.review/custom'
album.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 540, 'height': 360}, offline=True,
                                  locale='zh-CN', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(185000)
    page.on('pageerror', lambda e: (print(e), errors.append(str(e))))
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

    # In software GL, draw only the workshop viewport. Leave its frames and controls intact.
    page.add_init_script('''{
      const gl = WebGL2RenderingContext.prototype;
      for(const method of ['drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced']){
        const original=gl[method];
        gl[method]=function(...args){
          if(this.canvas.closest?.('.st-model'))return original.apply(this,args);
        }
      }
    }''')
    handbook='--handbook' in sys.argv
    if handbook:
        fixture=(root/'.review/Rain-demo.json').read_text()
        page.add_init_script("""{
          const sample=FIXTURE;
          const k='wildark.recovery.v1.';
          localStorage.setItem(k+'slot0',JSON.stringify({checksum:sample.checksum,snapshot:sample.snapshot}));
          localStorage.setItem(k+'meta',JSON.stringify({activeSlot:0,revision:sample.snapshot.header.revision,schemaVersion:1,tabId:'guide21'}));
        }""".replace('FIXTURE',fixture))
    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    enter()
    def tool(name):
        print('plan',name,flush=True)
        page.locator(f'[data-fp="{name}"]').first.click()

    def point(x,z):
        svg=page.locator('.st-plan svg')
        p=svg.evaluate('(el,[x,z])=>{const p=new DOMPoint(x,z).matrixTransform(el.getScreenCTM());return [p.x,p.y]}',[x,z])
        page.mouse.click(*p)
        print(x,z,page.locator('.st-plan .st-bottom small').inner_text())

    if '--craft' in sys.argv or handbook:
        album = root / ('.review/handbook' if handbook else '.review/craft')
        album.mkdir(parents=True, exist_ok=True)
        click('room')
        click('make')
        assert page.locator('[data-st="craft:hutch"]').is_disabled()
        capture('01-locked')
        if handbook:
            click('make:locked')
            assert page.locator('.st-project').count()==2
            click('make:basic')
            assert page.locator('.st-basic button').count()==12
            assert page.locator('.st-basic button').evaluate_all("""nodes=>nodes.every(e=>
                e.querySelector('b').getBoundingClientRect().top>=e.querySelector('img').getBoundingClientRect().bottom &&
                e.scrollWidth<=e.clientWidth+1 && e.querySelector('b').scrollWidth<=e.clientWidth)""")
            capture('02-basic')
            click('make:ready')
            assert page.locator('.st-project').count()==1
            assert '自动取柜' in page.locator('.st-project').inner_text()
        for key in ['bench','console','hutch']:
            click('craft:'+key)
            assert page.locator('[data-st="placeCraft:'+key+'"]').is_enabled()
        capture('03-made' if handbook else '02-made')
        if handbook:
            h=page.evaluate("""() => {
              const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
              return JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead;
            }""")
            print(h['crafted'],h['locker'],h['cargo'])
            assert h['crafted']=={'bench':1,'console':1,'hutch':1}
            assert h['locker']=={'grain':2} and h['cargo']['seed']==5
        click('placeCraft:bench')
        click('drop')
        capture('03-bench')
        click('back')
        click('share')
        design=json.loads(page.locator('.wa-studio textarea').input_value())
        assert sum(f['kind']=='bench' for f in design['items'])==1
        print('PASS crafted, unlocked, placed and exported')
        browser.close()
        sys.exit(0)

    if '--sky' in sys.argv:
        album = root / '.review/sky'
        album.mkdir(parents=True, exist_ok=True)
        src = (root / '.review/Details-blueprint.json').read_text()
        click('share')
        page.locator('.wa-studio textarea').fill(src)
        click('import')
        click('room')
        click('fine')
        click('fine:light')
        for i, name in enumerate(['01-day', '02-dusk', '03-night']):
            click('sky:'+str(i))
            capture(name)
        click('back')
        click('share')
        assert json.loads(page.locator('.wa-studio textarea').input_value()) == json.loads(src)
        print('PASS same design after daylight preview')
        browser.close()
        sys.exit(0)

    if '--details' in sys.argv:
        album = root / '.review/details'
        album.mkdir(parents=True, exist_ok=True)
        src = (root / '.review/Haven-blueprint.json').read_text()
        def tap(x,z):
            svg=page.locator('.st-fine-map')
            p=svg.evaluate('(el,[x,z])=>{const p=new DOMPoint(x,z).matrixTransform(el.getScreenCTM());return [p.x,p.y]}',[x,z])
            page.mouse.click(*p)
            print(x,z,page.locator('.st-bottom small').first.inner_text())
        click('share')
        page.locator('.wa-studio textarea').fill(src)
        click('import')
        click('room')
        click('fine')
        page.set_default_timeout(18000)
        click('fine:host1')
        click('fine:newcup')
        # The initial isometric camera is deterministic at 1280 x 800.
        page.mouse.click(298, 504)
        assert page.locator('.st-fine-map [data-st^="fine:obj"]').count()==1
        click('undo')
        assert page.locator('.st-fine-map [data-st^="fine:obj"]').count()==0
        print('3D tea table and undo verified')
        click('fine:newbooks')
        tap(-.39,.08)
        click('fine:newcup')
        tap(-.145,.08)
        assert page.locator('.st-fine-map [data-st^="fine:obj"]').count()==1
        tap(.02,.12)
        click('fine:newlantern')
        tap(.42,-.17)
        capture('01-table')
        click('fine:host4')
        click('fine:newfern')
        tap(-.35,0)
        click('fine:newcrystal')
        tap(.32,0)
        click('fine:wall')
        click('fine:motifdial')
        tap(-1.7,-4)
        click('fine:motifview')
        tap(3,0)
        click('fine:motifsconce')
        tap(-2.25,0)
        click('fine:up')
        capture('02-wall')
        click('fine:light')
        click('lighting:2')
        click('fine:lamp0')
        click('fine:power0')
        click('fine:lamp3')
        click('fine:power0')
        capture('03-off')
        click('fine:tone2')
        click('fine:range3')
        click('fine:power3')
        click('fine:lamp0')
        click('fine:tone0')
        click('fine:range3')
        click('fine:power3')
        capture('04-on')
        page.get_by_role('button',name='返回布置',exact=True).click()
        click('zone:0')
        capture('05-life')
        assert '舒适座席' in page.locator('.st-scroll').inner_text()
        click('back')
        click('share')
        out=json.loads(page.locator('.wa-studio textarea').input_value())
        table=out['items'][1]['surface']
        assert [(o['kind'],o['u'],o['v']) for o in table]==[('books',-8,2),('cup',0,2),('lantern',8,-3)],table
        assert table[2]['beam']==dict(tone=0,power=3,range=3)
        assert len(out['items'][4]['surface'])==2
        walls=out['design']['hangings']
        assert [w['kind'] for w in walls]==['dial','view','sconce'],walls
        assert walls[2]['beam']==dict(tone=2,power=3,range=3)
        click('import')
        click('share')
        assert json.loads(page.locator('.wa-studio textarea').input_value())==out
        (root/'.review/Details-blueprint.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
        print('PASS offline surface snapping, hangings, lighting, comfort and reimport')
        browser.close()
        sys.exit(0)

    if '--haven' in sys.argv:
        album = root / '.review/haven'
        album.mkdir(parents=True, exist_ok=True)
        src = (root / '.review/Haven-blueprint.json').read_text()
        blueprint = json.loads(src)
        click('share')
        page.locator('.wa-studio textarea').fill(src)
        click('import')
        capture('01-exterior')
        click('plan')
        capture('02-plan')
        tool('apply')
        click('zone:0')
        assert '配套家具已齐' in page.locator('.st-scroll').inner_text()
        capture('03-lounge')
        click('link')
        for j in [10,12]:
            page.locator(f'[data-piece="{j}"]').check()
        capture('04-link')
        click('join')
        click('back')
        click('share')
        out=json.loads(page.locator('.wa-studio textarea').input_value())
        assert out['design']==blueprint['design'], out['design']
        assert out['items'][10]['bundle']==out['items'][12]['bundle']==5
        assert out['items'][:10]==blueprint['items'][:10]
        click('dismiss')
        click('room')
        click('item:lamp')
        hit=False
        for row in [395,445,345,495]:
            for col in [465,390,545,330,610,270,670]:
                page.mouse.move(col,row)
                text=page.locator('.st-bottom small').inner_text()
                if any(s in text for s in ['靠齐','中线','贴边','贴墙']):
                    hit=True
                    print(text,col,row,flush=True)
                    capture('05-snap')
                    page.mouse.click(col,row)
                    break
            if hit: break
        assert hit
        click('back')
        click('share')
        out=json.loads(page.locator('.wa-studio textarea').input_value())
        assert len(out['items'])==14 and out['items'][-1]['kind']=='lamp'
        assert not errors,errors
        print('PASS',flush=True)
        browser.close()
        sys.exit(0)

    if '--diagonal' in sys.argv:
        album = root / '.review/diagonal'
        album.mkdir(parents=True, exist_ok=True)
        src = (root / '.review/Diagonal-blueprint.json').read_text()
        blueprint = json.loads(src)
        click('share')
        page.locator('.wa-studio textarea').fill(src)
        click('import')
        click('left')
        capture('chamfer')
        click('plan')
        tool('moveDoor')
        point(-3.5, 2.5)
        capture('slant')
        assert page.locator('[data-fp="apply"]').is_enabled()
        tool('apply')
        capture('lounge')
        click('level:1')
        capture('mezzanine')
        click('back')
        click('share')
        out = json.loads(page.locator('.wa-studio textarea').input_value())
        assert out['design'] == blueprint['design'] and out['items'] == blueprint['items']
        assert not errors, errors
        print('PASS')
        browser.close()
        sys.exit(0)

    click('plan')
    tool('twin')
    tool('fill')
    tool('void')
    point(.75,-.25)
    point(2.25,1.25)
    tool('side3')
    tool('extend2')
    tool('plus')
    capture('twin')
    tool('level')
    tool('moveDoor')
    point(-1.5,4)
    tool('window')
    tool('noPanes')
    tool('width1.75')
    point(-5,-2)
    point(-5,2)
    point(-2,-4)
    point(2,-4)
    point(5,1)
    point(3,4)
    point(5,1)
    point(5,2.5)
    point(5,-2)
    point(5,-2)
    tool('slide0.25')
    capture('panes')
    print(page.locator('.st-plan .st-bottom').inner_text())
    assert page.locator('[data-fp="apply"]').is_enabled()
    tool('apply')
    click('level:1')
    capture('gallery')
    click('top')
    capture('overlook')
    click('back')
    capture('facade')
    click('share')
    obj=json.loads(page.locator('.wa-studio textarea').input_value())
    d=obj['design']
    print(d)
    assert d['sideDecks']==[dict(side=3,offset=.25,depth=2)] and d['entryX']==-1.5
    assert any(w['level']==0 and w['edge']==4 and w['at']==2.25 for w in d['windowPlan'])
    assert len(d['extraVoids'])==1 and d['balcony']==1.5
    assert sum(p['level']==0 for p in d['windowPlan'])==7
    (root/'.review/Courts-blueprint.json').write_text(json.dumps(obj,ensure_ascii=False))
    click('import')
    click('room')
    click('level:1')
    capture('reloaded')
    assert not errors, errors
    print('PASS')
    browser.close()
