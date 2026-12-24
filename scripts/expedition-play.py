"""Drive the Vite review clock and actual desktop input handlers in a fresh profile.
No writes to simulation state. Each route uses a separate, disposable browser context.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse,json,math,subprocess,os,socket,time
from urllib.request import urlopen
parser=argparse.ArgumentParser()
parser.add_argument("route",choices=["tower","shore","pin"])
parser.add_argument("--out",type=Path,required=True)
args=parser.parse_args()
run=args.out.resolve()
run.mkdir(parents=True,exist_ok=True)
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
    p.set_default_timeout(60000)
    p.goto(url,wait_until='domcontentloaded')
    p.wait_for_function('window.waReview?.ready()')
    entry={'pin':'mine','tower':'deploy','shore':'lake'}[args.route]
    p.locator('#wa-'+entry+'-btn:enabled').click()
    p.wait_for_function('!!document.pointerLockElement')
    def step(n=1):return p.evaluate("n=>waReview.advance(n)",n)
    def snap(key):
        p.evaluate('waReview.advance(3,true)')
        p.screenshot(path=run/(key+'.png'))
        print(key,step(0)["position"])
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

    def receipt():
        return p.evaluate('''()=>{const k='wildark.recovery.v1.';
        if(!localStorage[k+'meta'])return {};
        const snap=JSON.parse(localStorage[k+'slot'+JSON.parse(localStorage[k+'meta']).activeSlot]).snapshot;
        return snap.expedition||{}}''')
    def tap(k):
        key(k,2)
        step(4)
    def track(k):
        tap('j')
        print('handbook',p.locator('dialog[open]').count(),p.locator('[data-stop='+k+']').count())
        p.locator('[data-stop='+k+']').evaluate('el=>el.click()')
        step(4)
        print('tracked',receipt())
        assert receipt()['track']==k
    def aim(k,a,angle):
        tap(k)
        turn(a,angle)
        def button(action,n):
            p.evaluate('([action,button])=>document.pointerLockElement.dispatchEvent(new MouseEvent(action,{bubbles:true,button}))',[action,n])
        button('mousedown',2);step(29)
        button('mousedown',0);step(5);button('mouseup',0);step(6)
        button('mouseup',2);step(19)
        print('cast',k,angle,receipt(),step(0)['position'])
    if args.route=='tower':
        track('ember')
        go(5.5,29.5)
        turn(-1.57,.18)
        step(30)
        snap('south')
        for pitch in [.22,.08,.35,.5]:
            aim('1',-1.82,pitch)
            if receipt().get('hot'):break
        assert receipt().get('hot')
        go(10,25)
        go(17.5,25)
        for pitch in [.23,.35,.12,.5]:
            aim('2',math.pi,pitch)
            if receipt().get('cold'):break
        assert receipt().get('cold')
        go(13.5,27.9)
        turn(math.pi,.09);step(24)
        tap('f')
        print('signal',receipt())
        snap('beacon')
        assert receipt()['beacon']=='pair'
        key('w',13)
        key('Space',6);step(9);key('Space',4);step(42)
        print('lift',step(0)['mode'],step(0)['position'])
        assert step(0)['mode']=='gliding' and step(0)['position'][1]>9
        snap('draft')
    elif args.route=='pin':
        tap('5')
        tap('f')
        print('shaft',receipt())
        assert receipt()['track']=='relay'
        p.screenshot(path=run/'pin.png')
        tap('5')
        tap('o')
        print(p.locator('.wa-outings').inner_html())
        assert p.locator('button[data-outing=relay]').get_attribute('aria-pressed')=='true'
        p.locator('button[data-outing=relay]').evaluate('el=>el.click()')
        step(5)
        print('unpin',receipt(),p.locator('dialog[open]').count())
        assert not receipt().get('track')
        track('relay')
        tap('5')
        assert '取消追踪' in p.locator('body').inner_text()
    else:
        track('relay')
        route([(-32,17),(-43,17),(-43,-19),(-37,-19)])
        turn(3,.25);step(22)
        snap('shore')
        tap('f')
        print('contact',receipt())
        assert receipt()['shore']=='pass'
    assert not errs,errs

try:
    for i in range(120):
        try:
            with urlopen(url,timeout=1):break
        except:time.sleep(.1)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'])
        page=b.new_page(viewport={'width':1280,'height':720},device_scale_factor=1,locale='zh-CN')
        try:play(page)
        except Exception:
            page.screenshot(path=run/'failed.png')
            raise
        b.close()
finally:
    print('runtime errors',errs)
    server.terminate();server.wait()
