"""Local Playwright checks. Only public UI actions drive the game."""
from pathlib import Path
import os, json, math, time, re, threading, http.server, functools
from contextlib import contextmanager
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parents[1]
WORK = HERE
REPORTS = HERE / ".review"

class Web(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

@contextmanager
def game(build, album, width=1280, height=720, web=False):
    target = Path(build)
    if not target.is_absolute():
        target = WORK / build
    results = REPORTS / album
    results.mkdir(parents=True,exist_ok=False)
    httpd = None
    if web:
        httpd = http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Web,directory=str(target)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{httpd.server_port}/"
    else:
        url = target.as_uri()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
        context = browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,
            locale="zh-CN",offline=not web,service_workers="block")
        page = context.new_page()
        page.set_default_timeout(15000)
        log = {"browser":browser.version, "resolution":[width,height], "web":web, "errors":[],
            "warnings":[], "external":[], "sockets":[], "checks":[]}
        def request(r):
            if r.url.startswith(("http:","https:")) and (not web or not r.url.startswith(url)):
                log["external"].append(r.url[:200])
        def console(m):
            if m.type == "error" or re.search(r"shader error|INVALID_OPERATION|context lost", m.text,re.I):
                log["errors"].append(m.text[:800])
            elif m.type == "warning":
                log["warnings"].append(m.text[:250])
        page.on("pageerror", lambda e:log["errors"].append(str(e)[:1000]))
        page.on("console", console)
        page.on("request",request)
        page.on("websocket", lambda ws:log["sockets"].append(ws.url))
        try:
            page.goto(url,wait_until="domcontentloaded",timeout=90000)
            page.locator("#wa-deploy-btn:enabled").wait_for(timeout=90000)
            page.wait_for_timeout(650)
            log["gpu"] = page.evaluate("""() => {const gl = document.querySelector('canvas').getContext('webgl2');
            return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}""")
            if web:
                log["requests"] = page.evaluate("""() => [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].filter(r=>r.name.startsWith('http')).map(r=>[r.name.split('/').pop(),r.encodedBodySize,r.transferSize])""")
                print("title bytes",sum(row[1] for row in log["requests"]),len(log["requests"]))
            yield Play(page,results,log)
        except Exception:
            page.screenshot(path=results/"failed.png")
            print(page.locator('body').inner_text()[:1000])
            raise
        finally:
            browser.close()
            if httpd: httpd.shutdown()
            (results/'report.json').write_text(json.dumps(log,ensure_ascii=False,indent=2),encoding='utf-8')
            print("errors",log["errors"][:3],"external",log['external'],"sockets",log['sockets'])
            assert not (log['errors'] or log['external'] or log['sockets'])

