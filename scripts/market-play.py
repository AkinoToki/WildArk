"""python scripts/market-play.py http://127.0.0.1:5191/  (Vite --mode review)."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
album=Path('.review/market')
album.mkdir(parents=True,exist_ok=True)
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    p=b.new_page(viewport={'width':1280,'height':760},device_scale_factor=1)
    p.set_default_timeout(120000)
    p.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',e)))
    p.add_init_script("localStorage.setItem('wildark.graphics.v1', JSON.stringify({pointer:'free',high:false,clouds:false,gi:false,fps:0}))")
    p.goto(sys.argv[1],wait_until='domcontentloaded')
    ev=p.evaluate
    loc=p.locator
    def boot():
        p.wait_for_function('window.waReview?.ready()')
        # Observe only the development module. All inputs go through the game.
        ev("""async()=>{
          const {NightShift}=await import('/src/story/NightShift.ts');
          const tick=NightShift.prototype.tick;
          NightShift.prototype.tick=function(...args){window.shift45=this;return tick.apply(this,args)};
        }""")
    def step(n=4):
        return ev('(n)=>waReview.advance(n)',n)
    def click(sel):
        loc(sel).click(timeout=30000)
        step()
    def choose(text):
        print('choose',text,loc('#wa-reading h2').inner_text(timeout=30000))
        click('#wa-reading button:has-text("'+text+'")')
    def shot(id):
        if not ev("!!document.querySelector('dialog[open]')"):ev("waReview.advance(1,true)")
        p.screenshot(path=album/(id+'.png'))
    def tap(key):
        p.keyboard.press(key)
        step()
    def stage(x,z):
        ev("""([x,z])=>{const a=shift45.player;
          a.position.set(x,0,z);a.velocity.set(0,0,0);a.yaw=0;a.pitch=.22;
          a.camera.position.set(x,2,z+4)}""",[x,z])
        print('stage',step(34)['position'])
    def state():return ev('shift45.world.state.roster')
    def board():
        tap('Enter')
        click('[data-terminal=story]')
    boot()
    sample=Path('.review/Market-v1.json').read_text()
    assert ev("""async data=>{
       const {RecoveryStore}=await import('/src/recovery/storage/store.ts');
       return new RecoveryStore(localStorage).importJson(data).ok;
    }""",sample)
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    ev('waReview.advance(1,true)')
    def market():return ev('shift45.world.state.homestead.neighbors.market')
    def kitchen():
        print('F',loc('#wa-night-shift').inner_text())
        tap('f')
        assert loc('#wa-reading h2').inner_text(timeout=8000)=='共用早餐摊'
    stage(113.85,21.35)
    shot('01-counter')
    kitchen()
    choose('开启自主排班')
    choose('订三锅')
    choose('再发 · 07')
    shot('02-order')
    choose('返回世界')
    step(840)
    print('midpot',market())
    assert market()['work']>0
    kitchen()
    shot('03-stove')
    choose('交班簿')
    choose('暂停排班')
    paused=market()
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    stage(113.85,21.35)
    assert paused==market()
    kitchen()
    choose('开启自主排班')
    choose('返回世界')
    for i in range(2):
        for j in range(10):
            if market()['cooked']>i:break
            step(210)
        assert market()['cooked']==i+1,market()
        print('served',market())
        if i==0:
            stage(106,21.3)
            shot('04-bench')
            kitchen()
            click('#wa-reading footer button:text-is("吃一碗")')
            assert market()['eaten']==1 and ev('shift45.world.state.homestead.neighbors.fed')>0
            choose('再发 · 07')
            choose('返回世界')
            stage(113.85,21.35)
    kitchen()
    choose('请街坊吃一碗')
    assert market()['shared']==1
    choose('撤销待开')
    shot('05-credit')
    p.set_viewport_size({'width':390,'height':760})
    shot('06-narrow')
    p.set_viewport_size({'width':1280,'height':760})
    choose('返回世界')
    click('[data-time=night]')
    step(120)
    stage(114.35,22.4)
    shot('07-night')
    assert market()['queued']==0
    assert ev('shift45.world.state.homestead.distribution.routes.length')==3
    assert ev('shift45.world.state.homestead.distribution.stores.depot.grain')==2
    assert not errors,errors
    print('market passed',market())
    b.close()
