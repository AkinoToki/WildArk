"""python scripts/second-run-play.py http://127.0.0.1:5191/  (Vite --mode review)."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
album=Path('.review/second-run')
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
          NightShift.prototype.tick=function(...args){window.shift42=this;return tick.apply(this,args)};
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
        ev("""([x,z])=>{const a=shift42.player;
          a.position.set(x,0,z);a.velocity.set(0,0,0);a.yaw=0;a.pitch=.22;
          a.camera.position.set(x,2,z+4)}""",[x,z])
        print('stage',step(34)['position'])
    def state():return ev('shift42.world.state.secondRun')
    def board():
        tap('Enter')
        click('[data-terminal=story]')
    boot()
    sample=Path('.review/FirstTrip-v1.json').read_text()
    assert ev("""async data=>{
       const {RecoveryStore}=await import('/src/recovery/storage/store.ts');
       localStorage.setItem('wildark.guide.v1','1');
       localStorage.setItem('wildark.records.v1',JSON.stringify({astraCleared:true}));
       return new RecoveryStore(localStorage).importJson(data).ok;
    }""",sample)
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    loc('.wa-guide').wait_for(state='attached')
    first=ev('shift42.world.state.lastRun')
    board()
    choose('下一趟')
    choose('追踪次班候车牌')
    stage(101.2,25.4)
    shot('01-departure')
    tap('f')
    choose('独自折返')
    tap('Escape')
    step(20)
    assert ev('!shift42.driver.active') and state()['stage']=='ready'
    tap('f')
    choose('管理员')
    click('[aria-label="执盾岗 桥洞 A 部署"]')
    click('[aria-label="瞭望岗 东巷 B 部署"]')
    assert ev('shift42.driver.crew.dp')==0
    shot('02-squad')
    p.set_viewport_size({'width':375,'height':667})
    shot('03-small')
    assert ev("document.querySelector('#wa-reading').scrollWidth<=document.querySelector('#wa-reading').clientWidth")
    p.set_viewport_size({'width':1280,'height':760})
    choose('换班')
    choose('Astra')
    assert state()['partner']=='astra'
    choose('次班发车')
    step(90)
    board()
    choose('撤回整队')
    choose('重新整备')
    choose('管理员')
    click('[aria-label="执盾岗 桥洞 A 部署"]')
    click('[aria-label="瞭望岗 东巷 B 部署"]')
    choose('次班发车')
    tap('u')
    assert ev("shift42.driver.crew.backup==='amiya'")
    tap('u')
    assert ev("shift42.driver.crew.backup==='guide'")
    # Run the native game clock, normal movement and timed melee without
    # editing triggers, actors, charge, AI health, cart positions or lamps.
    def move(n):
        return ev("""n=>{
          const a=shift42.player,d=shift42.driver;
          const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code.slice(-1).toLowerCase()}));
          for(let j=0;j<n && d.active;j++){
            const dest=d.crew.waiting?d.crew.rivet:d.cart;
            const dx=dest.x-a.position.x,dz=dest.z-a.position.z;
            key('KeyD',dx>.68);key('KeyA',dx<-.68);
            key('KeyW',dz<-1.65);key('KeyS',dz>-.65);
            if(j%4===0&&d.pool.some(f=>f.body && !f.body.state.destroyed && a.physics.getBodyPos(f.body).distanceTo(a.position)<4))
              a.caster.update(1/60,{lmbReleased:true,lmbHoldDuration:.55});
            waReview.advance(10);
          }
          for(const code of ['KeyD','KeyA','KeyW','KeyS'])key(code,false);
          return [Math.round(d.status.elapsed),d.status.lamps, ...a.position.toArray(),d.handover?.charge,d.handover?.rivet.x,d.active];
        }""",n)
    for i in range(6):print('approach',move(30))
    print('near',loc('#wa-night-shift').inner_text())
    assert ev('shift42.driver.crew.waiting')
    tap('Space')
    step(25)
    assert ev('shift42.driver.crew.flank')
    step(58)
    shot('04-tail')
    tap('f')
    choose('查看调度')
    print('charge',ev('shift42.driver.crew.charge'))
    assert ev('shift42.driver.crew.checked')
    assert ev('shift42.driver.crew.charge===3')
    choose('护灯 ·')
    assert ev('shift42.driver.crew.reserve')
    choose('继续护送')
    for i in range(18):
        info=move(30)
        print('crossing',info)
        if not info[-1]:break
        if i==1:shot('05-escort')
        if i==11:shot('06-end')
    print('result',state())
    assert state()['stage']=='kitchen'
    shot('07-supper')
    tap('Escape')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-continue-btn')
    board()
    choose('挽起袖子洗锅')
    assert state()['ending']=='wash'
    assert first==ev('shift42.world.state.lastRun')
    choose('收好回信')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-continue-btn')
    assert first==ev('shift42.world.state.lastRun') and state()['ending']=='wash'
    board()
    choose('重读 · 手套')
    assert '趁热' in loc('#wa-reading').inner_text()
    assert not errors,errors
    print('passed',state())
    b.close()
