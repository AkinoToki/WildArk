"""Offline regression. --journey adds two walks with scripts/rekindle-state.ts saves."""
from pathlib import Path
import math
import os
import sys
from playwright.sync_api import sync_playwright

source=Path(sys.argv[1]).resolve().as_uri()
album=Path('.review/rekindle')
album.mkdir(parents=True, exist_ok=True)
errors=[]
def play(browser, route,visit=None):
    context=browser.new_context(viewport={'width':1280,'height':760},offline=True,
        device_scale_factor=float(os.getenv('SUPPER_DPR','0.8')),locale='zh-CN',service_workers='block')
    page=context.new_page()
    page.set_default_timeout(150000)
    page.on('pageerror',lambda e: (errors.append(str(e)), print(str(e))))
    page.on('request',lambda req: errors.append(req.url[:120]) if req.url.startswith(('https:', 'http:')) else None)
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
    page.add_init_script("localStorage.setItem('wildark.graphics.v1', JSON.stringify({pointer:'free',high:false,clouds:false,gi:false,fps:60}))")
    if route:
        fixture=Path('.review/'+route+('36.json' if visit else '35.json')).read_text()
        page.add_init_script("""if(!localStorage.getItem('wildark.recovery.v1.meta')){
          const sample=FIXTURE;
          localStorage.setItem('wildark.recovery.v1.slot0',JSON.stringify({checksum:sample.checksum,snapshot:sample.snapshot}));
          localStorage.setItem('wildark.recovery.v1.meta',JSON.stringify({activeSlot:0,revision:sample.snapshot.header.revision,schemaVersion:1,tabId:'test35'}));
        }""".replace('FIXTURE',fixture))
    def shot(name,draw=False):
        if '--ci' in sys.argv:return
        if draw:
            page.evaluate("""async()=>{
              window.supperDraws=0; window.supperFrame=true;
              for(let n=0;n<40&&!window.supperDraws;n++)await new Promise(requestAnimationFrame);
              window.supperFrame=false;
              if (!window.supperDraws) throw Error('No draws');
            }""")
        page.screenshot(path=album/(name+'.png'),timeout=90000)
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

    def wait(n=5):move([['',n]])
    def tap(k):
        page.keyboard.press(k)
        wait()
    loc=page.locator
    def click(selector):
        loc(selector).click()
        wait()
    def start(key):
        loc('#wa-'+key+'-btn:enabled').evaluate('el=>el.click()')
        loc('.wa-jar.active').wait_for()
        wait(10)
    def save():
        return page.evaluate("""()=>{const k='wildark.recovery.v1.';
        return JSON.parse(localStorage[k+'slot'+JSON.parse(localStorage[k+'meta']).activeSlot]).snapshot}""")
    def letter():
        tap('o')
        loc('.wa-town').wait_for()
        print(loc('.wa-town').inner_text())
    try:
        page.goto(source, wait_until='domcontentloaded')
        if visit:
            visit(page,route,start,tap,wait,click,move,pos,save,shot)
        elif not route:
            loc('#wa-deploy-btn:enabled').wait_for()
            # Exercise the public controls in the built file, before writing a world.
            style=loc('#wa-pixel-mode')
            toggle=loc('#wa-pixels')
            initial=style.input_value()
            assert initial=='table' and toggle.get_attribute('aria-pressed')=='true'
            toggle.evaluate('el=>el.click()')
            wait(3)
            assert toggle.get_attribute('aria-pressed')==str(initial=='off').lower()
            toggle.evaluate('el=>el.click()')
            wait(3)
            assert style.input_value()==initial
            print('Pixel display round-trip',initial)
            start('journey')
            assert 'WASD 移动' in loc('body').inner_text()
            move([['W',20]])
            tap('2')
            jar=loc('.wa-jar.active')
            assert '凝霜' in jar.inner_text()
            page.mouse.move(640,380)
            page.mouse.down(button='right')
            wait()
            page.mouse.down()
            wait(3)
            page.mouse.up()
            wait(3)
            page.mouse.up(button='right')
            print('cast',jar.inner_text())
            assert int(jar.get_attribute('aria-valuenow'))<100
            shot('first',True)
            page.set_viewport_size({'width':720,'height':640})
            tap('j')
            loc('[data-stop][aria-current=step]').wait_for()
            shot('journal')
            assert ' m' in loc('[data-stop][aria-current=step]').inner_text()
            loc('[data-stop=window]').focus()
            tap('Enter')
            page.set_viewport_size({'width':1280,'height':760})
            letter()
            click('[data-window=store]')
            assert save()['homestead']['windowRoute']=='store'
            shot('letter')
            tap('Escape')
            tap('Backspace')
            loc('[data-guard=cancel]').wait_for()
            click('[data-guard=cancel]')
            print('reset cancelled')
            page.reload()
            loc('#wa-continue-btn:enabled').wait_for()
            assert '上次保存' in loc('.wa-continue').inner_text()
            shot('resume',True)
            start('continue')
            letter()
            assert loc('[data-window=store]').get_attribute('aria-pressed')=='true'
            tap('Escape')
            tap('f')
            click('[data-action=storm_trial]')
            loc('.wa-order').wait_for()
            wait(12)
            tap('Insert')
            assert '2F 淋浴间' in loc('.wa-field-cue').inner_text()
            shot('repair',True)
            tap('[')
            tap(']')
            loc('[data-guard=cancel]').wait_for()
            click('[data-guard=cancel]')
            assert loc('.wa-order').is_visible()
            tap(']')
            click('[data-guard=save]')
            loc('.wa-order').wait_for(state='hidden')
            assert save()['homestead']['windowRoute']=='store'
            assert page.evaluate("!!localStorage.getItem('wildark.trial.storm.v1')")
            print('Fresh game, spell, objective, reset, resume, leak navigation and checkpoint passed')
        else:
            start('east')
            letter()
            if route=='store':
                click('[data-window=pack]')
                assert save()['ecology']['stock']['grain']==1
            click('[data-window=deliver]')
            assert save()['homestead']['cargo']['grain']==4
            # Read the player's position through the ordinary survey map.
            # Aim for the open avenue, then close the last few metres.
            x,z=pos()
            pace=.32
            for i in range(23):
                dx,dz=110-x,24-z
                if math.hypot(dx,dz)<2.55:break
                if x<70 and z>23:keys,distance='W',min((z-21.5)/.66,15)
                elif dx>0 and abs(dz)<dx*.4 and z<26:keys,distance='WD',dx
                else:
                    directions=dict(W=(.75,-.66),WD=(1,.065),D=(.66,.75),SD=(-.065,1),
                                    S=(-.75,.66),SA=(-1,-.065),A=(-.66,-.75),WA=(.065,-1))
                    keys=max(directions,key=lambda k:dx*directions[k][0]+dz*directions[k][1])
                    distance=math.hypot(dx,dz)
                frames=max(5,min(78,round(.85*distance/pace)))
                move([[keys,frames],['',6]])
                nx,nz=pos()
                pace=max(.13,min(.41,math.hypot(nx-x,nz-z)/frames))
                x,z=nx,nz
            wait()
            cue=loc('.wa-field-cue')
            print(route, cue.inner_text())
            assert cue.is_visible() and '取用补给' in cue.inner_text() and '旧城暖窗' in cue.inner_text()
            tap('f')
            assert cue.is_visible() and '修复' in cue.inner_text() and '交付' in cue.inner_text() and save()['homestead']['cargo']['grain']==4
            tap('f')
            h=save()['homestead']
            assert h['stops'][1]['restored'] and h['cargo']['grain']==0 and 'windowRoute' not in h
            tap('f')
            assert save()['homestead']['cargo']==h['cargo']
            if route=='garden':shot('old-town',True)
            letter()
            assert loc('.wa-town').get_attribute('data-lit')=='true'
            if route=='garden':shot('reply')
            page.reload()
            start('continue')
            letter()
            assert '旧城回信' in loc('.wa-town').inner_text()
            assert save()['homestead']['cargo']==h['cargo']
            print(route,'delivered exactly four, reloaded and verified reply')
    except Exception:
        print(loc('body').inner_text()[-650:])
        raise
    finally:context.close()
