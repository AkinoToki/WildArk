"""Launch Vite with --mode review and pass the localhost URL plus an output folder.
Only feet placement and the 60 Hz review clock are staged. Use normal gameplay
for arrival, the safety gate, saving, animation, keyboard skips and O replays.
"""
import argparse
import json
import math
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

CASES = {
    'frostlake': (-420,-72), 'outpost07': (-120,-202), 'maplevale': (180,-261),
    'highlands': (-380,302), 'quarry04': (460,-50), 'singularity': (-60,413),
    'whitecove': (380,332), 'skyPlus': (-380,214,14), 'deepMine04': (490,-144,-12)
}

def verify(page, out):
    page.wait_for_function('()=>window.waReview?.ready()')
    page.keyboard.press('p')
    lens=page.locator('#wa-vista-lens')
    assert lens.inner_text()=='原焦段'
    lens.click()
    assert lens.inner_text()=='28 mm'
    page.keyboard.press('p')
    page.locator('#wa-deploy-btn').evaluate('button=>button.click()')
    page.wait_for_selector('#wa-title.hidden', state='attached')
    page.wait_for_function('()=>waReview.visitState().ready')
    print('Both actors loaded', flush=True)
    frames = {}
    for index,(name,feet) in enumerate(CASES.items(),1):
        state=page.evaluate("""args=>{
            waReview.approach(...args);
            for (let n=0;n<45 && !waReview.visitState().id;n++) waReview.advance(1);
            return waReview.visitState()
        }""",feet)
        print(name,state,flush=True)
        assert state.get('id') == name, state
        page.evaluate('waReview.advance(119,true)')
        gate=page.locator('.wa-film-gate').bounding_box()
        assert gate and abs(gate['width']/gate['height'] - 21/9)<.001
        title=page.locator('.wa-showcase:not([hidden]) h1').inner_text()
        assert title and page.locator('.wa-showcase').get_attribute('data-region')==name
        page.screenshot(path=out/f'{index:02}-{name}.png')
        frames[name]=dict(title=title,gate=gate,**page.evaluate('waReview.visitState()'))
        if index <= 2:
            page.keyboard.press('Space' if index==1 else 'Escape')
            page.evaluate('waReview.advance(1)')
        else:
            page.evaluate('waReview.advance(133)')
        end=page.evaluate('waReview.visitState()')
        assert not end.get('id') and math.dist(end['position'],state['position']) < .001, end
        page.evaluate('waReview.advance(1)')
        assert not page.evaluate('waReview.visitState().id')
    saved=page.evaluate("JSON.parse(localStorage.getItem('wildark.visits.v1')).visitedRegions")
    assert saved==list(CASES), saved
    (out/'metrics.json').write_text(json.dumps(frames,ensure_ascii=False,indent=2))
    before=page.evaluate('waReview.visitState()')
    page.keyboard.press('o')
    page.evaluate('waReview.advance(1,true)')
    page.locator('.wa-atlas-replays summary').click()
    page.locator('[data-replay="frostlake"]').click()
    page.evaluate('waReview.advance(119,true)')
    replay=page.evaluate('waReview.visitState()')
    print('O replay',replay,flush=True)
    assert replay['id']=='frostlake' and replay['visited']==saved
    assert replay['region']==before['region'] and math.dist(replay['position'],before['position']) < .001
    # O normally returns to pointer lock. Release it to test the free-cursor button too.
    page.evaluate('document.exitPointerLock()')
    page.wait_for_function('()=>!document.pointerLockElement')
    page.locator('.wa-showcase button').click(timeout=12000)
    print('Skip clicked',flush=True)
    page.evaluate('waReview.advance(1)')
    assert not page.evaluate('waReview.visitState().id')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('out', type=Path)
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=[
            '--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-watchdog'])
        page=browser.new_page(viewport={'width':1280,'height':720},device_scale_factor=1,locale='zh-CN')
        errors=[]
        page.on('pageerror',lambda e: (errors.append(str(e)),print(str(e)[:320],flush=True)))
        def capture(message):
            if message.type=='error' or 'survey camera' in message.text:
                errors.append(message.text[:320])
                print(errors[-1],flush=True)
        page.on('console',capture)
        page.set_default_timeout(120000)
        try:
            page.goto(args.url.rstrip('/')+'/#arrivals')
            verify(page,args.out)
            assert not errors, errors
        finally:
            browser.close()
if __name__=='__main__':
    main()
