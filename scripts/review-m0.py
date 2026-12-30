"""Run with CHROMIUM=/path/to/chromium python3 scripts/review-m0.py OUT.
Only localhost Vite review mode exposes the fixed clock. No production cheats."""
import argparse
import base64
import json
import math
import os
import socket
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# World metres, yaw and pitch in radians, height above terrain.
CASES = {
    'frostlake': (-416,-121,.16,.22,.05),
    'outpost07': (-120,-254,-.03,.28,.05),
    'maplevale': (182,-311,.16,.29,.05),
    'highlands': (-361,229,-.34,.18,7),
    'quarry04': (461,-129,.0,.29,.05),
    'singularity': (-54,333,2.61,.19,.05),
    'whitecove': (367.75,286.2,-.60,.17,.05),
    'valley': (95,-20,-.50,.16,26),
    'ridge': (-239,-15,-.54,.21,32),
    'crossing': (-273,-198.8,math.atan2(-300,120),.14,.05),
}

def advance(page, ticks):
    # Let Chromium release temporaries between batches. Only the last step
    # paints, so the simulation still sees the exact same fixed-clock inputs.
    while ticks > 15:
        page.evaluate('waReview.advance(15, false)')
        ticks -= 15
    return page.evaluate('n => waReview.advance(n, true)', ticks)


def verify(page, out, crossing_only=False):
    page.wait_for_function('()=>window.waReview?.ready()')
    page.evaluate("waReview.setup('day','clear',false)")
    frames = {}
    for name, coords in CASES.items():
        if crossing_only and name != 'crossing':
            continue
        for pixels in (('off','table') if name in ('valley','frostlake') else ('off',)):
            key=name+('-pixel' if pixels=='table' else '')
            data=page.evaluate('args=>waReview.atlas(...args)',[*coords,pixels])
            (out/(key+'.png')).write_bytes(base64.b64decode(data.pop('image').split(',')[1]))
            print(key,data,flush=True)
            assert 0 < data['triangles'] <= 1200000 and 0 < data['calls'] <= 280, key
            if name not in ('valley','ridge','crossing'):
                assert data['region']==name, key
            frames[key]=data
    page.keyboard.down('w')
    crossed=advance(page,95)
    page.keyboard.up('w')
    print('Walk',crossed,flush=True)
    assert crossed['region']=='outpost07' and crossed['metres']['x']>-267
    assert crossed['mode']=='grounded'
    page.keyboard.press('r')
    page.keyboard.down('s')
    page.keyboard.down('Space')
    flight=advance(page,105)
    page.keyboard.up('s')
    page.keyboard.up('Space')
    print('Flight',flight,flush=True)
    assert flight['region']=='frostlake' and flight['mode']=='riding' and flight['metres']['y']>3
    report = 'crossing-metrics.json' if crossing_only else 'metrics.json'
    (out/report).write_text(json.dumps(dict(frames=frames,walk=crossed,flight=flight),indent=2))
    page.keyboard.press('o')
    page.evaluate('waReview.advance(2,true)')
    page.screenshot(path=str(out/'atlas.png'))
    labels = page.locator('.wa-atlas [data-pin^="sector-"] > text')
    assert labels.count() == 7
    # Use one browser hit-test pass. A slow software GL frame can exceed
    # ten seconds, so the real click uses the same timeout as the scene.
    assert labels.evaluate_all('''nodes => nodes.every(node => {
        const r = node.getBoundingClientRect();
        return document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) === node;
    })''')
    page.locator('.wa-atlas [data-pin="sector-whitecove"] > text').click()
    page.evaluate('waReview.advance(2,true)')
    marker = page.locator('.wa-field-pin')
    assert marker.is_visible() and '白汀湾旧城聚落' in marker.inner_text()
    print('Waypoint', marker.inner_text(), flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('out',type=Path)
    parser.add_argument('--crossing-only', action='store_true', help='Run just the keyboard crossing and map checks')
    args=parser.parse_args()
    out=args.out
    out.mkdir(parents=True,exist_ok=True)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{port}/'
    server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--mode','review',
        '--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT)
    try:
        for _ in range(400):
            try:
                with urlopen(url,timeout=2): break
            except OSError: time.sleep(.1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'])
            page=browser.new_page(viewport=dict(width=1280,height=720),locale='zh-CN')
            page.set_default_timeout(240000)
            errors=[]
            def report(message):
                errors.append(str(message))
                print('ERROR',message,flush=True)
            page.on('pageerror',report)
            page.on('console',lambda m:report(m.text) if m.type=='error' else None)
            page.add_init_script('let seed=7301;Math.random=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);')
            page.goto(url,wait_until='domcontentloaded')
            verify(page,out,args.crossing_only)
            assert not errors, errors
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=12)

if __name__=='__main__': main()