def check_ticket(page,route,start,tap,wait,click,move,pos,save,shot):
    """Import a legacy world through the normal desk rather than seeding browser storage."""
    loc=page.locator
    start('recovery')
    tap('f')
    click('[data-action=tab_save]')
    loc('[data-ref=io-box]').fill(Path('.review/FirstTrip-v1.json').read_text())
    click('[data-action=import_json]')
    print('preview',loc('[data-ref=summary]').inner_text())
    click('[data-action=apply_json]')
    data=save()
    assert data['lastRun']['stage']=='arrived' and 'secondRun' not in data
    def reopen():
        page.reload(wait_until='domcontentloaded')
        start('east')
        tap('Enter')
        click('[data-terminal=story]')
    def option(text):
        click('#wa-reading button:has-text("'+text+'")')
    reopen()
    option('下一趟')
    option('追踪次班候车牌')
    assert '候车牌' in loc('#wa-night-shift').inner_text()
    assert save()['lastRun']==data['lastRun'] and save()['secondRun']=={'stage':'ready','partner':'solo'}
    reopen()
    assert '从队尾看' in loc('#wa-reading h2').inner_text()
    option('追踪次班候车牌')
    tap('Enter')
    click('[data-terminal=study]')
    assert '默认关闭' in loc('#wa-reading').inner_text()
    print('offline R41 import, second shift, reload and privacy passed')

