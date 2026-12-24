"""Fixed-clock browser review. Requires Python Playwright, Pillow and a local Chromium."""
import argparse
import base64
from io import BytesIO
import json
from math import ceil
import os
from pathlib import Path
import socket
import subprocess
import time
from urllib.request import urlopen
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WALK = ((76, 18, 0, 24), (76, 15, 0, 24), (76, 12, 0, 24),
        (76, 12, .78, 10), (76, 12, 1.57, 10), (71, 12, 1.57, 38),
        (66, 12, 1.57, 38), (66, 12, 0, 20))

def capture(page, args, out):
    page.wait_for_function('()=>window.waReview?.ready()')
    if args.tour:
        # Headless shells can render DOM text but silently drop every
        # canvas label. Check the exact fallback family used by 04.
        width = page.evaluate('''()=>{
          const c=document.createElement('canvas').getContext('2d');
          c.font='bold 54px sans-serif';
          return c.measureText('井心复位 04').width;
        }''')
        if width <= 0:
            raise RuntimeError('Canvas text is unavailable. Check the Chromium fontconfig and CJK fonts.')
    size = page.evaluate('opts=>waReview.setup(...opts)',[args.time,args.weather,args.gi])
    if size != [args.width,args.height]:
        raise RuntimeError(f'Render size mismatch: {size}')
    views = args.views.split(',')
    if args.tour:
        views = page.evaluate('live=>waReview.tour(live)', args.tour=='on')
    cases = [(v,v) for v in views if v]
    if args.walk:
        cases.extend((f'walk{i+1}',','.join(map(str,row))) for i,row in enumerate(WALK))
    if not cases:
        raise ValueError('Choose at least one view')
    if len(dict(cases))!=len(cases):
        raise ValueError("Duplicate views")
    result = {}
    for name, key in cases:
        if name == 'walk1':
            page.evaluate('waReview.walk()')
        data = page.evaluate('a=>waReview.take(...a)',[key,args.samples])
        png = base64.b64decode(data.pop('image').split(',')[1])
        img = Image.open(BytesIO(png)).convert('RGB')
        if img.size != tuple(size) or max(ImageStat.Stat(img).stddev)<3 or not data['triangles']:
            raise RuntimeError(f'Empty frame: {name}')
        path = out / (name+'.png')
        path.write_bytes(png)
        if args.samples:
            data['p95_ms'] = round(sorted(data['times'])[ceil(.95*args.samples)-1],2)
        result[name] = data
        print(name, data['calls'], 'draws', data['triangles'], 'triangles',flush=True)
    return result

def compare(run, out, previous):
    other = json.loads((previous/'metrics.json').read_text())
    if run.get('tour')!=other.get('tour'):
        raise ValueError('Use the same tour and power state for performance comparisons.')
    if run['conditions']!=other['conditions']:
        raise ValueError('Capture conditions differ. Match size, time, weather, sample count and GI+.')
    if run['browser']!=other['browser']:
        raise ValueError('Use the same browser build to compare frames.')
    if list(run['frames'])!=list(other['frames']):
        raise ValueError('Match view order to compare at the same simulation time.')
    for name, current in run['frames'].items():
        old=other['frames'][name]
        if 'view' not in old:
            raise ValueError('Capture a new baseline to compare camera orientation and lens.')
        for field, tolerance in (('position', .001), ('view', .00001)):
            if len(current[field])!=len(old[field]) or any(
                    abs(x-y)>tolerance for x,y in zip(current[field],old[field])):
                raise ValueError('Camera moved: '+name)
        a=Image.open(previous/(name+'.png')).convert('RGB')
        b=Image.open(out/(name+'.png')).convert('RGB')
        d=ImageChops.difference(a,b)
        r,g,blue=d.split()
        pixels=sum(ImageChops.lighter(ImageChops.lighter(r,g),blue).histogram()[4:])
        diff={k:current[k]-old[k] for k in ('triangles','calls')}
        diff['pixel_pct_gt3']=round(100*pixels/(a.width*a.height),4)
        if 'p95_ms' in current:
            diff['p95_ms']=round(current['p95_ms']-old['p95_ms'],2)
        current['delta']=diff
        print(name, 'delta',diff)

