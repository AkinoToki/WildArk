"""Drive the Vite review clock and actual desktop input handlers in a fresh profile.
No writes to simulation state. Each route uses a separate, disposable browser context.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse,json,math,subprocess,os,socket,time
from urllib.request import urlopen
parser=argparse.ArgumentParser()
parser.add_argument("route",choices=["loop","ice","factory","ce","ac","ae","survey"])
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
    if args.route in ('ice','ce','ac','ae','survey'):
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
    if args.route=='survey':
        results={}
        for tag,eye,target in [
            ('lookout',[87,-6.6,-11.96],[114,-18.5,-13]),
            ('lab',[95,-10,-35],[79,-10,-35]),
            ('northGate',[118,-10,-38],[145,-10,-38]),
            ('winch',[146,-9.9,-33],[146,-10.1,-41]),
            ('eastSlope',[155,-17,-12],[125,-19,-12]),
            ('valves',[146,-24.4,8.4],[146,-25.3,15.6]),
            ('southGate',[136,-25,11],[113,-24,11]),
            ('lift',[156,-17.5,-11.6],[162,-18.9,-12]),
        ]:
            data=p.evaluate('v=>waReview.mineSurvey(...v)',[eye,target])
            print(tag,data)
            p.screenshot(path=run/(tag+'.png'))
            results[tag]={'eye':eye,'target':target,**data}
        (run/'survey.json').write_text(json.dumps(results,indent=2))
        assert not errs,errs
        return
    entry=[(53.55,-2),(53.55,-27.5),(54.7,-34.88),(61.5,-35),(72,-35),(72,-14),(82,-14)]
    loop=[(80.5,-19),(80.5,-31),(94.17,-31),(94.25,-10),(94.25,8.1),(81.5,8.1),(81.5,-14)]
    if args.route in ('ce','ac','ae'):
        def aim(k,a,angle=.029):
            key(k);step(11)
            turn(a,angle)
            # A native pointer jump from the last title-button click
            # would change aim on locked, headless Chromium. Dispatch the
            # buttons at the current aim through the regular canvas listeners.
            def button(action,n):
                p.evaluate('([action,button])=>document.pointerLockElement.dispatchEvent(new MouseEvent(action,{bubbles:true,button}))',[action,n])
            button('mousedown',2);step(29)
            button('mousedown',0);step(5);button('mouseup',0);step(6)
            button('mouseup',2);step(19)
            print('cast',k,step(0))
        def east_crossing():
            route([(94,-31),(94.1,-38),(103,-38),(137,-38)])
        def south_crossing():
            route([(94.25,8.17),(94.25,12.37),(103,12.37),(121,12.37),(137,10.89)])
        def winch():
            go(141,-34.94);aim('4',0)
            assert 0 < step(0)['rpm'][0] < 42 and '西 停稳' not in p.locator('.wm-meter').inner_text()
            step(8)
            assert step(0)['rpm'][0] == 0
            assert '西 停稳' in p.locator('.wm-meter').inner_text()
            if args.route=='ce':snap('single')
            go(151,-34.94);aim('2',0)
            step(108);assert step()['brake'],step()
            print('braking passed')
        def drain():
            go(151,10.61);aim('1',math.pi)
            go(141,10.61);aim('2',math.pi)
            step(92)
            assert 0<step()['level']<100,step()
            assert '排水' in p.locator('.wm-meter').inner_text()
            if args.route=='ce':
                snap('draining')
                key('5');level=step()['level'];step(200);assert step()['level']==level
                key('5')
            step(245);assert step()['drain'],step()
            assert 'H 井心' in p.locator('.wm-nav').inner_text()
            print('drain passed')
        def reset():
            go(103,-9);turn(-math.pi/2,.08);step(15)
            assert step()['current']=='restore' and step()['spans'] and not step()['power']
            key('f');step(20)
            assert step()['power']
            assert 'D 回程' in p.locator('.wm-nav').inner_text()
            if args.route=='ce':snap('heart')
        def ride():
            go(155,-12);go(160.61,-12);step(9)
            assert step()['current']=='lift'
            key('f');step(75)
            assert step()['ride'] and -20<step()['position'][1]<-8
            if args.route=='ce':snap('ascending')
            step(196)
            print('arrival',step())
            assert step()['current']=='service_bench' and not step()['ride']
            if args.route=='ce':snap('arrival')
        if args.route=='ce':
            snap('begin')
            key('5');snap('plan')
            def selection():return p.locator('.wm-selection').inner_text()
            assert '自动' in selection() and 'A 样本' in selection()
            paused=step(0)
            key('ArrowLeft')
            assert '白晶洞' in selection()
            for _ in range(3):key('ArrowRight')
            assert 'C 卷扬' in selection() and p.locator('.wm-trace').count()==1
            key('Space');assert '4 生息' in p.locator('.wm-list').inner_text()
            snap('details')
            key('Space');assert '4 生息' not in p.locator('.wm-list').inner_text()
            assert step()['position']==paused['position']
            key('5');step(4)
            assert 'C 卷扬' in p.locator('.wm-nav').inner_text() and step()['mode']=='grounded'
            print('map routing, hints and paused input passed')
        route([(82,-14),(80.5,-19),(80.5,-31)])
        if args.route!='ce':
            go(80,-35);turn(-math.pi/2)
            go(86.62,-35);step(110)
            assert step()['solved'];go(86.6,-31)
        if args.route=='ae':
            route([(94.24,-31),(94.24,-10)])
            south_crossing();drain()
            route([(121,12.38),(103,12.38)])
            reset()
            route([(103,-38),(155,-38)])
        else:
            east_crossing();winch()
            if args.route=='ce':
                route([(155,-35),(155,-12),(160.66,-12)])
                key('f');step(12)
                assert not step()['ride'] and not step()['power']
                route([(155,-12),(155,10.9)])
                drain()
                assert not step()['solved']
                route([(121,12.38),(103,12.38)])
                key('5');snap('south');key('5')
                reset()
                key('5');snap('return');key('5')
                route([(103,-38),(94.16,-38),(94.16,-31),(80.5,-31),(80,-35)])
                go(86.61,-35);step(104)
                assert step()['solved']
                key('5');snap('archive');key('5')
                go(86.6,-31);east_crossing();go(155,-38)
            else:
                go(103,-38);reset();go(103,-38);go(155,-38)
        ride()
        st=step()
        p.reload(wait_until='domcontentloaded');p.wait_for_function('window.waReview?.ready()')
        p.locator('#wa-mine-btn:enabled').click();p.wait_for_function('!document.querySelector(".wa-mine-entry")')
        restored=step(40)
        assert all(st[n]==restored[n] for n in ['solved','brake','drain','spans','power'])
        print('mine route and reload passed',args.route)
        assert not errs,errs
        return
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
        try:play(page)
        except Exception:
            page.screenshot(path=run/'failed.png')
            raise
        b.close()
finally:
    print('runtime errors',errs)
    server.terminate();server.wait()
