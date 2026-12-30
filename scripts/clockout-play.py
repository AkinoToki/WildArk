"""python scripts/clockout-play.py http://127.0.0.1:5191/  (Vite --mode review)."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
album=Path('.review/clockout')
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
          NightShift.prototype.tick=function(...args){window.shift44=this;return tick.apply(this,args)};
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
        ev("""([x,z])=>{const a=shift44.player;
          a.position.set(x,0,z);a.velocity.set(0,0,0);a.yaw=0;a.pitch=.22;
          a.camera.position.set(x,2,z+4)}""",[x,z])
        print('stage',step(34)['position'])
    def state():return ev('shift44.world.state.roster')
    def board():
        tap('Enter')
        click('[data-terminal=story]')
    boot()
    sample=Path('.review/Clockout-v1.json').read_text()
    assert ev("""async data=>{
       const {RecoveryStore}=await import('/src/recovery/storage/store.ts');
       return new RecoveryStore(localStorage).importJson(data).ok;
    }""",sample)
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    ev('waReview.advance(1,true)')
    first=ev('shift44.world.state.lastRun')
    def ticket():return ev('shift44.world.state.clockout')
    board()
    choose('收工站')
    shot('01-bell')
    choose('借桌一晚')
    choose('借用住宅')
    assert ticket()['supper']=='home'
    choose('安排最后一班')
    choose('确认排班')
    choose('返回世界备勤')
    step(540)
    stage(101.2,25.4)
    tap('f')
    choose('轮班发车')
    def move(n):
        return ev("""n=>{
          const a=shift44.player,d=shift44.driver;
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
    assert ev('shift44.driver.crew.waiting')
    shot('03-signal')
    tap('f')
    choose('陪巡检员过线')
    board()
    if ev('shift44.driver.crew.charge===3'):choose('护灯 ·')
    choose('继续护送')
    print('yield',move(11))
    assert ev('shift44.driver.crew.pedestrians>0')
    shot('03b-crosswalk')
    answered=False
    for i in range(23):
        info=move(30)
        print('crossing',info)
        if not info[-1]:break
        if i==4:
            print('relief',ev('shift44.driver.crew.reliefShots'))
            shot('03c-relief')
        if ev('shift44.driver.crew.atDoor'):
            assert not ticket()['door']
            assert ev('shift44.driver.crew.rivet.x < shift44.driver.cart.x')
            print('door',loc('#wa-night-shift').inner_text())
            shot('04-line')
            tap('f')
            choose('让禾穗看看队尾')
            answered=True
    print('arrived',ticket())
    assert answered and ticket()['door']=='quiet' and not ticket()['tomorrow']
    shot('05-ticket')
    tap('Escape')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(36)
    stage(112,27)
    ev('waReview.advance(1,true)')
    board()
    assert '收工 √' in loc('#wa-reading').inner_text()
    choose('后天还可以来吗')
    shot('06-seat')
    choose('回到旧城')
    choose('重读第五格')
    choose('重读尾声')
    choose('收好票根')
    assert ticket()['tomorrow']=='far'
    assert first==ev('shift44.world.state.lastRun')
    assert ev('shift44.world.state.homestead.neighbors.shifts')==2
    def district():return ev('shift44.world.state.district')
    def civic():
        board()
        choose('旧城复苏')
    for i in range(3):
        civic()
        if not i:choose('开启自主排班')
        choose('同意领用')
        choose('调拨 · 07 检修院')
        choose('返回世界')
        step(120)
        assert ev("shift44.world.state.homestead.distribution.routes.some(r=>r.to==='post:street'&&r.flight?.amount===2)")
        if not i:
            civic()
            shot('07-district')
            p.set_viewport_size({'width':390,'height':760})
            shot('08-mobile')
            p.set_viewport_size({'width':1280,'height':760})
            choose('暂停排班')
            p.reload(wait_until='domcontentloaded')
            boot()
            click('#wa-east-btn')
            step(42)
            assert not district()['enabled']
            civic()
            choose('开启自主排班')
            choose('返回世界')
        for j in range(7):
            step(480)
            if district()['built']==i+1:break
        print('project',district())
        assert district()['built']==i+1
    civic()
    shot('09-complete')
    choose('暂停排班')
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-east-btn')
    step(42)
    assert district()['built']==3 and ticket()['tomorrow']=='far'
    stage(113.5,25.7)
    shot('10-breakfast')
    stage(106,25.4)
    shot('11-bench')
    assert not errors,errors
    print('passed',ticket())
    b.close()
