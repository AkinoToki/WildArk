"""Drive the Vite review clock and actual desktop input handlers in a fresh profile.
No writes to simulation state. Each route uses a separate, disposable browser context.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse,json,math,subprocess,os,socket,time
from urllib.request import urlopen
parser=argparse.ArgumentParser()
parser.add_argument("--out",type=Path,required=True)
parser.add_argument("--entry",default="deploy")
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
    p.on('console',lambda m: errs.append(m.text[:1000]) if m.type=='error' else None)
    p.on('pageerror',lambda m: errs.append(str(m)[:200]))
    p.set_default_timeout(60000)
    p.goto(url,wait_until='domcontentloaded')
    p.wait_for_function('window.waReview?.ready()')

    def snap(name,n=3):
        r=p.evaluate('n=>waReview.advance(n,true)',n)
        p.screenshot(path=run/(name+'.png'))
        print(name,r["position"],r["camera"],flush=True)
    def select(v):
        p.keyboard.press('g')
        p.locator('#wa-pixel-mode').select_option(v)
        p.keyboard.press('g')
        assert p.locator('#wa-pixels').get_attribute('aria-pressed')==str(v!='off').lower()
    if args.entry in ('compare','lake-compare'):
        import base64
        for sky,ids in [('day',['highland','lakeside','yard07','twinLine','oldTown','wheelhouse']),('night',['oldTown','lakeside'])]:
            if args.entry=='lake-compare': ids=['lakeside']
            for mode in ('off','fine'):
                select(mode)
                p.evaluate("sky=>waReview.setup(sky,'clear',false)",sky)
                p.evaluate('waReview.tour(true)')
                for k in ids:
                    d=p.evaluate("id=>waReview.take(id,0)",k)
                    name=sky+'-'+k+'-'+mode
                    (run/(name+'.png')).write_bytes(base64.b64decode(d['image'].split(',')[1]))
                    print(name,d['triangles'],flush=True)
        assert not errs,errs
        return
    select('fine')
    snap('pixel')
    p.locator('#wa-pixels').click()
    snap('original')
    select('table')
    p.locator('#wa-'+args.entry+'-btn:enabled').click()
    p.wait_for_function('!!document.pointerLockElement')
    snap('walk',48)
    p.keyboard.down('w')
    snap('run',40)
    p.keyboard.up('w')
    p.mouse.down(button='right')
    snap('aim',26)
    p.mouse.up(button='right')
    select('bold')
    snap('bold',36)
    select('off')
    snap('restored',36)
    print('errors:',errs)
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