class Play:
    def __init__(self,page,results,log):
        self.p=page
        self.dir=results
        self.log=log
        self.key=page.keyboard.press
        self.pause=page.wait_for_timeout
        self.loc=page.locator
    def click(self,selector):
        self.loc(selector).click()
        self.pause(140)
    def snap(self,name,wait=100):
        self.pause(wait)
        self.p.screenshot(path=self.dir/(name+'.png'))
        print(name,self.summary())
        self.log['checks'].append([name,self.summary()])
    def summary(self):
        return self.p.evaluate("""() => [!!document.pointerLockElement,...Array.from(document.querySelectorAll('.wa-compass-caret,.wa-field-cue,#wa-route,.wa-rec-cue,.wa-field-shortcut')).filter(e=>e.getBoundingClientRect().width).map(e=>e.innerText.replaceAll('\\n',' '))]""")
    def start(self,via='deploy'):
        self.click("#wa-"+via+"-btn")
        self.pause(1080)
        assert self.p.evaluate('!!document.pointerLockElement'), "pointer lock"
    def free(self):
        self.key("j")
        self.pause(180)
        if not self.loc('[data-stop=free]').is_visible(): self.click('.wa-route-tab')
        self.click('[data-stop=free]')
        self.pause(200)
    def hold(self,keys,ms,rest=250):
        for key in keys.split('+'):self.p.keyboard.down(key)
        self.pause(ms)
        for key in reversed(keys.split('+')):self.p.keyboard.up(key)
        self.pause(rest)
    def pos(self):
        self.key("j")
        self.pause(160)
        if not self.loc('[data-stop=free]').is_visible():self.click('.wa-route-tab')
        xy=self.loc('.wa-east-route svg circle').last.evaluate("e=>[+e.getAttribute('cx'),+e.getAttribute('cy')]")
        self.key("j")
        self.pause(200)
        print('map',xy,self.summary())
        self.log["checks"].append(["map",xy])
        return xy
    def move(self,dx,dy=0):
        self.p.mouse.move(self.p.viewport_size["width"]//2,self.p.viewport_size["height"]//2)
        self.pause(90)
        self.p.mouse.move(self.p.viewport_size["width"]//2+dx,self.p.viewport_size["height"]//2+dy)
        self.pause(230)
    def walk(self,x=None,z=None,tol=.36,tries=7):
        xy=self.pos()
        for _ in range(tries):
            dx=x-xy[0] if x!=None else 0
            dz=z-xy[1] if z!=None else 0
            if max(abs(dx),abs(dz))<=tol:return xy
            assert '000°' in self.summary()[1], self.summary()
            offset,key=(dx, 'd' if dx>0 else 'a') if abs(dx)>abs(dz) else (dz,'s' if dz>0 else 'w')
            speed=12.2 if abs(offset)>9 else 8.2
            self.hold(('Shift+' if speed>10 else '')+key,max(25,round(abs(offset)*1000/speed)-18))
            old=xy
            xy=self.pos()
            if math.dist(old,xy)<.08:break
        return xy


def snapHome(g):
    return g.p.evaluate("""() => {const k='wildark.recovery.v1.', meta=JSON.parse(localStorage.getItem(k+'meta'));return meta ? JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.homestead:null}""")
def bait(g):
    g.walk(z=8.55,tol=.14)
    start=g.walk(x=-3.8,tol=.16)
    g.move(0,120)
    g.snap('ledge')
    g.hold("a",round((start[0]+5.95)/8.2*1000)-15,135)
    g.snap('ready',50)
    g.pause(225)
    g.hold("d+v",95,0)
    for i in range(7):
        g.snap('roll'+str(i),0)
    g.snap('after',520)
    print('hud',g.p.locator("body").inner_text()[:480])
    print('pos',g.pos(),'save',str(snapHome(g))[:650])


def hit(g,digit,ms=64,wait=180):
    g.key(str(digit))
    g.pause(130)
    g.p.mouse.down()
    g.pause(ms)
    g.p.mouse.up()
    g.pause(wait)

def beach(g,x=-3.8,z=12.55):
    g.walk(z=z,tol=.21)
    g.walk(x=x,tol=.19)
    g.move(-365,85)

def tapice(g):
    beach(g)
    g.snap('plug')
    hit(g,2)
    g.snap('frost')
    hit(g,3,wait=0)
    g.snap('broken',65)
    g.snap('flow',620)
    g.snap('water',1900)
    g.snap('clear',1800)
    print(g.p.locator('body').inner_text()[:450])

def aimweight(g):
    g.walk(z=17.1,tol=.14)
    g.walk(x=-5.95,tol=.13)
    g.key('3')
    g.move(-112,165)
    g.p.mouse.down(button='right')
    g.snap('aim',640)
    hit(g,3,1000,wait=120)
    g.p.mouse.up(button='right')
    g.p.mouse.move(640,490)
    g.snap('lock',100)
    for i in range(4):
        hit(g,3,wait=55)
    g.snap('charged')
    g.snap('fire',1450)
    g.snap('result',2200)
    print(g.p.locator('body').inner_text()[:450])

def repair(g):
    g.walk(z=6.6)
    g.walk(x=-7.12,tol=.19)
    g.snap('seed')
    g.key('f')
    g.snap('hinges',420)
    g.key('f')
    g.snap('repaired',520)
    g.walk(x=-3.8,tol=.17)
def garden(g):
    g.walk(z=24,tol=.22)
    g.walk(x=-8.5,tol=.20)
    g.snap('bank')
    g.key('i')
    g.pause(300)
    g.key('2')
    g.snap('plot')
    prompt=g.loc('.field-prompt')
    print('site',prompt.inner_text())
    g.key('Enter')
    g.pause(220)
    g.key('4')
    g.snap('flowers')
    print('coverage',prompt.inner_text())
    g.key('Enter')
    g.pause(260)
    g.key('i')
    g.pause(360)
    g.walk(z=22.45,tol=.2)
    g.snap('grow')
    print('storage',g.p.evaluate("Object.keys(localStorage)"))
    g.loc('.wa-field-cue').filter(has_text='收割谷物').wait_for(timeout=45000)
    g.snap('ripe')
    g.key('f')
    g.snap('harvest',320)
    print(g.p.locator('body').inner_text()[:450])


def ledger(g,name):
    h=snapHome(g)
    print(name,h['cargo'],h['stops'][:2],h.get('channelCleared'))
    g.log.setdefault('ledger',{})[name]=h
    return h

def street(g,via_store=False):
    g.walk(x=0,tol=.27)
    g.walk(z=28.7,tol=.27)
    g.walk(x=41)
    g.snap('crest')
    g.walk(z=26.17,tol=.18)
    g.walk(x=108.52,tol=.21)
    g.move(245,40)
    g.snap('corner',650)
    print('at street',g.summary())
    before=ledger(g,'streetEntry')
    if via_store:
        withdraw(g)
    ready=ledger(g,'hands')
    assert ready['cargo']['grain']==4 and not ready['stops'][1]['restored']
    g.key('f')
    g.snap('supplies',380)
    got=ledger(g,'supply')
    assert got['stops'][1]['visits']==1 and got['cargo']['grain']==4
    g.key('f')
    g.snap('relit',380)
    light=ledger(g,'relit')
    assert light['cargo']['grain']==0 and light['stops'][1]['restored']
    g.key('f')
    g.snap('lantern',600)
    again=ledger(g,'repeat')
    assert again['cargo']==light['cargo'] and again['stops'][1]['visits']==1
    g.pos()
    g.move(-178,-30)
    g.snap('counter',600)
    g.pos()
    g.move(-67,-10)

def harvest4(g,lure=False):
    g.snap('title')
    g.start()
    g.free()
    g.snap('spawn')
    repair(g)
    h=ledger(g,'restored')
    assert h['stops'][0]['restored'] and h['stops'][0]['visits']==1
    if lure:
        bait(g)
        g.move(0,-120)
    else:
        tapice(g)
        g.pos()
        g.move(365,-85)
    h=ledger(g,'breach')
    assert h['channelCleared']
    garden(g)
    h=ledger(g,'harvest')
    assert h['cargo']['grain']==4 and h['ledger']['harvests']==1 and h['ledger']['pollinated']==1


def net(g,action):
    g.click('[data-net="'+action+'"]')
def network(g,port):
    g.key('Shift+l')
    g.loc('.wa-network').wait_for()
    net(g,'storage')
    g.loc('[data-net-field=port]').select_option(port)
    g.pause(190)
    g.click('[data-net=cargo][data-item=grain]')
    g.loc('[data-net-field=quantity]').fill('4')
def close_net(g):
    g.key('Shift+l')
    g.pause(380)
    assert g.p.evaluate('!!document.pointerLockElement'), 'network pointer lock'
def stage_flight(g):
    g.walk(x=-3.8,tol=.22)
    g.walk(z=6.6,tol=.19)
    g.walk(x=-7.12,tol=.18)
    network(g,'post:shore')
    g.snap('local')
    net(g,'deposit')
    g.snap('deposit')
    h=ledger(g,'warehoused')
    assert h['cargo']['grain']==0 and h['distribution']['stores']['post:shore']['grain']==4
    net(g,'source')
    g.loc('[data-net-field=to]').select_option('post:street')
    g.pause(250)
    g.click('[data-net=item][data-item=grain]')
    net(g,'repeat')
    for k,v in [('batch',2),('reserve',0),('target',4)]:
        g.loc('[data-net-field='+k+']').fill(str(v))
    g.snap('route')
    net(g,'save')
    g.snap('dispatch')
    saved=ledger(g,'route')
    r=saved['distribution']['routes'][0]
    assert [r[k] for k in ('from','to','item','batch','reserve','target','repeat','enabled')]==['post:shore','post:street','grain',2,0,4,True,True]
    close_net(g)

def status(g):
    h=snapHome(g)
    net=h['distribution']
    stocks=net.get('stores',{})
    r=net['routes'][0]
    f=r.get('flight') or {}
    a=stocks.get('post:shore',{}).get('grain',0)
    b=stocks.get('post:street',{}).get('grain',0)
    goods=(h['cargo']['grain'],a,f.get('amount',0),b)
    assert sum(goods)==4 and b==r['delivered'], (goods,r)
    return (*goods,f.get('elapsed',0),f.get('duration',0))
def airborne(g,reload=True):
    expected=[(0,2,2,0),(0,0,2,2),(0,0,0,4)]
    for i,values in enumerate(expected):
        deadline=time.time()+55
        while time.time()<deadline:
            actual=status(g)
            if actual[:4]==values:break
            g.pause(400)
        assert actual[:4]==values,(actual,values)
        print('cargo',i,actual)
        g.snap('flight'+str(i))
        ledger(g,'flight'+str(i))
        if i==0 and reload:
            g.p.reload(wait_until='domcontentloaded')
            g.loc('#wa-deploy-btn:enabled').wait_for(timeout=90000)
            g.snap('reopen',500)
            g.start()
            g.free()
            post=status(g)
            print('resume',actual,post)
            assert post[:4]==actual[:4] and post[4]>=actual[4] and post[5]==actual[5]
            ledger(g,'resume')
    g.pause(2900)
    assert status(g)[:4]==expected[-1]
    g.key('Shift+l')
    g.snap('landed',560)
    close_net(g)
def withdraw(g):
    network(g,'post:street')
    g.snap('streetWarehouse')
    net(g,'withdraw')
    g.snap('withdraw')
    h=ledger(g,'withdraw')
    assert h['cargo']['grain']==4 and not h['distribution']['stores'].get('post:street',{}).get('grain')
    close_net(g)


def light(g,name,dx,dy,phase=2):
    g.pos()
    g.move(dx,dy)
    g.key(str(phase))
    g.p.mouse.down(button='right')
    g.snap(name+'-aim',520)
    g.p.mouse.down()
    g.pause(83)
    g.p.mouse.up()
    g.pause(110)
    g.p.mouse.up(button='right')
    g.snap(name,950)
    print(name,g.loc('body').inner_text()[:330])
    g.pos()
    g.move(-dx,-dy)
def third(g):
    g.walk(x=-35,tol=.34)
    g.walk(z=1.44,tol=.21)
    g.snap('tower')
    g.hold('w',1560,320)
    g.snap('climb')
    print('climb',g.pos(),g.loc('body').inner_text()[:320])
    g.walk(z=-2,tol=.27)
    g.snap('pump',950)
    print('lamp',g.loc('body').inner_text()[:320])
    g.hold('d+Space',938,480)
    g.snap('fall')
    g.walk(x=-27.64,tol=.25)
    g.snap("island")
    print('beacon',g.loc('body').inner_text()[:320])
    g.key('f')
    g.snap('signal',820)
    g.snap('bridge',2200)
    print(g.loc('body').inner_text()[:300])
def originalLake(g):
    g.start('lake')
    g.snap('start')
    for i in range(3):
        g.key('f')
        g.pause(350)
    g.key('u')
    g.snap('admin',930)
    g.key('u')
    g.snap('return',740)
    g.move(50,-33)
    light(g,'ring',42,54)
    light(g,'wheel',77,-40,4)
    third(g)


def dead(g):
    return g.loc('#wa-hp-row').get_attribute('aria-valuenow')=='0'
def lost(g):
    g.loc('#wa-hp-row[aria-valuenow="0"]').wait_for(timeout=60000)
    g.snap('down',800)
    print(g.loc('body').inner_text()[:370])
    g.key('n')
    g.snap('revive',730)
    assert g.loc('#wa-hp-row').get_attribute('aria-valuenow')=='5'
    print('revived',g.loc('body').inner_text()[:370])
def wild(g):
    g.start()
    g.free()
    g.walk(z=1.5)
    g.walk(x=-8.3)
    g.walk(z=-19.6,tol=.18)
    g.walk(x=-6.05,tol=.16)
    g.hold("w",925)
    g.snap('aggro')
    g.snap('hit',3000)
    lost(g)
    print('return',g.pos())
def rematch(g):
    g.start('astra')
    g.snap('duel')
    g.snap('hit',4000)
    lost(g)
    g.snap('active',1600)


def crystal(g,dx,dy):
    g.move(dx,dy)
    g.key('2')
    g.p.mouse.down(button='right')
    g.pause(590)
    g.p.mouse.down()
    g.snap('aim',970)
    g.p.mouse.up()
    g.pause(120)
    g.p.mouse.up(button='right')
    g.snap('placed',400)
    g.pos()
    g.move(-dx,170-dy)
def icepond(g):
    g.walk(z=9.35,tol=.13)
    start=g.walk(x=-3.45,tol=.17)
    crystal(g,-440,204)
    g.snap('flank')
    g.hold("a",round((start[0]+5.95)/8.2*1000)-14,55)
    g.snap('enter',0)
    g.pause(170)
    g.snap('lock',5)
    g.pause(150)
    for i in range(6):g.snap('touch'+str(i),0)
    g.snap('settle',520)
    print('hud',g.loc("body").inner_text()[:330])
    print('pos',g.pos(),'cleared',(snapHome(g) or {}).get('channelCleared',False))


def rift(g):
    g.walk(z=1.5)
    g.walk(x=-8.3)
    g.walk(z=-19.6,tol=.18)
    g.walk(x=-6.05,tol=.16)
    g.snap('road')
    crystal(g,-54,181)
    g.snap('guard')
    g.hold('w',298,300)
    g.snap('run',50)
    g.snap('approach',550)
    g.snap('warning',425)
    for i in range(10):
        g.snap('blow'+str(i),35)
        if '失衡' in g.loc('body').inner_text():
            print('counter',i)
            g.key('1')
            g.hold('a+w',135,0)
            g.p.mouse.down()
            g.pause(70)
            g.p.mouse.up()
            g.snap('fire',60)
            break
    g.snap('settle',550)
    print('hud',g.loc('body').inner_text()[:320])
    print(g.pos())


def scenery(g):
    """Enter both books through the title, then resume normal play."""
    g.key("p")
    g.snap("classic",550)
    assert g.loc(".wa-view b").inner_text()=="风过高原"
    g.key("ArrowLeft")
    g.snap("original",870)
    assert g.loc(".wa-view b").inner_text()=="空中水庭"
    g.click(".wa-volumes button:last-child")
    assert g.loc(".wa-spots button:visible").count()==6
    names=["白汀水堤","雾海花园","灯下暗河","白晶洞深处","断晶天际","雨过电车道"]
    for i,title in enumerate(names,1):
        if i in (5,6):
            g.click("#wa-weather")
            g.click("[data-weather=%s]" % ("mist" if i==5 else "rain"))
            g.pause(4800)
        assert g.loc(".wa-view b").inner_text()==title
        assert g.loc(".wa-view-place").is_visible()
        g.snap("live"+str(i),680)
        g.key("v")
        assert g.loc(".wa-view b").inner_text()==title
        assert "纯景" in g.loc(".wa-view small").inner_text()
        g.snap("far"+str(i),350)
        g.key("v")
        g.key("ArrowRight")
    g.key("ArrowLeft")
    g.click(".wa-view-actions button:first-child")
    assert not g.loc("#wa-title nav").is_visible()
    g.snap("clean",230)
    g.p.mouse.click(244,211)
    assert g.loc("#wa-title nav").is_visible()
    g.click(".wa-volumes button:first-child")
    assert g.loc(".wa-view b").inner_text()=="空中水庭"
    assert g.loc(".wa-spots button:visible").count()==9
    g.click(".wa-volumes button:last-child")
    assert g.loc(".wa-view b").inner_text()==names[-1]
    for w,h in [(960,540),(640,400),(390,844),(320,600)]:
        g.p.set_viewport_size({"width":w,"height":h})
        g.snap(f"window-{w}",350)
        boxes=g.p.evaluate("""() => ['.wa-view','.wa-env-bar','.wa-spots','.wa-view-actions'].map(s=>{
            const e=document.querySelector(s), b=e.getBoundingClientRect();
            return [s,b.left,b.top,b.right,b.bottom,e.clientWidth,e.scrollWidth];
        })""")
        g.log['checks'].append(['layout',[w,h],boxes])
        for i,(name,x,y,r,b,c,s) in enumerate(boxes):
            assert x>=-.5 and y>=-.5 and r<=w+.5 and b<=h+.5 and s<=c+2, (w,h,name)
            for other,x2,y2,r2,b2,_,_ in boxes[i+1:]:
                assert min(r,r2)<=max(x,x2)+.2 or min(b,b2)<=max(y,y2)+.2, (w,h,name,other)
    g.p.set_viewport_size({"width":1280,"height":720})
    g.pause(260)
    g.key("Escape")
    assert g.loc("#wa-deploy-btn").is_visible()
    g.start()
    g.free()
    g.snap("field")
    assert g.summary()[0] and abs(g.pos()[1]-22)<.4
    g.hold('w',620)
    assert g.pos()[1]<19


def east(g):
    g.start()
    g.free()
    g.walk(z=28.7)
    g.walk(x=41)
    g.walk(z=26.2)
    g.walk(x=107.8)
    g.snap("stop")
    g.walk(z=22.94)


def overlook(g):
    east(g)
    g.walk(x=136.08,tol=.3)
    g.p.keyboard.down('w')
    g.snap('climb',11000)
    g.loc('text=攀爬').first.wait_for(state="hidden",timeout=28000)
    g.p.keyboard.up('w')
    g.snap('loft',325)
    g.walk(z=13.6,tol=.22)
    g.walk(x=125.94,tol=.24)
    g.key("f")
    g.snap("seated",2100)
    assert '空中水庭' in g.loc("body").inner_text()
    g.key("f")
    g.pause(250)
    g.walk(x=139.08,z=13.28,tol=.17)
    # On a slow frame a timed diagonal can stop short. Read J's public map
    # marker before walking the remaining distance to the yellow end marks.
    def follow_girder(target):
        for _ in range(5):
            x,z=g.pos()
            along=(x-139.04+z-13.25)/math.sqrt(2)
            across=(x-139.04-z+13.25)/math.sqrt(2)
            assert abs(across)<.94, ('off girder',x,z)
            gap=target-along
            if abs(gap)<.52:return
            g.hold('s+d' if gap>0 else 'a+w',max(30,min(985,round(abs(gap)*1000/8.2)-14)),285)
        raise AssertionError(('girder approach',target,g.pos()))
    follow_girder(8.5)
    g.move(1070,136)
    g.snap("edge")
    assert '眺望' in g.loc("body").inner_text()
    g.key("f")
    g.snap("garden",3550)
    assert '雾海花园' in g.loc("body").inner_text()
    g.key("t")
    g.snap("sunset",4850)
    g.key("t")
    g.snap("evening",4850)
    g.key("f")
    g.p.mouse.move(640,360)
    g.snap("back",250)
    assert '眺望' in g.loc("body").inner_text()
    follow_girder(-.18)
    g.walk(z=13.55)
    g.walk(x=125.87)
    g.key("f")
    g.snap("west-again",2040)
    assert '空中水庭' in g.loc("body").inner_text()
    g.key("f")


def spillway(g):
    east(g)
    g.walk(x=145.26)
    g.walk(z=26.58)
    g.walk(x=160.73)
    x,z=g.walk(x=169.15,z=35.97)
    assert abs(x-169)<.7 and abs(z-36)<.7
    g.move(1309,-131)
    g.snap("island")
    g.p.mouse.move(640,360)
    g.pause(250)
    for x,z,dy,key,shot in [(163.1,38.22,186,"2","ice"),(175.42,38.72,231,"1","steam")]:
        g.walk(x=x,z=z)
        g.move(0,dy)
        g.key(key)
        g.p.mouse.down(button="right")
        g.snap(shot+"-aim",450)
        g.p.mouse.click(640,360+dy,delay=80)
        g.pause(115)
        g.p.mouse.up(button="right")
        g.snap(shot,270)
        if key=="2":
            g.p.mouse.move(640,360)
            g.pause(200)
    g.p.keyboard.down("w")
    g.key("Space")
    g.pause(205)
    g.p.keyboard.down("Space")
    g.pause(295)
    g.p.keyboard.up("w")
    g.snap("lift",430)
    g.snap("high",810)
    g.p.keyboard.up("Space")
    g.pause(2100)
    g.p.mouse.move(640,360)
    g.snap("ground",300)
    assert g.summary()[0]


def shaft(g):
    g.start('recovery')
    g.free()
    g.walk(x=53.15,tol=.21)
    g.walk(z=-12.1)
    g.snap("cut")
    g.walk(z=-17.7)
    g.snap("bridge")
    g.move(-126,95)
    g.snap("river")
    g.p.mouse.move(640,360)
    g.pause(180)
    g.walk(z=-23.25)
    g.snap("mouth")
    g.walk(z=-31.5)
    g.snap("quartz")
    g.move(-175,-82)
    g.snap("wall")
    g.p.mouse.move(640,360)
    g.pause(180)
    assert g.walk(z=-35.92)[1]<-34
    g.snap("ore")
    g.walk(z=-13.7)
    g.snap("up")
    assert g.walk(z=1.3)[1]>-.6
    g.snap("back")


def check(g,route):
    if route in ('carry','cargo','resume'):
        shipped=route!='carry'
        harvest4(g,shipped)
        if shipped:
            stage_flight(g)
            airborne(g,route=='resume')
        street(g,shipped)
    elif route=='lake':
        originalLake(g)
        assert '浮冰　/　藤蔓　/　登顶' in g.loc('body').inner_text()
    elif route=='boss':
        rematch(g)
    elif route=='field':
        wild(g)
    elif route=='scenery':
        scenery(g)
    elif route=='overlook':
        overlook(g)
    elif route=='spillway':
        spillway(g)
    elif route=='shaft':
        shaft(g)
    else:
        g.start()
        g.free()
        if route=='weight':
            aimweight(g)
            assert snapHome(g)['channelCleared']
        elif route=='ice':
            icepond(g)
        elif route=='rift':
            rift(g)
        elif route=='walk':
            g.snap('start')
            g.pos()
            g.hold("w",1150)
            g.snap("bridge")
            g.hold("a",780)
            g.snap("approach")

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description="Play an unpacked WildArk build with real desktop controls, one fresh browser profile per route.")
    parser.add_argument('build', help="Path to WildArk.html or to a web build with --web")
    parser.add_argument('album',help="New directory below .review")
    parser.add_argument('route',choices=['carry','cargo','resume','lake','boss','field','weight','ice','rift','walk',
                                         'scenery','overlook','spillway','shaft'])
    parser.add_argument('--web',action='store_true')
    args=parser.parse_args()
    with game(Path(args.build).resolve(),args.album,web=args.web) as g:
        check(g,args.route)
