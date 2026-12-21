"""Drive the Vite review clock and actual desktop input handlers in a fresh profile.
No writes to simulation state. Each route uses a separate, disposable browser context.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse,math,subprocess,os,socket,time
from urllib.request import urlopen
parser=argparse.ArgumentParser()
parser.add_argument("route",choices=["loop","ice","factory"])
parser.add_argument("--out",type=Path,required=True)
args=parser.parse_args()
run=args.out.resolve()
run.mkdir(parents=True,exist_ok=False)
os.chdir(Path(__file__).resolve().parents[1])
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=sock.getsockname()[1]
url='http://127.0.0.1:%s/'%port
server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--mode','review','--host','127.0.0.1','--port',str(port),'--strictPort'])
errs=[]
def play(p):
    p.on('console',lambda m: errs.append(m.text[:200]) if m.type=='error' else None)
    p.on('pageerror',lambda m: errs.append(str(m)[:200]))
    p.set_default_timeout(150000)
    p.goto(url,wait_until='domcontentloaded')
    p.wait_for_function('window.waReview?.ready()')
    if args.route=='ice':
        p.locator('#wa-mine-btn:enabled').click()
        p.wait_for_function('!document.querySelector(".wa-mine-entry")')
    else:
        p.locator('#wa-recovery-btn:enabled').click()
    p.wait_for_function('!!document.pointerLockElement')
    p.wait_for_timeout(270)
    def step(n=1):return p.evaluate("n=>waReview.advance(n)",n)
    def snap(key):
        p.evaluate('waReview.advance(3,true)')
        p.screenshot(path=run/(key+'.png'))
        print(key,step(0))
    def key(k,n=1):
        p.keyboard.down(k); d=step(n);p.keyboard.up(k)
        return d
    def turn(a,pitch=.14):
        v=step(0)
        d=(a-v['yaw']+math.pi)%(2*math.pi)-math.pi
        dx,dy=-d/.0024,(pitch-v['pitch'])/.0024
        p.evaluate('''([x,y])=>{for(let i=0;i<20;i++)window.dispatchEvent(new MouseEvent("mousemove",{movementX:Math.round(x*(i+1)/20)-Math.round(x*i/20),movementY:Math.round(y*(i+1)/20)-Math.round(y*i/20)}))}''',[dx,dy])
        step()
    def go(x,z):
        init=step(0)
        for i in range(16):
            u=step(0);a,y,b=u['position']
            dx,dz=x-a,z-b
            dist=math.hypot(dx,dz)
            if dist<.23:
                print('reach',x,z,round(y,2),u.get('current'),u['mode']);return
            turn(math.atan2(-dx,-dz))
            key('w',max(1,min(85,round(dist*7.2))))
            step(2)
        raise Exception(('blocked',x,z,init,step(0)))
    def route(path):
        for x,z in path: go(x,z)
    step(15)
    print('initial',step())
    entry=[(53.55,-2),(53.55,-27.5),(54.7,-34.88),(61.5,-35),(72,-35),(72,-14),(82,-14)]
    loop=[(80.5,-19),(80.5,-31),(94.17,-31),(94.25,-10),(94.25,8.1),(81.5,8.1),(81.5,-14)]
    if args.route=='factory':
        route(entry[:2])
        go(53.6,-31.8);go(51.34,-31.8);turn(math.pi/2,.23);step(24)
        print("mining approach",step())
        def strike(n):
            key(n);step(7)
            p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))""")
            step(5)
            p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}))""")
            step(14)
        strike('2');strike('3')
        if not step()['pending']:strike('2');strike('3')
        snap('ore')
        assert step()['pending']==1
        key('f');step(8)
        assert step()['pending']==0
        go(53.55,-31.8);route(entry[:2][::-1]);go(53.47,1.32)
        assert step()['current']=='service_bench'
        key('f');step()
        print("picked up and returned",step())
        def click(id):
            p.locator('[data-action='+id+']:visible').first.click(timeout=12000)
            step(2)
        click('trial');click('fac_twin');click('fac_edit')
        step(8)
        vp=p.locator('[data-cell]:visible').first
        print('editor',vp.get_attribute("data-cell",timeout=10000))
        key('t')
        for _ in range(3):key("ArrowUp")
        assert vp.get_attribute('data-cell')=='5,2'
        key('Enter');step(3)
        print('turn',p.locator('.wa-factory-feedback').inner_text())
        assert '已转向水洗分选机' in p.locator('.wa-factory-feedback').inner_text()
        snap('turn')
        for _ in range(3):key('Enter')
        print('restored',p.locator('.wa-factory-feedback').inner_text())
        snap('twins')
        print('editor passed')
        assert not errs,errs
        return
    if args.route=='ice':
        step(30)
        go(82,-14)
        route(loop[:2])
        go(86.15,-30.96)
        key('2');step(8)
        def freeze(index):
            turn(0,.417)
            p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:2}))""");step(26)
            p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))""");step(40)
            print('aim',step(0))
            p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}))""");step(4);p.evaluate("""document.pointerLockElement.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:2}))""");step(30)
            print('ice',index,step(0))
        freeze(1)
        assert 2.98<step()['load']<3.02 and not step()['solved']
        go(88.39,-31.04)
        freeze(2)
        assert 5.98<step()['load']<6.02 and not step()['solved']
        step(94);turn(0,.34);step(23)
        snap('frost')
        assert step()['solved']
        print('ICE passed')
    else:
        route(entry)
        go(94,-11.8);turn(-1.49,.375);step(35);snap('balcony')
        go(82,-14)
        route(loop)
        assert not step()['solved']
        print('forward passed')
        route(loop[::-1])
        print('reverse passed')
        route(entry[::-1])
        assert abs(step()['position'][1])<.1
        print('surface passed')
        route(entry+loop[:2])
        go(80,-35);turn(-math.pi/2)
        go(86.62,-35);step(110);snap('pushed')
        assert step()['solved']
        go(88,-38.6);turn(0);step(21);key('f');snap('read')
    p.reload(wait_until='domcontentloaded');p.wait_for_function('window.waReview?.ready()')
    p.locator('#wa-mine-btn:enabled').click();p.wait_for_function('!document.querySelector(".wa-mine-entry")')
    step(25)
    assert step()['solved']
    print('save and reload passed')
    assert not errs,errs
try:
    for i in range(120):
        try:
            with urlopen(url,timeout=1):break
        except:time.sleep(.1)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'])
        page=b.new_page(viewport={'width':960,'height':540},device_scale_factor=1,locale='zh-CN')
        play(page)
        b.close()
finally:
    print('runtime errors',errs)
    server.terminate();server.wait()
