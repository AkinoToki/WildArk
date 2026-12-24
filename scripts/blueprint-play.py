"""Offline browser exercise for R40, with a fresh world and no network or fixture save."""
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

album = Path('.review/blueprint40')
album.mkdir(parents=True, exist_ok=True)
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    ctx = browser.new_context(viewport={'width':1280,'height':720}, offline=True,
                              locale='zh-CN', service_workers='block', accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(120000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:100]) if r.url.startswith(('https:', 'http:')) else None)
    # Same SwiftShader optimisation as the neighbourhood walk. Keep the
    # workshop draw calls intact; the outdoor camera is never photographed.
    page.add_init_script("""{
      localStorage.setItem('wildark.graphics.v1',JSON.stringify({pointer:'free',high:false,clouds:false,gi:false,fps:60}));
      const gl=WebGL2RenderingContext.prototype;
      for(const method of ['clear','drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){
        const original=gl[method];
        gl[method]=function(...a){if(this.canvas.closest?.('.st-model'))return original.apply(this,a)};
      }
    }""")
    loc = page.locator
    def st(key):
        loc(f'.wa-studio [data-st="{key}"]').click()
        print(key, flush=True)
    def sheet(key):
        loc(f'.st-print [data-sheet="{key}"]').click()
    def shot(key):
        page.screenshot(path=album/(key+'.png'))
        assert not errors,errors
    def snapshot():
        return page.evaluate("""()=>{
            const k='wildark.recovery.v1.', meta=JSON.parse(localStorage.getItem(k+'meta'));
            return meta && JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead;
        }""")
    page.goto(Path(sys.argv[1]).resolve().as_uri(),wait_until='domcontentloaded')
    loc('#wa-east-btn:enabled').evaluate('el=>el.click()')
    loc('.wa-jar.active').wait_for()
    page.wait_for_timeout(800)
    page.keyboard.press('o')
    loc('[data-book=open]').click()
    loc('[data-book=full]').click()
    st('share')
    box=loc('.st-print textarea')
    doc=lambda:json.loads(box.input_value())
    original=doc()
    assert original['format']=='wildark.home.1' and len(original['items'])==8
    sheet('mirror')
    sheet('1')
    alt=doc()
    assert alt['items'][0]['x']==-original['items'][0]['x'] and alt['design']['palette']==3
    assert loc('.st-print-report svg').is_visible()
    shot('share')
    with page.expect_download() as pending:
        sheet('save')
    path=album/'WildArk-Fireside.json'
    pending.value.save_as(path)
    assert json.loads(path.read_text())==alt
    box.fill('{"snapshot":{"cargo":{"wood":900}}}')
    assert loc('[data-st=import]').is_disabled()
    assert not loc('.st-print-report svg').count()
    loc('.st-print input[type=file]').set_input_files(str(path))
    loc('.st-print-report svg').wait_for()
    assert doc()==alt
    st('import')
    st('undo')
    st('share')
    assert doc()==original
    st('dismiss')
    st('redo')
    st('share')
    assert doc()==alt
    st('dismiss')
    loc('.st-bottom [data-st=room]').click()
    shot('mirrored')
    st('back')
    assert not (snapshot() or {}).get('studios')
    st('site')
    st('build')
    h=snapshot()
    assert len(h['studios'])==1 and h['cargo']['wood']==4 and h['cargo']['brick']==1 and h['cargo']['metal']==2
    house=h['studios'][0]
    assert house['design']==alt['design'] and house['items']==alt['items']
    st('back')
    st('share:'+str(house['id']))
    assert doc()==alt and set(doc())=={'format','design','items'}
    sheet('mirror')
    st('import')
    st('undo')
    assert snapshot()==h
    print('Verified download, invalid file rejection, file reload, undo, redo, actual build payment and read-only sharing')
    browser.close()
    assert not errors,errors
