"""Check each offline or web sample from the title, starting with a real, unrelated save."""
from pathlib import Path
import os,sys
from playwright.sync_api import sync_playwright
root=Path('.review/desk')
root.mkdir(exist_ok=True,parents=True)
web=sys.argv[1].startswith(('https://','http://'))
file=sys.argv[1] if web else Path(sys.argv[1]).resolve().as_uri()
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=b.new_page(offline=not web,viewport={'width':1440,'height':850},device_scale_factor=1,locale='zh-CN')
    page.set_default_timeout(60000)
    page.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',e)))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) and not (web and r.url.startswith(file)) else None)
    # SwiftShader: omit redundant draws between interactions, leave rAF and simulation active.
    page.add_init_script("""{
      const gl=WebGL2RenderingContext.prototype;
      for(const method of ['clear','drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){
        const original=gl[method];
        gl[method]=function(...args){if(window.paint)return original.apply(this,args)};
      }
      if(!localStorage.getItem('wildark.recovery.v1.meta')){
        const s=FIXTURE;
        localStorage.setItem('wildark.recovery.v1.slot0',JSON.stringify({checksum:s.checksum,snapshot:s.snapshot}));
        localStorage.setItem('wildark.recovery.v1.meta',JSON.stringify({activeSlot:0,revision:s.snapshot.header.revision,schemaVersion:1,tabId:'r47'}));
      }
      localStorage.setItem('wildark.graphics.v1',JSON.stringify({pointer:'free',high:true,clouds:true,gi:false,fps:60}));
    }""".replace('FIXTURE',Path('src/offline/samples/Workshop-v1.json').read_text()))
    loc=page.locator
    ev=page.evaluate
    def saved():
        return ev("JSON.stringify(Object.entries(localStorage).filter(([k])=>k!=='wildark.graphics.v1').sort())")
    def tap(key):page.keyboard.press(key)
    def click(selector):
        loc(selector).click()
    def shot(name):page.screenshot(path=root/(name+'.png'))
    def wait(n=8):
        ev("async n=>{while(n--)await new Promise(requestAnimationFrame)}",n)
    page.goto(file,wait_until='domcontentloaded')
    loc('#wa-continue-btn:enabled').wait_for()
    original=saved()
    if web:
        assert not ev("performance.getEntriesByType('resource').some(e=>/-v1-[^/]+[.]js/.test(e.name))")
    print('Initial',loc('.wa-continue').inner_text())
    for i in (map(int,sys.argv[2:]) if len(sys.argv)>2 else range(7)):
        loc('#wa-continue-btn:enabled').wait_for()
        assert not ev("!!window.waReview")
        click('#wa-sample-open')
        if i==0 and 'R47_ALBUM' in os.environ:
            ev("window.paint=true");wait(2);ev("window.paint=false");shot('01-stages')
        print('pick',i,loc('#wa-samples section b').nth(i).text_content())
        with page.expect_navigation(wait_until='domcontentloaded'):
            loc('#wa-samples section button').nth(i).click()
        loc('#wa-continue-btn:enabled').wait_for()
        print('selected',loc('.wa-continue').inner_text(),loc('#wa-continue-btn').inner_text())
        assert '进入试玩' in loc('#wa-continue-btn').inner_text()
        assert '临时试玩' in loc('.wa-continue').inner_text()
        click('#wa-continue-btn')
        loc('.wa-jar.active').wait_for();wait(25)
        tap('f')
        loc('#wa-reading[open]').wait_for(timeout=30000)
        opened=loc('#wa-reading h2').inner_text()
        print('opened',opened)
        assert opened==['栈桥的另一端','两只空饭盒','把前队交给谁','还差一块砖','还差一块砖','最后半声铃','共用早餐摊'][i]
        if i==0:
            click('.wa-junction button:nth-child(2)');wait()
            tap('j');loc('[data-stop=golf][aria-current=step]').wait_for(timeout=12000);tap('Escape')
        elif i==1:
            for text in ['握住车把','看清两条来路','切到原直线','独自护车']:
                click('#wa-reading button:has-text("'+text+'")')
            wait(12)
            print('old',loc('#wa-night-shift').inner_text())
            assert '首趟' in loc('#wa-night-shift').inner_text()
        else:tap('Escape')
        wait(4)
        assert original==saved(), 'unexpected save write'
        with page.expect_navigation(wait_until='domcontentloaded'):
            click('#wa-sample-back')
        loc('#wa-continue-btn:enabled').wait_for()
        assert '临时试玩' not in loc('.wa-continue').inner_text() and original==saved()
    assert not errors,errors
    print('PASS selected scenarios and formal save isolation')
    b.close()
