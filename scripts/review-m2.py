"""Vite --mode review. Real keyboard/mouse inputs, no warping or graph edits.
The review clock advances 60 Hz game ticks and renders chosen samples."""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

def verify(page,out):
    states={}
    def advance(n=1):
        return page.evaluate('(n)=>{waReview.advance(n); return waReview.powerState()}',n)
    def record(name, paint=True):
        if paint and not os.getenv('QUICK'):
            page.evaluate('waReview.advance(0,true)')
            page.screenshot(path=out/(name+'.png'))
        s=advance(0)
        states[name]=s
        (out/'metrics.json').write_text(json.dumps(states,indent=2,ensure_ascii=False))
        g=s['grid']
        print(name,s['metres'],s['region'],s['mode'],s.get('active'),s['yaw'],s['cable']['hint'],
              s['cable']['sourceNodeId'],len(g['links']),g['pumpedMl'],flush=True)
        return s
    def deploy():
        page.wait_for_function('()=>window.waReview?.ready()')
        page.locator('#wa-wire-btn').click()
        page.wait_for_selector('#wa-title.hidden',state='attached')
        page.wait_for_function('()=>waReview.visitState().ready')
        state=advance(28)
        if state.get('active'):
            page.keyboard.press('Space')
            advance(2)
        return advance(10)
    def run_to(x):
        return page.evaluate("""x=>{
            let s=waReview.powerState()
            for(let i=0;i<650 && s.metres.x<x;i++) {
                waReview.advance(1);s=waReview.powerState()
                if (!s.cable.active) break
            }
            return s
        }""",x)
    def turn(dx,dy):
        page.mouse.move(80 if dx>0 else 1200,390)
        page.mouse.down(button='right')
        page.mouse.move((80 if dx>0 else 1200)+dx,390+dy)
        page.mouse.up(button='right')
        return advance(23)
    start=deploy()
    record('01-core')
    page.keyboard.press('e')
    assert advance(2)['cable']['active']
    page.keyboard.press('e')
    assert advance(1)['cable']['kind']=='subPylon'
    page.keyboard.press('e')
    assert advance(1)['cable']['kind']=='relayTower'
    page.mouse.click(620,350,button='right')
    assert not advance(1)['cable']['active']
    page.keyboard.press('e')
    assert advance(2)['cable']['active']
    page.keyboard.press('Escape')
    assert not advance(1)['cable']['active']
    page.keyboard.press('e')
    s=advance(2)
    assert s['cable']['active'],s['cable']
    page.keyboard.down('w')
    page.keyboard.down('Shift')
    advance(136)
    record('02-preview')
    for i,x in enumerate([-58,-1,56],1):
        s=run_to(x)
        for _ in range(30):
            if s['cable']['previewValid']: break
            s=advance(2)
        record(f'leg-{i}',False)
        assert s['metres']['x']>=x and s['cable']['previewValid'],s['cable']
        page.mouse.click(640,360)
        s=advance(2)
        assert len(s['grid']['links'])==i and not s['swing'],s['cable']
        if i==1:
            advance(73)
            page.keyboard.press('Space')
            assert advance(24)['mode']=='airborne'
            page.keyboard.press('Space')
            s=advance(6)
            assert s['mode']=='gliding' and s['cable']['active']
            record('03-glide')
        elif i==2:
            advance(53)
            page.keyboard.press('v')
            s=advance(8)
            assert s['mode']=='rolling' and s['cable']['active']
            record('roll',False)
        else:
            advance(67)
        if i>1:
            page.keyboard.up('w')
            advance(18)
            s=turn(-960,-102)
            assert s['cable']['active'] and abs(s['yaw']-start['yaw'])>2.2,s['yaw']
            record('04-relay2' if i==2 else '05-relay3')
            s=turn(960,102)
            assert abs(s['yaw']-start['yaw'])<.002 and s['cable']['active'],s['yaw']
            page.keyboard.down('w')
    s=run_to(111.1)
    page.keyboard.up('w')
    page.keyboard.up('Shift')
    advance(5)
    s=record('06-snap')
    assert s['cable']['snapTargetNodeId']=='pump' and s['cable']['previewValid'],s['cable']
    page.keyboard.press('f')
    early=advance(6)['visual']
    assert 0<early['pulseHop']<1 and not early['pumping'],early
    advance(37)
    late=record('07-current')['visual']
    assert 3<late['pulseHop']<4 and not late['pumping'],late
    running=advance(22)['visual']
    assert running['pumping'] and running['pulseHop']==-1,running
    advance(61)
    s=record('08-pump')
    assert s['visual']['rotor']!=running['rotor']
    g=s['grid']
    assert len(g['links'])==4 and g['pumpRunning'] and g['pumpedMl']>0 and g['pumpSpentJ']>0,g
    assert s['hp']==start['hp'] and not s['cable']['active']
    assert len(g['nodes'])==5 and g['allocatedW']==2000
    assert g['pumpedMl']*2==g['pumpSpentJ'] and g['pumpedMl']==g['channelMl']+g['irrigatedMl']+g['returnedMl']
    page.keyboard.down('d')
    advance(27)
    page.keyboard.up('d')
    advance(18)
    turn(-362,52)
    record('09-bank')
    advance(135)
    page.reload()
    deploy()
    restored=record('reload',False)
    assert not restored.get('warning') and len(restored['grid']['links'])==4
    assert restored['grid']['pumpedMl']>=g['pumpedMl']
    page.keyboard.down('d')
    page.keyboard.down('Shift')
    advance(51)
    page.keyboard.up('d')
    page.keyboard.up('Shift')
    advance(16)
    turn(-178,-156)
    record('10-hub')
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
            page.add_init_script("""localStorage.setItem("wildark.graphics.v1",JSON.stringify({pixels:"off",pointer:"free"}))""")
            page.goto(args.url.rstrip('/')+'/#arrivals')
            verify(page,args.out)
            assert not errors, errors
        finally:
            browser.close()
if __name__=='__main__':
    main()
