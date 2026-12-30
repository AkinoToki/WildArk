"""Render the regular world with the review clock. Stage only position, sky and view."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

shots=[
    ('Day',174.6,-283.3,.42,-.05),
    ('Day-Fields',143.3,-290,-.74,-.07),
    ('Day-Mill',169,-290,-.72,-.09),
    ('Day-Barn',169,-323,.29,.03),
    ('Day-Bend',141.7,-326,.49,-.09),
    ('Day-Water',140.6,-350,.74,-.09),
    ('Day-Farmer',160.8,-336.9,.17,.17),
    ('Day-Worker',176.2,-342,.01,.18),
    ('Day-Crop',169,-287,.68,.08),
    ('Day-Tap',175.24,-302.56,.41,.07),
    ('Day-Stream',141,-330,.83,-.11),
    ('Day-Head',142,-327,.53,-.16),
    ('Day-Garden',140.7,-315,-1.41,-.095),
    ('Day-Quarry',443,-118,3.14,.06),
    ('Day-Coast',324,288,3.14,-.06),
    ('Dusk',141,-330,.69,-.123),
    ('Dusk-Fields',174.6,-283.3,.42,-.05),
    ('Dusk-Street',160,-331,-.4,-.046),
    ('Dusk-Farm',168,-294,-.44,.06),
    ('Dusk-Lake',140.3,-321,1.19,-.033),
    ('Dusk-Bridge',141,-333,.78,-.1),
    ('Night',324,288,3.14,-.06),
    ('Night-Quay',324,296,3.14,-.035),
    ('Night-Grid',-140,-274,-.03,-.072),
    ('Night-Row',-147,-280,-.68,-.05),
    ('Night-Lane',169,-331,-.46,-.037),
    ('Night-Farm',171,-315,-.52,.015)
]
def exercise(page):
    def advance(n=4):
        return page.evaluate('n=>{waReview.advance(n);return waReview.settlementState().farm}',n)
    def approach(x,z):
        page.evaluate('([x,z])=>{waReview.approach(x,z);waReview.advance(17)}',[x,z])
        hint=page.locator('.wa-estate-cue').evaluate('el=>el.hidden?"":el.textContent')
        print(x,z,hint,flush=True)
        return hint
    def use():
        page.keyboard.press('f')
        result=advance()
        print('F',page.locator('.wa-toast').all_text_contents()[-1:],flush=True)
        return result
    assert '收割' in approach(169,-287)
    assert use()['store']['wheat']==4
    assert use()['store']['wheat']==4
    assert '枫露' in approach(174,-302.55)
    assert use()['collected']==1
    assert use()['collected']==1
    assert '柑实' in approach(173,-292)
    assert use()['collected']==2
    assert '交谈' in approach(159,-336.9)
    use()
    assert '谷仓' in approach(163,-340.4)
    use()
    advance(120)
    page.reload()
    page.wait_for_function('()=>window.waReview?.ready()')
    page.locator('#wa-village-select').select_option('maplevale')
    page.wait_for_selector('#wa-title.hidden',state='attached')
    page.wait_for_function('()=>waReview.visitState().ready')
    f=advance(70)
    assert f['store']['wheat']==4 and f['collected']==2
    assert not page.evaluate('waReview.powerState().warning')
    print('Harvest, cooldown, tap, stock, greeter and reload passed',flush=True)

def verify(page,out):
    page.wait_for_function('()=>window.waReview?.ready()')
    page.locator('#wa-village-select').select_option('maplevale')
    page.wait_for_selector('#wa-title.hidden',state='attached')
    page.wait_for_function('()=>waReview.visitState().ready')
    if os.getenv('QUICK'):
        page.evaluate('waReview.advance(35)')
        exercise(page)
        return
    page.evaluate('waReview.advance(75,true)')
    page.screenshot(path=out/'M3-Play.png')
    print('start',page.evaluate('waReview.settlementState()'),flush=True)
    mode=None
    states={}
    for name,x,z,yaw,pitch in shots:
        if os.getenv('SHOTS') and name not in os.environ['SHOTS'].split(','):continue
        phase=name.split('-')[0].lower()
        if mode!=phase:
            page.evaluate('time=>waReview.clearSky(time)',phase)
            mode=phase
        s=page.evaluate("""args=>{
            const {image,...metrics}=waReview.atlas(...args,.05,'off')
            return {...metrics,...waReview.settlementState()}
        }""",[x,z,yaw,pitch])
        assert s['mode']==phase and s['weather']=='clear', s
        assert page.locator('.wa-env-btn.active[data-time]').get_attribute('data-time')==phase
        assert s['calls']<=280 and s['triangles']<=1200000
        assert all(d['calls']<=4 for d in s['villages'])
        if name=='Night-Grid':
            assert any(d['regionId']=='outpost07' and d['lights']>0 for d in s['villages'])
        states[name]=s
        print(name,s['calls'],s['triangles'],s['metres'],s['mode'],s['sun'],flush=True)
        (out/'metrics.json').write_text(json.dumps(states,ensure_ascii=False,indent=2))
        page.screenshot(path=out/('M3-'+name+'.png'))
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('out', type=Path)
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=[
            '--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-watchdog'])
        page=browser.new_page(viewport={'width':1600,'height':900},device_scale_factor=1,locale='zh-CN')
        errors=[]
        page.on('pageerror',lambda e: (errors.append(str(e)),print(str(e)[:320],flush=True)))
        def capture(message):
            if message.type=='error' or 'survey camera' in message.text:
                errors.append(message.text[:320])
                print(errors[-1],flush=True)
        page.on('console',capture)
        page.set_default_timeout(120000)
        try:
            page.add_init_script("""localStorage.setItem("wildark.graphics.v1",JSON.stringify({pixels:"off",resolution:"native",high:true,pointer:"free"}))""")
            page.goto(args.url.rstrip('/')+'/')
            verify(page,args.out)
            assert not errors, errors
        finally:
            browser.close()
if __name__=='__main__':
    main()
