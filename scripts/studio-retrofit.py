"""Exercise R15 -> R16 (or R17 with --multi) renovation and the actual crossing on the offline build.
Run vite-node scripts/studio-supper-demo.ts first or keep the original R15 fixture.
Set CHROMIUM for an alternate executable. SUPPER_SAMPLE=1 skips redundant field draws.
"""
import json
import re
import os
import sys
from pathlib import Path

from playwright.sync_api import Error as BrowserError, sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
multi='--multi' in sys.argv
evening='--evening' in sys.argv
morning='--morning' in sys.argv
collector='--collector' in sys.argv
field='--field' in sys.argv
order='--rescue' in sys.argv or field
network='--network' in sys.argv or order
guard='--guard' in sys.argv or network
flow='--flow' in sys.argv or guard
duplex='--duplex' in sys.argv or flow
pressure='--pressure' in sys.argv or duplex or collector
installation='--installation' in sys.argv or pressure
utilities='--utilities' in sys.argv or installation
services='--services' in sys.argv or utilities
stack='--stack' in sys.argv or services
flood='--flood' in sys.argv or stack
water='--water' in sys.argv or flood
rain='--rain' in sys.argv or water
hearth='--hearth' in sys.argv or rain
album = root / '.review/field' if field else root / '.review/rescue' if order else root / '.review/network' if network else root / '.review/control' if guard else root / '.review/flow' if flow else root / '.review/pressure' if pressure else root / '.review/installation' if installation else root / '.review/utilities' if utilities else root / '.review/services' if services else root / '.review/stack' if stack else root / '.review/flood' if flood else root / '.review/water' if water else root / '.review/rain' if rain else root / '.review/hearth' if hearth else root / '.review/morning' if morning else root / '.review/evening' if evening else root / '.review/multi' if multi else Path(sys.argv[2]) if len(sys.argv) > 2 else root / '.review/retrofit'
album.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 650, 'height': 430}, offline=True,
                                  device_scale_factor=float(os.getenv('SUPPER_DPR', '1')), locale='zh-CN', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(240000)
    page.on('pageerror', lambda e: (print(e),errors.append(str(e))))
    page.on('console', lambda e: errors.append(e.text[:400]) if e.type == 'error' else None)
    page.on('request', lambda req: errors.append(req.url[:200])
            if req.url.startswith(('https:', 'http:')) else None)

    # Only seed an isolated context before boot. Subsequent writes belong to the game.
    sampled = os.getenv('SUPPER_SAMPLE') == '1'
    if sampled:
        # SwiftShader can take seconds per frame. Leave rAF, time, physics, input
        # and HUD alone. Drop redundant WebGL draws between real screenshots.
        page.add_init_script('''{
          window.supperFrame = false;
          const gl = WebGL2RenderingContext.prototype;
          for (const method of ['clear', 'drawArrays', 'drawElements', 'drawElementsInstanced',
                                'drawArraysInstanced', 'drawRangeElements']) {
            const original = gl[method];
            gl[method] = function(...args) {
              if (!window.supperFrame && !this.canvas.closest?.('.st-model')) return;
              if (method !== 'clear') ++window.supperDraws;
              return original.apply(this, args);
            };
          }
        }''')
    fixture = (root / ('tests/fixtures/legacy-wet.json' if order else 'data/recovery/network-sample.json' if network else '.review/Flow-demo.json' if guard else '.review/Collector-demo.json' if collector else '.review/Pressure-demo.json' if duplex else '.review/Installation-demo.json' if installation else '.review/Utilities-demo.json' if utilities else '.review/Services-demo.json' if services else '.review/Stack-demo.json' if stack else '.review/Flood-demo.json' if flood else '.review/Water-demo.json' if water else '.review/Rain-demo.json' if rain else '.review/Hearth-demo.json' if hearth else '.review/Morning-demo.json' if morning else '.review/Evening-demo.json' if evening else '.review/Supper-demo.json')).read_text()
    page.add_init_script("""if(!localStorage.getItem('wildark.recovery.v1.meta')){
      const sample = FIXTURE;
      localStorage.setItem('wildark.recovery.v1.slot0',JSON.stringify({checksum:sample.checksum,snapshot:sample.snapshot}));
      localStorage.setItem('wildark.recovery.v1.meta',JSON.stringify({activeSlot:0,revision:sample.snapshot.header.revision,schemaVersion:1,tabId:'test15'}));
      localStorage.setItem('wildark.graphics.v1', JSON.stringify({pointer:'free',high:false,clouds:false,gi:false,fps:60}));
    }""".replace('FIXTURE', fixture))
    print('Loading', source, flush=True)
    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    page.locator('#wa-recovery-btn:enabled').evaluate('button => button.click()')
    print('Entering 07', flush=True)
    jars = page.locator('.wa-jar')
    cue = page.locator('.wa-field-cue')
    title = cue.locator(':scope > :first-child')
    page.locator('.wa-field-cue').wait_for(state='attached')
    page.on('console', lambda msg: print(msg.text, flush=True) if msg.text.startswith('Cue:') else None)
    page.evaluate('''() => {
        const cue = document.querySelector('.wa-field-cue');
        let prev;
        new MutationObserver(() => {
          const text = cue.hidden ? '' : cue.textContent;
          if (text && text !== prev && !text.includes('住宅水务') && !text.includes('地面积水')) console.log('Cue: ' + text);
          prev = text;
        }).observe(cue, {childList:true, subtree:true});
    }''')
    def render(name, retries=2):
        if sampled:
            # Wait for one complete draw, even if a frame is skipped by the FPS cap.
            draws = page.evaluate("""async () => {
              const frame = () => new Promise(requestAnimationFrame);
              window.supperDraws = 0;
              window.supperFrame = true;
              for (let n = 0; n < 30 && !window.supperDraws; ++n) await frame();
              window.supperFrame = false;
              if (!window.supperDraws) throw Error("No scene rendered");
              return window.supperDraws;
            }""")
            print('WebGL draws', draws, flush=True)
        target=album/(name+'.png')
        try:
            page.screenshot(path=target, timeout=75000)
        except BrowserError as exc:
            if not sampled or not retries or 'Unable to capture screenshot' not in str(exc):
                raise
            print('Retrying WebGL frame',name)
            return render(name,retries-1)
        # A software renderer can discard the completed colour buffer before capture.
        if rain and sampled and target.stat().st_size<140000:
            if not retries: raise AssertionError('Incomplete WebGL capture: '+name)
            return render(name, retries-1)

    page.locator('.wa-jar.active').wait_for()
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

    if order:
        page.set_default_timeout(42000)
        page.set_viewport_size({'width':1280,'height':800})
        bench = page.locator('dialog.wa-rec-bench')
        card = page.locator('.wa-order')
        nav = page.locator('.wa-home-nav')
        def tap(key):
            page.keyboard.press(key)
            move([['',5]])
        def click(selector):
            page.locator(selector).click()
            move([['',4]])
        def check_shower_repair():
            # The runoff panel collapses the checklist. Require the specific
            # shower flag, plus the progress count that stays visible above it.
            card.locator('section div:first-child[data-ok]').filter(
                has_text='修复二层淋浴').wait_for(state='attached')
            card.locator('header b').filter(has_text=re.compile(r'^[1-3] / 3$')).wait_for()
        def slots():
            return page.evaluate("""() => Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('wildark.recovery.v1.')))""")
        def original():
            values=slots()
            prefix='wildark.recovery.v1.'
            data=json.loads(values[prefix+'slot'+str(json.loads(values[prefix+'meta'])['activeSlot'])])['snapshot']
            assert len(data['homestead']['studios'])==1 and data['factory']['stats']['extractedOre']==0
        def start(mode):
            print('Bench',mode)
            tap('f')
            bench.wait_for()
            if mode=='home_trial':
                render('01-bench')
                click('[data-action=tab_save]')
                page.locator('[data-ref=io-box]').fill((root/'data/recovery/network-sample.json').read_text())
                click('[data-action=import_json]')
                assert '住宅 2 栋' in page.locator('[data-ref=summary]').inner_text()
                click('[data-action=cancel_json]')
                click('[data-action=tab_service]')
            click('[data-action='+mode+']')
            card.wait_for()
            move([['',15]])
            original()
            return slots()
        def leave(before):
            assert slots()==before
            click('[data-job=exit]')
            if page.locator('[data-guard=discard]').is_visible():
                assert slots()==before
                click('[data-guard=discard]')
            card.wait_for(state='hidden')
            move([['',16]])
            original()
            print('Restored formal slot')
        move([['',15]])
        if field:
            before=start('storm_trial')
            tap('f')
            title.filter(has_text='出门').wait_for()
            tap('/')
            hud=page.locator('.wa-inspection')
            def locate():
                hud.wait_for(timeout=8000)
                text=hud.inner_text()
                m=re.search(r'X (-?[\d.]+)\s+Z (-?[\d.]+)', text)
                assert m,text
                return float(m[1]),float(m[2])
            def walk(x,z):
                for _ in range(18):
                    a,b=locate()
                    dx,dz=x-a,z-b
                    if max(abs(dx),abs(dz))<.22:return
                    k=('D' if dx>0 else 'A') if abs(dx)>abs(dz) else ('S' if dz>0 else 'W')
                    move([[k,max(1,min(7,round(max(abs(dx),abs(dz))/.21)))],['',3]])
                raise AssertionError((locate(),x,z))
            print('Entrance',locate())
            walk(-.65,1.54)
            print('Valve',cue.inner_text())
            for _ in range(6):
                if '冷水管阀' in title.inner_text():break
                tap('ArrowRight')
            assert '冷水管阀' in title.inner_text()
            tap('f')
            assert '已关闭' in hud.inner_text()
            render('01-valve')
            tap('f')
            assert '接至立管' in hud.inner_text()
            tap('ArrowDown')
            assert '热水' in hud.inner_text()
            render('02-hot')
            tap('ArrowUp')
            walk(1.45,1.69)
            tap('/')
            title.filter(has_text='上楼').wait_for(timeout=5000)
            tap('f')
            title.filter(has_text='下楼').wait_for(timeout=15000)
            tap('/')
            print('Top',locate())
            walk(-1.96,.04)
            print('Repair',cue.inner_text())
            assert '探漏定位' in title.inner_text()
            render('03-leak')
            tap('f')
            assert '更换密封' in title.inner_text()
            tap('f')
            assert '保压复测' in title.inner_text()
            render('04-service')
            tap('f')
            assert '关支阀' in title.inner_text()
            check_shower_repair()
            tap('f')
            assert '手动关闭' in hud.inner_text()
            tap('f')
            assert '阀开' in hud.inner_text()
            tap('/')
            assert '淋浴' in title.inner_text(),cue.inner_text()
            tap('f')
            life=page.locator('.wa-indoor')
            life.filter(has_text='mL/s').wait_for(timeout=10000)
            render('05-wash')
            life.filter(has_text='清爽').wait_for(timeout=34000)
            tap('/')
            walk(.43,-.02)
            tap('/')
            for _ in range(8):
                if '床边休息' in title.inner_text(): break
                tap('ArrowRight')
            assert '床边休息' in title.inner_text(),cue.inner_text()
            tap('f')
            title.filter(has_text='起身').wait_for(timeout=6000)
            render('06-bed')
            tap('f')
            tap('[')
            card.filter(has_text='已交付').wait_for()
            render('07-recovered')
            leave(before)
            assert not errors,errors
            print('PASS scene service')
            browser.close()
            sys.exit(0)
        before=start('home_trial')
        cue.filter(has_text='进入松风小屋').wait_for()
        tap('f')
        cue.filter(has_text='出门').wait_for()
        tap('Shift+f')
        click('[data-nav=tab3]')
        click('[data-nav=go23]')
        assert '区域水电互联' in cue.inner_text()
        click('[data-nav=star]')
        click('[data-nav=tab0]')
        render('02-pins')
        leave(before)
        before=start('storm_trial')
        cue.filter(has_text='进入松风小屋').wait_for()
        move([['',105]])
        render('03-night')
        tap('f')
        cue.filter(has_text='出门').wait_for()
        tap('Shift+f')
        nav.filter(has_text='漏水').wait_for()
        tap('Enter')
        assert '漏点隔离' in cue.inner_text() and '精细检修' in cue.inner_text()
        render('04-alarm')
        tap('f')
        click('[data-job=save]')
        assert '暂存' in card.inner_text()
        leave(before)
        before=start('resume_storm')
        tap('Shift+f')
        click('[data-nav=alarm0]')
        assert '更换密封' in cue.inner_text()
        tap('f')
        tap('f')
        check_shower_repair()
        tap('ArrowDown')
        tap('ArrowRight')
        tap('f')
        tap('f')
        tap('ArrowRight')
        tap('f')
        card.filter(has_text='已交付').wait_for()
        print('Roof',card.inner_text())
        render('05-delivery')
        with page.expect_download() as dl:
            page.locator('[data-job=drawing]').click()
        assert json.loads(Path(dl.value.path()).read_text())['format']=='wildark.home.1'
        leave(before)
        page.set_viewport_size({'width':1440,'height':900})
        before=start('storm_trial')
        tap('Shift+f')
        click('[data-nav=alarm0]')
        click('[data-nav=next]')
        click('[data-nav=use]')
        click('[data-job=pump]')
        card.filter(has_text='已交付').wait_for()
        print('Pump',card.inner_text())
        render('06-auto')
        leave(before)
        before=start('storm_trial')
        page.reload(wait_until='domcontentloaded')
        page.locator('#wa-recovery-btn:enabled').evaluate('button => button.click()')
        page.locator('.wa-jar.active').wait_for()
        move([['',15]])
        original()
        assert not card.is_visible()
        print('Restored formal slot after reload')
        assert not errors,errors
        print('PASS offline rescue')
        browser.close()
        sys.exit(0)

    if rain:
        page.set_viewport_size({'width':1080,'height':720})
        move([['',8]])
        status=page.locator('#wa-weather span')
        print('outdoors',status.inner_text())
        assert status.inner_text()=='阵雨'
        if utilities and not flow:
            page.mouse.move(970,310)
            page.mouse.down(button='right')
            page.mouse.move(140,348,steps=8)
            page.mouse.up(button='right')
            move([['',18]])
            if collector:
                page.set_viewport_size({'width':1440,'height':960})
                move([['',8]])
                render('14-exchanger')
                assert not errors, errors
                print('PASS offline collector')
                browser.close()
                sys.exit(0)
            render('10-duplex' if duplex else '01-roof')
            page.mouse.down(button='right')
            page.mouse.move(970,310,steps=8)
            page.mouse.up(button='right')
            move([['',20]])
        if not water: render('01-exterior')
    print(move([['AS', 10], ['A', 5], ['', 2]]))
    print('SP', jars.evaluate_all("els=>els.map(el=>el.getAttribute('aria-valuenow'))"), flush=True)
    for _ in range(12):
        if cue.is_visible() and '进入' in cue.inner_text():
            break
        x, z = pos()
        dx, dz = 48.62 - x, 4 - z
        if abs(dx) > abs(dz):
            key, dist = ('A' if dx < 0 else 'D'), abs(dx)
        else:
            key, dist = ('W' if dz < 0 else 'S'), abs(dz)
        print('adjust', key, move([[key, max(1, round(dist / .37))], ['', 3]]))
    cue.filter(has_text='进入松风小屋').wait_for()
    print('Approaching door', flush=True)
    def press_f(text):
        page.keyboard.press('f')
        cue.filter(has_text=text).wait_for(timeout=20000)
        move([['',5]])
        print(text, cue.inner_text(),flush=True)

    if rain and not water:
        render('02-eaves')
    press_f('出门')
    if water:
        def stored():
            return page.evaluate("""() => {
              const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
              return JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead;
            }""")
        def tap(key):
            page.keyboard.press(key)
            move([['',4]])
        def control():
            tap('Shift+f')
            focus.wait_for(timeout=6000)
            if services and not network:
                for _ in range(3):
                    tap('ArrowUp')
            if services and not guard:
                for _ in range(3):
                    tap('ArrowUp')
            if services and not flow:
                tap('ArrowUp')
                tap('ArrowUp')
        def wash_until(ml):
            tap('f')
            page.wait_for_function("""ml => {
                const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
                return JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead.studios[0].rain.bath.grey===ml;
            }""",arg=ml,timeout=45000)
        focus=cue.locator('.wa-runoff [data-focus]')
        move([['',24]])
        if installation:
            def water_record():
                return stored()['studios'][0]['rain']
            def taps(key,n=1):
                for _ in range(n):
                    tap(key)
            def locate(x,z,scale):
                coords=focus.locator('span').nth(1).inner_text()
                v=[float(e) for e in coords.replace(' m','').split(',')]
                for axis,target in enumerate([x,z]):
                    delta=round(scale*(target-v[axis]))
                    taps([['ArrowLeft','ArrowRight'],['ArrowUp','ArrowDown']][axis][int(delta>0)],abs(delta))
            if network:
                control()
                taps('ArrowUp',3)
                assert '逻辑编辑器' in cue.inner_text()
                taps('ArrowRight',2)
                taps('f',5)
                taps('ArrowRight',4)
                tap('f')
                tap('ArrowRight')
                tap('f')
                tap('ArrowRight')
                taps('f',3)
                taps('ArrowRight',2)
                tap('f')
                cue.filter(has_text='已触发').wait_for(timeout=18000)
                print('and', cue.inner_text())
                assert '与 AND' in cue.inner_text() and '全屋通风' in cue.inner_text()
                render('01-logic')
                tap('ArrowDown')
                assert '分区管网' in cue.inner_text() and '2F' in cue.inner_text()
                taps('ArrowRight',4)
                tap('f')
                cue.filter(has_text='漏点隔离').wait_for(timeout=18000)
                print('cut',cue.inner_text())
                render('02-trip')
                taps('ArrowLeft',2)
                tap('f')
                assert '更换密封' in cue.inner_text()
                render('03-locate')
                tap('f')
                assert '保压复测' in cue.inner_text()
                tap('f')
                assert '通水' in cue.inner_text()
                render('04-repair')
                tap('ArrowDown')
                assert '区域水电互联' in cue.inner_text()
                taps('f',2)
                tap('ArrowRight')
                taps('f',2)
                tap('ArrowRight')
                tap('f')
                move([['',25]])
                render('05-link')
                tap('ArrowLeft')
                tap('f')
                rooms=stored()['studios']
                a,b=[z['rain'] for z in rooms]
                print('links',a['link'],b['link'],a['guard'],a['rules'])
                assert a['service']['fixed']==1 and a['guard']['lost']==15
                assert a['rules']['slots'][0]['starts']>=1
                assert a['link']['outJ']>=b['link']['inJ']>0
                assert a['link']['outMl']>=b['link']['inMl']>0
                taps('ArrowUp',2)
                render('06-feedback')
                assert not errors,errors
                print('PASS offline network')
                browser.close()
                sys.exit(0)
            if guard:
                control()
                taps('ArrowUp',2)
                assert '住宅自动化' in cue.inner_text()
                tap('ArrowRight')
                tap('f')
                assert '1 / 5 启用' in cue.inner_text()
                render('01-sensor')
                tap('ArrowUp')
                assert '管网检修' in cue.inner_text()
                taps('ArrowRight',3)
                tap('f')
                cue.filter(has_text='泄漏已隔离').wait_for(timeout=20000)
                print('trip',cue.inner_text())
                render('02-protection')
                taps('ArrowLeft',3)
                tap('f')
                r=water_record()
                assert r['guard']['lost']==30 and r['bath']['clean']==970
                assert r['rules']['slots'][0]['starts']==1
                print('trip save',r['guard'],r['rules'])
                render('03-service')
                cue.filter(has_text='已修 1 次').wait_for(timeout=40000)
                assert '通水' in cue.inner_text()
                render('04-reopen')
                taps('ArrowUp',2)
                assert '多点用水' in cue.inner_text()
                tap('ArrowRight')
                tap('f')
                cue.filter(has_text='40 mL/s').wait_for(timeout=15000)
                tap('ArrowLeft')
                tap('f')
                tap('ArrowRight')
                tap('f')
                cue.filter(has_text='同时用水 2').wait_for(timeout=12000)
                taps('ArrowDown',4)
                assert '全屋能源中心' in cue.inner_text()
                render('05-grid')
                tap('f')
                assert '分项耗电' in cue.inner_text()
                print('loads',cue.inner_text())
                render('06-breakdown')
                tap('f')
                assert '用水趋势' in cue.inner_text()
                page.wait_for_function('''() => {
                    const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
                    const r=JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead.studios[0].rain;
                    return r.bath.grey===500;
                }''',timeout=60000)
                render('07-water')
                r=water_record()
                g=r['guard']
                assert g['fixes']==1 and g['energy']==360 and g['fault']==0 and g['lost']==30
                b,p=r['bath'],r['plant']
                assert b['clean']==720 and b['boiler']['hot']==750 and b['grey']==500
                assert p['produced']==p['charge']+p['used']+p['curtailed']
                assert all(sum(a['lines'])==a['used'] for a in r['history'])
                print('final',g,b,p,r['rules'],cue.inner_text())
                assert not errors,errors
                print('PASS offline guard')
                browser.close()
                sys.exit(0)
            if flow:
                control()
                tap('ArrowUp')
                assert '回水与调度' in cue.inner_text()
                tap('f')
                assert '2 层连通' in cue.inner_text()
                tap('ArrowRight')
                tap('f')
                tap('f')
                tap('ArrowRight')
                tap('f')
                assert '均衡' in cue.inner_text()
                render('01-scheduler')
                print('loop',cue.inner_text())
                tap('ArrowUp')
                assert '多点用水' in cue.inner_text()
                taps('ArrowRight',2)
                tap('f')
                assert '变频' in focus.inner_text()
                tap('ArrowLeft')
                tap('f')
                cue.filter(has_text='40 mL/s').wait_for(timeout=12000)
                print('one',cue.inner_text())
                tap('ArrowLeft')
                tap('f')
                tap('ArrowRight')
                tap('f')
                cue.filter(has_text='同时用水 2').wait_for(timeout=9000)
                cue.filter(has_text='32 mL/s').filter(has_text='16 mL/s').wait_for(timeout=9000)
                print('both',cue.inner_text())
                render('02-shared')
                cue.filter(has_text='同时用水 1').wait_for(timeout=24000)
                cue.filter(has_text='40 mL/s').wait_for(timeout=9000)
                print('remaining',cue.inner_text())
                render('03-recovery')
                cue.filter(has_text='同时用水 0').wait_for(timeout=24000)
                cue.filter(has_text='变频 0/12').wait_for(timeout=18000)
                tap('ArrowDown')
                print('idle',cue.inner_text())
                render('04-loop')
                # Switch the reserve to trigger an explicit game checkpoint.
                taps('ArrowRight',3)
                tap('f')
                r=water_record()
                print('dual saved',r['delivery'],r['bath'],r['loop'])
                assert r['loop']['ml']>0 and r['delivery']['flow']['driveJ']>0
                assert r['bath']['grey']==500 and r['bath']['boiler']['hot']==750
                assert r['bath']['clean']==750
                tap('Shift+f')
                for _ in range(16):
                    if '洗漱' in title.inner_text():
                        break
                    move([['A',2],['',2]])
                assert '洗漱' in title.inner_text()
                tap('f')
                cue.filter(has_text='停止洗漱').wait_for(timeout=7000)
                print('near',cue.inner_text())
                render('05-stream')
                page.wait_for_function('''() => {
                    const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
                    const r=JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead.studios[0].rain;
                    return r.bath.grey===600;
                }''',timeout=30000)
                r=water_record()
                p=r['plant']
                assert p['produced']==p['charge']+p['used']+p['curtailed']
                assert r['bath']['clean']==700 and r['bath']['boiler']['hot']==700
                print('final saved',r['delivery'],r['bath'],p)
                assert not errors,errors
                print('PASS offline flow')
                browser.close()
                sys.exit(0)
            if duplex:
                control()
                tap('ArrowUp')
                print('duplex low',cue.inner_text())
                assert '低压' in cue.inner_text()
                render('11-low')
                tap('ArrowRight')
                tap('f')
                cue.filter(has_text='52 / 38 kPa').wait_for(timeout=15000)
                print('duplex high',cue.inner_text())
                render('12-high')
                tap('ArrowRight')
                tap('f')
                assert '包覆' in focus.inner_text()
                print('duplex wrapped',cue.inner_text())
                render('13-wrapped')
                assert not errors,errors
                print('PASS offline duplex')
                browser.close()
                sys.exit(0)
            for _ in range(15):
                if '洗漱' in title.inner_text():
                    break
                move([['A',2],['',2]])
            assert '洗漱' in title.inner_text()
            tap('f')
            assert water_record()['bath']['grey']==0
            if not pressure: render('02-disconnected')
            control()
            if pressure:
                taps('ArrowUp',5)
                taps('ArrowRight',2)
                tap('f')
                taps('ArrowRight',4)
                tap('f')
                locate(1.5,.5,2)
                tap('f')
                assert '可接通 3/3' in cue.inner_text()
                taps('Shift+f',2)
                control()
                tap('ArrowUp')
                assert '水压与储能' in cue.inner_text()
                print('bare',cue.inner_text())
                render('02-inlet')
                tap('ArrowRight')
                tap('f')
                cue.filter(has_text='80 W').wait_for(timeout=8000)
                tap('ArrowRight')
                tap('f')
                assert '包覆' in focus.inner_text()
                print('boosted',cue.inner_text())
                render('03-pump')
                taps('ArrowRight',2)
                tap('f')
                assert '36000' in focus.inner_text()
                render('04-battery')
                tap('ArrowUp')
                taps('ArrowRight',4)
                tap('f')
                assert len(water_record()['plant']['units'])==3
                assert stored()['locker'].get('metal',0)==0
                render('05-workshop')
                tap('ArrowUp')
                assert '太阳能热水器 3' in cue.inner_text()
                tap('ArrowRight')
                tap('f')
                locate(-2,-1.25,4)
                tap('f')
                assert water_record()['plant']['units'][2]['at']=={'x':-2,'z':-1.25}
                render('06-collector')
                taps('Shift+f',2)
                wash_until(100)
                wash_until(200)
                b=water_record()['bath']
                assert (b['clean'],b['boiler']['hot'],b['grey'])==(900,900,200)
                render('07-basin')
                control()
                tap('ArrowUp')
                taps('ArrowRight',3)
                tap('f')
                assert '开启' in focus.inner_text()
                render('08-thermal')
                tap('ArrowUp')
                taps('ArrowUp',2)
                cue.locator('header').filter(has_text='热水 1000 / 1000').wait_for(timeout=35000)
                render('09-reheated')
                # The HUD updates every tick. Wait for that tick to reach the autosave slot.
                page.wait_for_function('''() => {
                    const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
                    const home=JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead;
                    return home.studios[0].rain.bath.boiler.heated===1100;
                }''',timeout=30000)
                r=water_record()
                print('autosave', r['bath'])
                b=r['bath']
                v=b['thermal']
                p=r['plant']
                assert r['delivery']['pumpJ']>0
                assert v['captured']==v['useful']+v['spill']+v['buffer']
                assert v['useful']==240 and b['boiler']['joules']==2400
                assert b['clean']==800 and b['grey']==200
                assert p['produced']==p['charge']+p['used']+p['curtailed']
                print('saved',p,b,r['delivery'])
                assert not errors,errors
                print('PASS offline pressure')
                browser.close()
                sys.exit(0)
            tap('ArrowUp')
            tap('ArrowUp')
            assert '屋顶工坊' in cue.inner_text()
            tap('ArrowRight')
            tap('f')
            assert '100%' in focus.inner_text()
            tap('ArrowRight')
            tap('f')
            assert len(water_record()['plant']['units'])==3
            assert stored()['locker'].get('metal',0)==0
            print('craft',cue.inner_text())
            render('03-workshop')
            tap('ArrowUp')
            assert '光伏板 3' in cue.inner_text()
            tap('ArrowRight')
            tap('f')
            tap('f')
            assert '冲突' in focus.inner_text()
            assert 'at' not in water_record()['plant']['units'][2]
            locate(-2,-1.25,4)
            assert '可放置' in focus.inner_text()
            tap('f')
            assert water_record()['plant']['units'][2]['at']=={'x':-2,'z':-1.25}
            tap('Shift+f')
            tap('ArrowRight')
            tap('f')
            assert water_record()['plant']['units'][2]['turn']==1
            print('roof',cue.inner_text())
            render('04-roof')
            tap('ArrowUp')
            assert '热水器' in focus.inner_text()
            tap('ArrowUp')
            taps('ArrowRight',2)
            tap('f')
            assert '热水' in focus.inner_text()
            taps('ArrowRight',4)
            tap('f')
            locate(1.5,.5,2)
            assert '闭阀' in focus.inner_text()
            print('before',cue.inner_text())
            render('05-valve')
            tap('f')
            assert '开阀' in focus.inner_text()
            assert '可接通 3/3' in cue.inner_text()
            render('06-supply')
            taps('Shift+f',2)
            wash_until(100)
            b=water_record()['bath']
            assert (b['clean'],b['boiler']['hot'],b['grey'])==(950,950,100)
            print('warm',b)
            control()
            taps('ArrowUp',4)
            tap('ArrowRight')
            tap('f')
            assert '45°C' in focus.inner_text()
            tap('Shift+f')
            wash_until(200)
            b=water_record()['bath']
            assert (b['clean'],b['boiler']['hot'],b['grey'])==(925,875,200)
            print('hot',b)
            control()
            taps('ArrowUp',4)
            tap('f')
            render('07-heating')
            cue.locator('header').filter(has_text='热水 1000 / 1000').wait_for(timeout=15000)
            tap('f')
            render('08-recovered')
            tap('ArrowUp')
            tap('ArrowUp')
            tap('ArrowUp')
            tap('ArrowUp')
            render('09-energy')
            saved=stored()
            r=water_record()
            p=r['plant']
            b=r['bath']
            heat=b['boiler']
            assert heat['joules']==2700 and heat['drawn']==125
            assert p['produced']==p['charge']+p['used']+p['curtailed']
            assert b['filtered']==b['clean']+heat['hot']+b['washed']
            bill=saved['ledger']['rain']
            held=sum(r['pools'].values())+sum(r.get('film',{}).values())+r['tankMl']+b['clean']+heat['hot']+b['grey']
            assert bill['input']==held+sum(bill[k] for k in ['overflow','watered','dried','drained'])
            print('saved',p,b,bill)
            assert not errors,errors
            print('PASS offline installation')
            browser.close()
            sys.exit(0)
        if utilities:
            def rain_state():
                return stored()['studios'][0]['rain']
            for _ in range(13):
                if '洗漱' in cue.inner_text():
                    break
                move([['A', 2],['', 2]])
            print('fixture',cue.inner_text())
            assert '洗漱' in cue.inner_text()
            render('02-basin')
            wash_until(100)
            assert rain_state()['bath']['grey']==100
            control()
            for _ in range(6):
                tap('ArrowUp')
            assert '切换房间' in focus.inner_text()
            tap('ArrowRight')
            tap('f')
            tap('ArrowRight')
            tap('f')
            assert '开启' in focus.inner_text()
            print('thermal',cue.inner_text())
            render('03-thermal')
            tap('ArrowUp')
            assert '净水机' in focus.inner_text()
            tap('f')
            print('water',cue.inner_text())
            render('04-water')
            tap('ArrowUp')
            assert '光伏' in focus.inner_text()
            tap('f')
            assert not rain_state()['plant']['solar']
            tap('f')
            print('power',cue.inner_text())
            render('05-energy')
            tap('ArrowUp')
            tap('ArrowRight')
            tap('f')
            assert rain_state()['wiring']['manual']==[True]
            for _ in range(4):
                tap('ArrowRight')
            tap('f')
            coords=focus.locator('span').nth(1).inner_text()
            v=[float(e) for e in coords.replace(' m','').split(',')]
            for axis,target in enumerate([1.5,-1]):
                delta=round(2*(target-v[axis]))
                for _ in range(abs(delta)):
                    tap([['ArrowLeft','ArrowRight'],['ArrowUp','ArrowDown']][axis][int(delta>0)])
            tap('f')
            assert '断开' in focus.inner_text()
            assert '接通插座 0' in cue.inner_text()
            tap('f')
            assert '接通插座 1' in cue.inner_text()
            print('circuit',cue.inner_text())
            render('06-circuit')
            tap('Shift+f')
            tap('Shift+f')
            render('07-home')
            # Walk west into the gap in front of the two rear fixtures.
            def select_fixture(name):
                for _ in range(4):
                    if name in title.inner_text():
                        return True
                    if '切换' not in cue.inner_text():
                        break
                    tap('ArrowRight')
                return False
            for _ in range(15):
                if select_fixture('淋浴'):
                    break
                move([['A',2],['',3]])
            print('shower',cue.inner_text())
            assert '淋浴' in title.inner_text()
            tap('f')
            assert rain_state()['bath']['grey']==500
            for _ in range(8):
                if select_fixture('冲洗坐便'):
                    break
                move([['A',1],['',2]])
            print('toilet',cue.inner_text())
            assert '冲洗坐便' in title.inner_text()
            tap('f')
            assert rain_state()['bath']['grey']==300
            render('08-reuse')
            home=stored()
            r=home['studios'][0]['rain']
            b=home['ledger']['rain']
            p=r['plant']
            w=r['bath']
            assert p['produced']==p['charge']+p['used']+p['curtailed']
            assert r['board']['spentJ']==0 and p['used']>800
            assert b['input']==sum(r['pools'].values())+sum(r.get('film',{}).values())+r['tankMl']+w['clean']+w['grey']+sum(b[k] for k in ['overflow','watered','dried','drained'])
            print('saved',p,w,b,r['areas'])
            assert not errors,errors
            print('PASS offline utilities')
            browser.close()
            sys.exit(0)
        if services:
            control()
            for _ in range(9):
                tap('ArrowUp')
            tap('ArrowUp')
            assert '厨房' in focus.inner_text()
            print("rooms",cue.inner_text(),flush=True)
            render('01-rooms')
            tap('f')
            tap('f')
            assert '常开' in focus.inner_text()
            tap('ArrowUp')
            assert '住宅总闸' in focus.inner_text()
            tap('f')
            cue.locator('header').filter(has_text='住宅 230 W').wait_for(timeout=10000)
            print('on',cue.inner_text(),flush=True)
            render('02-power')
            tap('ArrowUp')
            tap('ArrowRight')
            tap('ArrowRight')
            tap('f')
            def shift_cursor(x,z):
                coords=focus.locator('span').nth(1).inner_text()
                v=[float(e) for e in coords.replace(' m','').split(',')]
                for axis,target in enumerate([x,z]):
                    delta=round(2*(target-v[axis]))
                    for _ in range(abs(delta)):
                        tap([['ArrowLeft','ArrowRight'],['ArrowUp','ArrowDown']][axis][int(delta>0)])
            shift_cursor(-1.5,0)
            print('before',cue.inner_text(),flush=True)
            assert '空格' in focus.inner_text()
            tap('f')
            assert '管段' in focus.inner_text()
            cue.locator('header').filter(has_text='80 mL/s').wait_for(timeout=12000)
            render('03-pipe')
            tap('Shift+f')
            for _ in range(3):tap('ArrowRight')
            tap('f')
            shift_cursor(-2,0)
            assert '开阀' in focus.inner_text()
            tap('f')
            assert '闭阀' in focus.inner_text()
            cue.locator('header').filter(has_text='回收 0 mL/s').wait_for(timeout=8000)
            print('valve shut',cue.inner_text(),flush=True)
            tap('f')
            assert '开阀' in focus.inner_text()
            tap('Shift+f')
            tap('ArrowDown')
            tap('ArrowRight')
            tap('f')
            tap('ArrowRight')
            tap('f')
            cue.locator('header').filter(has_text='住宅 30 W').wait_for(timeout=12000)
            print('off',cue.inner_text(),flush=True)
            render('04-off')
            tap('ArrowLeft')
            tap('f')
            tap('ArrowDown')
            tap('ArrowRight')
            assert '卧室' in focus.inner_text()
            print('bedroom',cue.inner_text(),flush=True)
            render('05-bed')
            h=stored()
            r=h['studios'][0]['rain']
            b=h['ledger']['rain']
            liquid=sum(r['pools'].values())+sum(r.get('film',{}).values())
            assert r['tankMl']>0 and b['input']==liquid+r['tankMl']+sum(b[k] for k in ['overflow','watered','dried','drained'])
            assert r['board']['spentJ']>0 and r['board']['mask']==13
            print('ledger',b,liquid,r['tankMl'],r['board'],r['areas'],flush=True)
            assert not errors,errors
            print('PASS repairs, routing, valve, thermal zones, power and storage')
            browser.close()
            sys.exit(0)
        if stack:
            control()
            tap('ArrowDown')
            tap('ArrowDown')
            assert '1F 地漏' in focus.inner_text()
            print('leak',cue.inner_text(),flush=True)
            assert re.search(r'跨层漏水 [1-9]',cue.inner_text())
            render('01-leak')
            tap('f')
            assert '回收' in focus.inner_text()
            tap('ArrowRight')
            tap('f')
            assert '回收' in focus.inner_text()
            print('valves',cue.inner_text(),flush=True)
            render('02-stack')
            tap('ArrowRight')
            tap('f')
            tap('ArrowRight')
            tap('f')
            tap('f')
            assert '常开' in focus.inner_text()
            cue.locator('header').filter(has_text='跨层漏水 0 mL/s').wait_for(timeout=45000)
            tap('ArrowRight')
            assert '脚下地漏' in focus.inner_text() and '加装' in focus.inner_text(),cue.inner_text()
            tap('f')
            assert '拆除' in focus.inner_text() and '1/4' in focus.inner_text()
            print('custom outlet',focus.inner_text(),flush=True)
            render('03-air')
            tap('f')
            assert '加装' in focus.inner_text() and '0/4' in focus.inner_text()
            tap('f')
            tap('ArrowUp')
            tap('ArrowUp')
            for _ in range(3): tap('ArrowLeft')
            for i in [9,8]:
                print('shut',focus.inner_text(),flush=True)
                assert '窗 0'+str(i) in focus.inner_text()
                tap('f')
                assert '关闭' in focus.inner_text()
                tap('ArrowLeft')
            tap('ArrowDown')
            print('remaining',cue.inner_text(),flush=True)
            tap('f')
            cue.locator('header').filter(has_text='地面积水 0 mL').wait_for(timeout=65000)
            tap('f')
            tap('ArrowDown')
            print('cleared',cue.inner_text(),flush=True)
            render('04-drained')
            tap('ArrowDown')
            for i in range(13):
                if '可改造' in focus.inner_text():break
                tap('ArrowRight')
            assert '可改造' in focus.inner_text()
            tap('f')
            assert '已防潮' in focus.inner_text()
            render('05-seal')
            h=stored()
            r=h['studios'][0]['rain']
            b=h['ledger']['rain']
            print('after',b,r['tankMl'],h['locker'],r['air'],flush=True)
            assert len(r['outlets'])==1
            assert r['branches']==['tank','tank'] and [a['fan'] for a in r['air']]==['auto','on']
            assert h['ledger']['seals']==1 and h['locker']['wood']==1 and h['locker']['metal']==1
            assert not r.get('film') and not r['pools'] and r['tankMl']>0
            assert b['input']==r['tankMl']+sum(b[k] for k in ['overflow','watered','dried','drained'])
            assert not errors,errors
            print('PASS leak, manifold, ventilation, dry floor, water ledger and cabinet treatment')
            browser.close()
            sys.exit(0)
        if flood:
            render('01-flood')
            print('flooded entry', cue.inner_text())
            press_f('进入松风小屋')
            move([['',24]])
            press_f('出门')
            move([['',24]])
            control()
            for _ in range(4):
                tap('ArrowRight')
                tap('f')
                assert '关闭' in focus.inner_text()
            tap('ArrowRight')
            tap('f')
            tap('ArrowDown')
            assert '全屋排水' in focus.inner_text()
            print('wet furniture',cue.inner_text())
            render('02-soaked')
            tap('f')
            assert '开启' in focus.inner_text()
            cue.locator('header').filter(has_text='地面积水 0 mL').wait_for(timeout=60000)
            tap('f')
            h=stored()
            r=h['studios'][0]['rain']
            b=h['ledger']['rain']
            print('drained',b,r['tankMl'])
            assert r['tankMl']>0 and not r.get('film') and not r['pools']
            assert b['input']==r['tankMl']+b['overflow']+b['dried']+b['drained']+b['watered']
            tap('ArrowRight')
            tap('f')
            assert '维修' in focus.inner_text()
            render('03-repair')
            tap('f')
            assert '完好' in focus.inner_text()
            for _ in range(4):tap('ArrowRight')
            assert '暖炉' in focus.inner_text()
            tap('f')
            tap('f')
            assert '完好' in focus.inner_text()
            h=stored()
            assert h['ledger']['repairs']=={'wood':1,'metal':1}
            assert h['locker']['wood']==3 and h['locker']['metal']==1
            print('repaired',h['locker'],cue.inner_text())
            render('04-clean')
            tap('Shift+f')
            move([['A',75],['',12]])
            print('after drainage',cue.inner_text(),pos())
            assert '地滑' not in cue.inner_text()
            assert not errors,errors
            print('PASS flood, passage, tank balance, cleaning and cabinet repair')
            browser.close()
            sys.exit(0)
        assert status.inner_text()=='避雨中'
        control()
        print('controls',cue.inner_text())
        tap('f')
        assert '常开' in focus.inner_text()
        tap('f')
        assert '关闭' in focus.inner_text()
        tap('ArrowLeft')
        tap('f')
        assert '自动灌溉' in focus.inner_text()
        tap('ArrowLeft')
        tap('f')
        assert '屋檐集水' in focus.inner_text()
        tap('ArrowRight')
        def weather(name):
            page.locator('#wa-weather').click()
            page.locator('[data-weather="'+name+'"]').click()
        weather('clear')
        cue.get_by_text('全营累计补灌',exact=False).filter(has_text=re.compile('补灌 [1-9]')).wait_for(timeout=30000)
        tap('f')
        h=stored()
        r=h['studios'][0]['rain']
        b=h['ledger']['rain']
        print('clear',r,b,h['pieces'][0]['growth'])
        assert b['watered']>0 and b['input']==r['tankMl']+b['watered']+b['overflow']
        tap('f')
        move([['',14]])
        render('05-irrigation')
        weather('rain')
        for _ in range(2): tap('ArrowRight')
        tap('f')
        assert '开启' in focus.inner_text()
        tap('ArrowRight')
        tap('f')
        move([['',75]])
        tap('ArrowLeft')
        print('driven rain',cue.inner_text(),status.inner_text())
        render('03-windows')
        tap('Shift+f')
        move([['',30]])
        render('04-pools')
        control()
        tap('ArrowRight')
        tap('f')
        h=stored()
        r=h['studios'][0]['rain']
        print('rain saved',r,h['ledger']['rain'],h['pieces'][0]['growth'])
        assert r['modes']=={'d0':'closed','w0':'closed','w1':'open'} and r['auto'] and r['gutter']
        assert r['pools']['w0']>0 and r['pools']['w1']>0 and r['tankMl']>0
        tap('ArrowRight')
        tap('f')
        b=h['ledger']['rain']
        assert b['input']==r['tankMl']+sum(r['pools'].values())+b['watered']+b['overflow']+b['dried']+b['drained']
        tap('Shift+f')
        press_f('进入松风小屋')
        move([['',22]])
        press_f('出门')
        move([['',24]])
        assert not errors,errors
        assert '门已关闭' in cue.inner_text()
        print('PASS water, closed-door exit and re-entry')
        control()
        tap('ArrowRight')
        tap('f')
        tap('Shift+f')
        # Cross the rug, stop at the stove and edge into the first jet.
        # Use the stove collider as a repeatable stop even at 60 fps.
        move([['A',75],['',5]])
        for _ in range(24):
            if status.inner_text()=='阵雨': break
            move([['S',1],['',2]])
        xy=pos()
        print('wet window',status.inner_text(),xy)
        assert status.inner_text()=='阵雨'
        page.locator('#wa-weather').click()
        assert '檐下避雨' not in page.locator('.wa-wet-status').inner_text()
        render('06-exposed')
        page.locator('#wa-weather').click()
        control()
        tap('ArrowRight')
        tap('f')
        tap('Shift+f')
        after=pos()
        print('same spot after closing',status.inner_text(),after)
        assert max(abs(a-b) for a,b in zip(xy,after)) < .05
        page.locator('#wa-weather').click()
        assert '檐下避雨' in page.locator('.wa-wet-status').inner_text()
        assert status.inner_text()=='避雨中'
        render('07-dry')
        assert not errors,errors
        print('PASS window shelter')
        browser.close()
        sys.exit(0)
    if rain:
        status.filter(has_text='避雨中').wait_for(state='attached',timeout=12000)
        print('indoors',status.inner_text())
        move([['',28]])
        render('03-sheltered')
        press_f('进入松风小屋')
        move([['',24]])
        print('threshold',status.inner_text(),pos())
        # The door canopy is itself shelter. Step out from underneath it.
        for _ in range(10):
            if status.inner_text()=='阵雨':break
            move([['D',3],['',3]])
        x,z=pos()
        print('outside again',status.inner_text(),x,z)
        assert status.inner_text()=='阵雨'
        if x<48.25:move([['D',3]])
        move([['',24]])
        render('02-drips')
        press_f('出门')
        status.filter(has_text='避雨中').wait_for(state='attached',timeout=12000)
    if morning or hearth:
        page.set_viewport_size({'width':960,'height':640})
        def wait_frames(n=2):
            move([['',n]])
        def choose(label):
            for _ in range(16):
                if label in title.inner_text():
                    return
                page.keyboard.press('ArrowRight')
                wait_frames(3)
            raise AssertionError((label,cue.inner_text()))
        def check_stock():
            return page.evaluate("""() => {
              const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
              const s=JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot;
              return [s.homestead.cargo.wood,s.homestead.locker?.wood??0,s.ecology.stock.ration,s.ecology.ledger.rationsUsed]
            }""")
        if hearth:
            def saved():
                return page.evaluate("""() => {
                  const k='wildark.recovery.v1.',meta=JSON.parse(localStorage.getItem(k+'meta'));
                  return JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot;
                }""")
            def food():
                e=saved()['ecology']
                return [e['stock'][k] for k in ('grain','sapMl','honey')]+[e.get('pantry',{}).get('cake',{}).get('made',0)]
            for n in range(30):
                if not cue.is_hidden() and '暖炉' in title.inner_text():break
                move([['A',2],['',2]])
                if not cue.is_hidden() and '出门' not in title.inner_text():
                    for _ in range(12):
                        if '暖炉' in title.inner_text():break
                        page.keyboard.press('ArrowRight')
                        wait_frames(2)
            if rain:
                def count():
                    s=saved()
                    e=s['ecology']
                    return [e['stock']['grain'],s['homestead']['locker'].get('grain',0),
                            e['stock']['sapMl'],e['ledger'].get('lockerGrain',0)]
                choose('烹饪 · 山谷热粥')
                assert count()==[1,2,600,0]
                assert '先做山谷热粥' in cue.inner_text()
                render('04-locked')
                page.keyboard.press('f')
                wait_frames(4)
                print('porridge',count())
                assert count()==[0,1,600,1]
                choose('烹饪 · 枫糖米糕')
                render('05-unlock')
                page.keyboard.press('f')
                wait_frames(4)
                assert count()==[0,0,500,2]
                print('rice',count())
                page.keyboard.press('f')
                wait_frames(4)
                assert count()==[0,0,500,2]
                assert saved()['ecology']['pantry']['rice']['made']==1
                render('06-stock')
                choose('熄灭暖炉')
                page.locator('#wa-weather').click()
                render('07-shelter')
                assert not errors,errors
                print('PASS rain, shelter, storage, unlock and shortage')
                browser.close()
                sys.exit(0)
            choose('烹饪 · 蜂蜜烤饼')
            print('before',food())
            assert food()==[3,600,1,0]
            render('01-recipe')
            page.keyboard.press('f')
            wait_frames(4)
            print('after',food())
            assert food()==[2,500,0,1]
            choose('烹饪 · 蜂蜜烤饼')
            page.keyboard.press('f')
            wait_frames(4)
            assert food()==[2,500,0,1]
            render('02-stock')
            choose('熄灭暖炉')
            weather=page.locator('#wa-weather')
            for t,name in [('day','03-day'),('dusk','04-dusk'),('night','05-night'),('day','06-dawn')]:
                btn=page.locator(f'[data-time="{t}"][aria-pressed="true"]')
                btn.wait_for(state='attached',timeout=135000)
                page.wait_for_timeout(3200)
                print(t,weather.get_attribute('title'),saved()['climate'])
                render(name)
                assert btn.count()==1
            weather.click()
            assert page.locator('[data-pace="6"][aria-pressed="true"]').count()==1
            page.locator('[data-pace="1"]').click()
            page.locator('[data-pace="6"]').click()
            weather.locator('span').filter(has_text='避雨中').wait_for(state='attached',timeout=160000)
            page.wait_for_timeout(5100)
            print('automatic weather',weather.get_attribute('title'))
            render('07-weather')
            assert not errors,errors
            print('PASS automatic day and weather + stove')
            browser.close()
            sys.exit(0)
        # Walk the clear central strip in the two-way cottage.
        for n in range(30):
            if not cue.is_hidden() and '打开餐边柜' in title.inner_text():break
            move([['A',2],['',2]])
            if not cue.is_hidden() and '出门' not in title.inner_text():
                for _ in range(6):
                    if '打开餐边柜' in title.inner_text():break
                    page.keyboard.press('ArrowRight')
                    wait_frames()
        choose('打开餐边柜')
        page.keyboard.press('f')
        page.locator('.wa-cupboard').wait_for(timeout=8000)
        page.keyboard.press('ArrowUp')
        wait_frames()
        page.keyboard.press('f')
        wait_frames(3)
        print(check_stock())
        assert check_stock()==[0,4,1,0]
        render('01-cupboard')
        page.keyboard.press('Shift+f')
        wait_frames(3)
        assert check_stock()==[4,0,1,0]
        move([['D',1],['',3]])
        choose('入座用餐')
        page.keyboard.press('f')
        title.filter(has_text='用餐中').wait_for(timeout=8000)
        render('02-meal')
        assert check_stock()==[4,0,0,1]
        if '用餐中' in title.inner_text():
            page.keyboard.press('f')
            wait_frames(3)
        choose('上床睡眠')
        for i,name in enumerate(['03-day','04-dusk','05-night']):
            if i:
                page.keyboard.press('t')
                page.wait_for_timeout(5300)
            render(name)
        choose('上床睡眠')
        page.keyboard.press('f')
        title.filter(has_text='安睡中').wait_for(timeout=8000)
        render('06-sleep')
        title.filter(has_text='安睡中').wait_for(state='hidden',timeout=55000)
        page.wait_for_timeout(5200)
        render('07-morning')
        assert not errors,errors
        assert check_stock()==[4,0,0,1]
        print('PASS cupboard, meal, sleep, sky and real door')
        browser.close()
        sys.exit(0)

    if evening:
        move([['',12]])
        page.set_viewport_size({'width':1080,'height':720})
        render('scene')
        assert not errors, errors
        print('PASS evening room')
        browser.close()
        sys.exit(0)
    page.keyboard.press('i')
    page.locator('.wa-fielddesk').wait_for()
    page.set_viewport_size({'width':1280,'height':800})
    def click(name,group='fp'):
        page.locator(f'[data-{group}="{name}"]').first.click(timeout=20000)
        print(name,flush=True)
    def point(x,z):
        svg=page.locator('.st-plan svg')
        pixel=svg.evaluate('(el,[x,z])=>{const p=new DOMPoint(x,z).matrixTransform(el.getScreenCTM());return [p.x,p.y]}',[x,z])
        page.mouse.click(*pixel)
        print(x,z,page.locator('.st-plan .st-bottom small').inner_text(),flush=True)
    def snap(name):
        page.wait_for_timeout(400)
        page.screenshot(path=album/(name+'.png'))
        print(name,flush=True)
        assert not errors,errors
    def save():
        return page.evaluate("""() => {
          const key='wildark.recovery.v1.';
          const slot=JSON.parse(localStorage.getItem(key+'meta')).activeSlot;
          return JSON.parse(localStorage.getItem(key+'slot'+slot))
        }""")
    def home():
        return save()['snapshot']['homestead']['studios'][0]

    old=home()
    snap('01-before')
    if multi:
        click('clear','st')
        click('plan','st')
        click('addExit')
        point(-3.5,1.25)
        click('door')
        point(-3.5,-.5)
        point(3.5,-.5)
        snap('02-doors')
        assert page.locator('[data-fp="apply"]').is_enabled()
        click('apply')
        assert home()['design']['exits']==[{'edge':2,'at':1.25}]
        click('zone:0','st')
        click('use:lounge','st')
        click('zone:1','st')
        click('use:kitchen','st')
        snap('03-rooms')
        click('set:kitchen','st')
        snap('04-set')
        click('drop','st')
        installed=home()
        print(installed,flush=True)
        assert len(installed['items'])==2 and len(installed['design']['roomStyles'])==2
        assert installed['items'][0]['bundle']==installed['items'][1]['bundle']
        click('undo','st')
        assert home()['items']==[]
        click('redo','st')
        assert home()==installed
        click('magnet','st')
        click('magnet','st')
        click('zone:0','st')
        changed=home()
        snap('05-applied')
    else:
        click('plan','st')
        click('moveDoor')
        point(3.5,0)
        assert '工业地块' in page.locator('.st-plan .st-bottom small').inner_text()
        assert not page.locator('[data-fp="apply"]').is_enabled()
        snap('02-blocked')
        point(-3.5,1.25)
        snap('02-entry')
        click('window')
        click('noPanes')
        click('width1.25')
        for x,z in [(3.5,1),(3.5,-1),(-1.5,-2.5),(1.5,-2.5),(0,2.5)]:
            point(x,z)
        snap('03-windows')
        assert page.locator('[data-fp="apply"]').is_enabled()
        click('apply')
        changed=home()
        print(changed,flush=True)
        assert old['at']==changed['at'] and old['id']==changed['id']
        assert changed['design']['roof']==old['design']['roof']=='gable'
        assert changed['design']['entryWall']=={'edge':2,'at':1.25}
        assert len(changed['design']['windowPlan'])==5
        click('undo','st')
        assert home()==old
        click('redo','st')
        assert home()==changed
        snap('04-after')
    slot=save()
    report=dict(format='wildark.recovery.export',schemaVersion=1,checksum=slot['checksum'],snapshot=slot['snapshot'])
    (root/('.review/Multi-demo.json' if multi else '.review/Retrofit-demo.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2))
    draft=dict(format='wildark.home.1',design=changed['design'],items=changed['items'])
    (root/('.review/Multi-blueprint.json' if multi else '.review/Retrofit-blueprint.json')).write_text(json.dumps(draft,ensure_ascii=False,indent=2))
    click('walk','st')
    click('leave','st')
    page.set_viewport_size({'width':780,'height':510})
    # Walk across the room in world axes using only keys and the in-game map.
    move([['',6]])
    if multi:
        assert '主门' in cue.inner_text()
        press_f('进入松风小屋')
        assert '主门' in cue.inner_text()
        press_f('出门')
        assert '主门' in cue.inner_text()
    for _ in range(14):
        if '出门' in cue.inner_text() and (not multi or '副门' in cue.inner_text()):
            break
        x,z=pos()
        dx,dz=46.25-x,6.6-z
        if abs(dx)>.31:
            key,dist=('A' if dx<0 else 'D'),abs(dx)
        else:
            key,dist=('W' if dz<0 else 'S'),abs(dz)
        move([[key,max(1,min(8,round(dist/.35)))],['',4]])
        print('walk',cue.inner_text(),flush=True)
    if multi: assert '副门' in cue.inner_text()
    assert '出门' in cue.inner_text()
    press_f('进入松风小屋')
    x,z=pos()
    assert abs(x-46.25)<.35 and z>8.5
    render('05-outside')
    press_f('出门')
    x,z=pos()
    assert abs(x-46.25)<.35 and 6.2<z<6.95
    if multi: assert '副门' in cue.inner_text()
    render('06-inside')
    assert home()==changed and not errors,errors
    print('PASS',flush=True)
    browser.close()
