"""python scripts/roster-play.py http://127.0.0.1:5191/  (Vite --mode review)."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
album=Path('.review/roster')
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
          NightShift.prototype.tick=function(...args){window.shift43=this;return tick.apply(this,args)};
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
        ev("""([x,z])=>{const a=shift43.player;
          a.position.set(x,0,z);a.velocity.set(0,0,0);a.yaw=0;a.pitch=.22;
          a.camera.position.set(x,2,z+4)}""",[x,z])
        print('stage',step(34)['position'])
    def state():return ev('shift43.world.state.roster')
    def board():
        tap('Enter')
        click('[data-terminal=story]')
    boot()
    sample=Path('.review/SecondTrip-v1.json').read_text()
    assert ev("""async data=>{
       const {RecoveryStore}=await import('/src/recovery/storage/store.ts');
       return new RecoveryStore(localStorage).importJson(data).ok;
    }""",sample)
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    ev('waReview.advance(1,true)')
    first=ev('shift43.world.state.secondRun')
    board()
    choose('旧城排班')
    choose('打开排班表')
    def pick(name):
        click('[aria-label="'+name+'"]')
    pick('炉房收尾 街坊志愿者')
    pick('领料方式 东巷挡板')
    assert '洗矿压砖' in loc('#wa-reading').inner_text()
    shot('01-choose')
    pick('领料方式 步行分流')
    assert state()['crew']['kitchen']=='helper'
    p.set_viewport_size({'width':375,'height':667})
    shot('02-small')
    assert ev("document.querySelector('#wa-reading article').scrollWidth<=document.querySelector('#wa-reading article').clientWidth")
    p.set_viewport_size({'width':1280,'height':760})
    choose('确认排班')
    frozen=ev('shift43.world.state.header.tick')
    step(90)
    assert frozen==ev('shift43.world.state.header.tick')
    choose('返回世界备勤')
    step(230)
    saved=state()
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(20)
    assert state()==saved
    stage(101.2,25.4)
    tap('f')
    assert '备勤中' in loc('#wa-reading h2').inner_text()
    choose('返回世界备勤')
    step(610)
    print('ready',state(),loc('#wa-night-shift').inner_text())
    tap('f')
    choose('轮班发车')
    step(10)
    board()
    choose('撤回整队')
    choose('查看班次')
    choose('轮班发车')
    def move(n):
        return ev("""n=>{
          const a=shift43.player,d=shift43.driver;
          const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code.slice(-1).toLowerCase()}));
          for(let j=0;j<n && d.active;j++){
            const dest=d.crew.waiting?d.crew.meeting:d.cart;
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
    for i in range(4):print('approach',move(30))
    print('signal',loc('#wa-night-shift').inner_text())
    assert ev('shift43.driver.crew.waiting')
    shot('03-signal')
    tap('f')
    choose('陪巡检员过线')
    board()
    if ev('shift43.driver.crew.charge===3'):choose('护灯 ·')
    choose('继续护送')
    print('yield',move(11))
    assert ev('shift43.driver.crew.pedestrians>0')
    shot('03b-crosswalk')
    for i in range(20):
        info=move(30)
        print('crossing',info)
        if not info[-1]:break
        if i==5:shot('04-cart')
    print('arrived',state())
    assert state()['stage']=='bell'
    shot('05-bell')
    tap('Escape')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-continue-btn')
    ev('waReview.advance(1,true)')
    board()
    choose('让我看看您的手')
    assert state()['reply']=='gentle'
    shot('06-receipt')
    assert first==ev('shift43.world.state.secondRun')
    choose('再排一班')
    assert state()['trips']==1
    assert ev('shift43.world.state.homestead.neighbors.shifts')==1
    tap('Escape')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-continue-btn')
    assert state()['trips']==1 and state()['reply']=='gentle'
    assert not errors,errors
    print('passed',state())
    b.close()
