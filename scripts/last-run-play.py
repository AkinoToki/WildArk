"""python scripts/last-run-play.py http://127.0.0.1:5191/  (Vite --mode review)."""
import os,sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright
album=Path('.review/last-run')
album.mkdir(parents=True,exist_ok=True)
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    p=b.new_page(viewport={'width':1280,'height':760},device_scale_factor=1)
    p.set_default_timeout(60000)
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
          NightShift.prototype.tick=function(...args){window.shift41=this;return tick.apply(this,args)};
        }""")
    def step(n=4):
        return ev('(n)=>waReview.advance(n)',n)
    def click(sel):
        loc(sel).click(timeout=12000)
        step()
    def choose(text):
        print('choose',text,loc('#wa-reading h2').inner_text(timeout=12000))
        click('#wa-reading button:has-text("'+text+'")')
    def shot(id):
        if not ev("!!document.querySelector('dialog[open]')"):ev("waReview.advance(1,true)")
        p.screenshot(path=album/(id+'.png'))
    def tap(key):
        p.keyboard.press(key)
        step()
    def stage(x,z):
        ev("""([x,z])=>{const a=shift41.player;
          a.position.set(x,0,z);a.velocity.set(0,0,0);a.yaw=0;a.pitch=.22;
          a.camera.position.set(x,2,z+4)}""",[x,z])
        print('stage',step(34)['position'])
    def record():
        return ev('shift41.world.state.lastRun')
    boot()
    # Pre-R41 save. Grow and harvest through the existing garden mechanics.
    print('seed',ev("""async()=>{
      const {RecoveryStore}=await import('/src/recovery/storage/store.ts');
      const {createRecoveryWorld,advanceRecovery}=await import('/src/recovery/sim/engine.ts');
      const {newHomestead,place,tend,harvestTicks}=await import('/src/recovery/sim/homestead.ts');
      const s=createRecoveryWorld(),h=s.homestead=newHomestead();
      const at={x:64,y:0,z:28,turn:0};
      place(h,'plot',at,{...at,x:61});
      for(let i=0;i<2;i++){tend(h,h.pieces[0],at);advanceRecovery(s,harvestTicks);tend(h,h.pieces[0],at)}
      return new RecoveryStore(localStorage).save(s);
    }"""))
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-study-open')
    choose('开始本次记录')
    click('#wa-east-btn')
    step(32)
    ev('waReview.advance(1,true)')
    tap('Enter')
    click('[data-terminal=story]')
    shot('01-radio')
    choose('接听')
    choose('记下地址')
    choose('追踪暖窗')
    stage(110,24)
    tap('f')
    tap('f')
    print('lamp',ev('[shift41.lit,shift41.world.state.homestead.cargo.grain]'))
    assert ev('shift41.lit && shift41.world.state.homestead.cargo.grain===0')
    stage(101.2,25.4)
    shot('02-post')
    print(loc('#wa-night-shift').inner_text())
    tap('f')
    choose('握住车把')
    choose('看清两条来路')
    choose('切到原直线')
    assert '时限 180 秒' in loc('#wa-reading').inner_text()
    choose('切到转弯线')
    shot('02b-plan')
    choose('独自护车')
    print(record())
    assert record()['stage']=='parked'
    step(320)
    shot('03-attack')
    tap('Enter')
    t=ev('shift41.driver.status.elapsed')
    step(90)
    assert t==ev('shift41.driver.status.elapsed')
    click('[data-terminal=story]')
    choose('部署桥洞岗')
    assert record()['guard']
    choose('撤下桥洞岗')
    assert not record()['guard']
    choose('继续护送')
    # Do not defend, to expose real contact failures.
    for i in range(11):
        step(300)
        if record()['stage']!='parked':break
    print('after leaks',record())
    assert record()['stage']=='retreat'
    choose('重新整备')
    choose('设桥洞岗发车')
    step(155)
    shot('04-patrol')
    # Automate aiming and following for a full clock run, with normal caster
    # costs, projectile physics and character movement. Never write HP or outcomes.
    for i in range(35):
        if i==7: shot('04a-turn')
        if i==10: shot('04a-corner')
        if i==16: shot('04b-crossing')
        status=ev("""()=>{
          const a=shift41.player,d=shift41.driver;
          const key=(on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code:'KeyD',key:'d'}));
          for(let j=0;j<15&&d.active;j++){
            key(d.cart.x-a.position.x>1);
            const north=a.position.z>22.8;
            window.dispatchEvent(new KeyboardEvent(north?'keydown':'keyup',{code:'KeyW',key:'w'}));
            const unit=d.pool.find(f=>f.body && !f.body.state.destroyed);
            if(unit){
              const pos=a.physics.getBodyPos(unit.body);
              if(pos.distanceTo(a.position)<21){
                a.camera.position.copy(a.position);a.camera.position.y+=1.65;
                a.camera.lookAt(pos);
                a.setPhase('thermal');
                a.caster.update(1/60,{aimHeld:true,lmbReleased:true});
              }
            }
            waReview.advance(20);
          }
          key(false);
          window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW',key:'w'}));
          return [d.status.wave,d.status.elapsed,d.status.threats,d.status.lamps,a.position.x,d.active];
        }""")
        print('run',status)
        if not status[-1]:break
    print('result',record())
    assert record()['stage']=='arrived'
    shot('05-ticket')
    choose('收好票根')
    tap('Enter')
    click('[data-terminal=study]')
    choose('停止记录')
    with p.expect_download() as pending: choose('导出 JSON')
    log=json.loads(pending.value.path().read_text())
    print(log)
    assert all(k in log['firstMs'] for k in ['radio','window','depart','retreat','arrival'])
    assert [t['result'] for t in log['trips']]==['loss','success']
    choose('清除本次记录')
    choose('返回')
    saved=record()
    p.reload(wait_until='domcontentloaded')
    boot()
    click('#wa-continue-btn')
    step(12)
    assert saved==record()
    stage(122,25)
    shot('06-arrived')
    tap('Enter')
    click('[data-terminal=story]')
    assert '票根' in loc('#wa-reading h2').inner_text()
    assert not errors,errors
    print('passed')
    b.close()