def album(run, out, previous, views):
    """Bundle selected original PNGs for an offline, swipeable comparison."""
    slides = []
    for name in views.split(','):
        if name not in run['frames']:
            raise ValueError('Uncaptured view: '+name)
        frame=run['frames'][name]
        images=[base64.b64encode((folder/(name+'.png')).read_bytes()).decode()
                for folder in (previous,out)]
        slides.append(dict(id=name, images=images, calls=frame['calls'],
                           triangles=frame['triangles'], delta=frame['delta']))
    template=Path(__file__).with_name('art-review.html').read_text(encoding='utf-8')
    data=json.dumps(dict(settings=run['conditions'],slides=slides,
                         before=json.loads((previous/'metrics.json').read_text()).get('city'),after=run['city'])).replace('<',r'\u003c')
    (out/'compare.html').write_text(template.replace('/*REVIEW*/',data),encoding='utf-8')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--compare',type=Path)
    parser.add_argument('--album',help='Comma-separated subset of captured views for compare.html')
    parser.add_argument('--views',default='1,2,3,4,4f,5,6,7,7f,8,8f,9,9f,window,roof')
    parser.add_argument('--tour',choices=['on','off'],help='Five fixed release shots. Switch the 07 pump and 04 interlock together.')
    parser.add_argument('--walk',action='store_true')
    parser.add_argument('--width',type=int,default=960)
    parser.add_argument('--height',type=int,default=540)
    parser.add_argument('--time',choices=['day','dusk','night'],default='day')
    parser.add_argument('--city',choices=['mass','grid','paint'],default='paint')
    parser.add_argument('--weather',choices=['clear','rain','mist','wind'],default='clear')
    parser.add_argument('--gi',action='store_true')
    parser.add_argument('--software',action='store_true')
    parser.add_argument('--samples',type=int,default=0)
    args=parser.parse_args()
    if args.tour and args.walk:
        parser.error('Tour and walking series use separate camera rigs.')
    if args.album and not args.compare:
        parser.error('--album requires a baseline folder via --compare')
    if args.samples<0 or args.width<1 or args.height<1:
        parser.error('Invalid size or sample count')
    if args.compare and args.out.resolve()==args.compare.resolve():
        parser.error('Use different folders for baseline and candidate')
    args.out.mkdir(parents=True,exist_ok=True)
    if any(args.out.iterdir()):
        parser.error('Choose an empty output directory to keep earlier results intact')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{port}/'
    vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--mode','review','--host','127.0.0.1',
                           '--port',str(port),'--strictPort'],cwd=ROOT)
    try:
        for _ in range(160):
            if vite.poll() is not None:
                raise RuntimeError('Vite failed to start')
            try:
                with urlopen(url,timeout=1): break
            except OSError: time.sleep(.1)
        errors=[]
        flags=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] if args.software else []
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=flags)
            try:
                page=browser.new_page(viewport={'width':args.width,'height':args.height},device_scale_factor=1,locale='zh-CN')
                page.set_default_timeout(120000)
                page.add_init_script("""let seed=7301;Math.random=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);""")
                def report(message):
                    print('!',message,flush=True)
                    errors.append(str(message))
                page.on('pageerror',report)
                page.on('console',lambda m:report(m.text) if m.type=='error' else None)
                page.on('requestfailed',lambda r: report(r.url[:160]) if r.failure!='net::ERR_ABORTED' else None)
                page.goto(url+'?city='+args.city,wait_until='domcontentloaded')
                data=capture(page,args,args.out)
                if errors: raise RuntimeError(errors)
                run={'conditions':{k:vars(args)[k] for k in ('width','height','time','weather','gi','software','samples')},
                     'browser':browser.version,'city':args.city,'tour':args.tour,'frames':data}
            finally: browser.close()
        if args.compare: compare(run,args.out,args.compare)
        (args.out/'metrics.json').write_text(json.dumps(run,indent=2)+'\n')
        if args.album: album(run,args.out,args.compare,args.album)
    finally:
        vite.terminate()
        vite.wait(timeout=10)

if __name__=='__main__': main()