def check_roster(page,route,start,tap,wait,click,move,pos,save,shot):
    loc=page.locator
    start('recovery')
    tap('f')
    click('[data-action=tab_save]')
    market='--market' in sys.argv
    after='--district' in sys.argv or market
    last='--clockout' in sys.argv or after
    sample='Market' if market else 'District' if after else 'Clockout' if last else 'Workshop'
    loc('[data-ref=io-box]').fill(Path('.review/'+sample+'-v1.json').read_text())
    click('[data-action=import_json]')
    print('preview',loc('[data-ref=summary]').inner_text())
    click('[data-action=apply_json]')
    old=save()
    assert old['secondRun']['stage']=='closed' and ('roster' in old)==last
    def option(text):click('#wa-reading button:has-text("'+text+'")')
    def story():
        tap('Enter')
        click('[data-terminal=story]')
    def east():
        page.reload(wait_until='domcontentloaded')
        start('east')
    east()
    if market:
        assert old['district']['built']==3 and 'market' not in old['homestead']['neighbors']
        story()
        option('早餐摊')
        option('订三锅')
        option('再发 · 07')
        data=save()
        assert data['homestead']['neighbors']['market']['queued']==3
        assert len(data['homestead']['distribution']['routes'])==3
        east()
        story()
        option('早餐摊')
        option('撤销待开')
        data=save()
        assert data['homestead']['neighbors']['market']['queued']==0
        assert data['clockout']==old['clockout'] and not data['district']['enabled']
        print('R45 market, existing line, reload and cancellation passed')
        return
    if after:
        assert old['clockout']['tomorrow']=='seat' and 'district' not in old
        story()
        option('旧城复苏')
        option('开启自主排班')
        option('同意领用')
        option('调拨 · 07 检修院')
        net=save()['homestead']['distribution']
        assert net['routes'][0]['to']=='post:street' and net['routes'][0]['item']=='wood'
        option('暂停排班')
        east()
        story()
        option('旧城复苏')
        d=save()['district']
        assert d['approved'] and not d['enabled'] and d['work']==0
        assert save()['clockout']==old['clockout']
        print('R44 offline district, first dispatch, pause and reload passed')
        return
    if last:
        assert 'clockout' not in old
        story()
        option('收工站')
        option('提前取餐')
        option('安排最后一班')
        option('确认排班')
        data=save()
        assert data['clockout']['supper']=='bread' and data['roster']['stage']=='booked'
        east()
        story()
        option('撤班改排')
        current=save()
        assert current['clockout']==data['clockout'] and current['roster']['stage']=='draft'
        assert current['lastRun']==old['lastRun'] and current['homestead']['neighbors']['shifts']==1
        assert current['homestead']['distribution']['stores']==old['homestead']['distribution']['stores']
        print('R43 offline import, bread, reload and cancellation passed')
        return
    tap('Enter')
    click('[data-terminal=home]')
    click('[data-book=redeem]')
    assert save()['homestead']['neighbors']['redeemed']==1
    tap('Escape')
    story()
    option('旧城排班')
    option('打开排班表')
    click('[aria-label="领料方式 东巷挡板"]')
    option('发货 ·')
    option('确认出库')
    data=save()
    def spent(s):
        transfers=s['homestead']['ledger']['transfers']
        return [transfers[k]-old['homestead']['ledger']['transfers'][k] for k in ['fe','roadBrick']]
    assert spent(data)==[1,1] and data['roster']['kits']==1
    assert '在途' in loc('#wa-reading').inner_text()
    print('crate dispatched',data['roster'])
    stamp=data['roster']['shipped']
    east()
    story()
    assert '在途' in loc('#wa-reading').inner_text()
    assert save()['roster']['shipped']==stamp and spent(save())==[1,1]
    print('reload in transit, ticket unchanged')
    option('返回世界等货')
    page.wait_for_function("""start=>{const k='wildark.recovery.v1.';
        const slot=JSON.parse(localStorage[k+'meta']).activeSlot;
        return JSON.parse(localStorage[k+'slot'+slot]).snapshot.header.tick>=start+120;}""",arg=stamp)
    story()
    assert '挡板已签收' in loc('#wa-reading').inner_text()
    option('确认排班')
    booked=save()
    assert booked['roster']['meal'] and booked['roster']['stage']=='booked'
    assert booked['secondRun']==old['secondRun'] and spent(booked)==[1,1]
    east()
    story()
    option('撤班改排')
    assert spent(save())==[1,1] and save()['roster']['shipped']==stamp
    print('R42 offline import, residential credit, in-flight reload, receipt, hot meal and cancellation passed')

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
        args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    if any(k in sys.argv for k in ('--roster','--clockout','--district','--market')):play(browser,None,check_roster)
    elif '--tickets' in sys.argv:play(browser,None,check_ticket)
    elif '--neighbors' in sys.argv:
        from house_visit import visit
        for area in ('home','street','build','after'):
            if '--area' not in sys.argv or area==sys.argv[sys.argv.index('--area')+1]:
                play(browser, area if area!='build' else None,visit)
    elif '--only-walk' not in sys.argv:play(browser,None)
    if '--journey' in sys.argv:
        for route in ('garden','store'):play(browser,route)
    browser.close()
    assert not errors, errors
