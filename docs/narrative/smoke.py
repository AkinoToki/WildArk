"""Optional browser test. python -B smoke.py path/to/WildArk-Amiya-V2.html [chromium]"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=sys.argv[2] if len(sys.argv)>2 else None)
    p=b.new_page(viewport=dict(width=1366,height=950),offline=True,locale='zh-CN')
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith('http') else None)
    p.set_default_timeout(5000)
    p.goto(Path(sys.argv[1]).resolve().as_uri())
    assert '阿米娅' in p.title()
    assert p.locator('[data-speaker="阿米娅"]').count()>=2
    def profile(a):
        p.click('#setup')
        p.click('#'+a)
        p.click('.plain')
        p.wait_for_function("trail.length===1 && setup.size=="+('10' if a=='all' else '0'))
    def walk(expected,choices):
        assert len(expected.split())==len(choices)
        for k,n in zip(expected.split(),choices):
            assert k==p.evaluate("trail.at(-1)[0]"),(k,p.evaluate("trail.at(-1)[0]"))
            p.locator('#options button').nth(int(n)-1).click()
        assert p.locator('#title').inner_text()=='窗边的椅子'
        assert '阿米娅，你坐里面' in p.locator('#body').inner_text()
    profile('none')
    walk('pro lake grain post handle plan run fail run arrival late roof kitchen wash supply bypass dusk bell table last return','231212311111213112122')
    assert p.locator('[data-speaker="管理员"]').count()==0
    profile('all')
    walk('pro post box plan run arrival late star kitchen ask supply freight crate dusk bell home last return','111121211121113122')
    p.click('#back')
    assert p.evaluate("trail.at(-1)[0]")=='return'
    p.keyboard.press('1')
    assert p.evaluate("trail.at(-1)[1]")=='seat'
    p.click('#extra')
    for i in range(16):
        assert p.locator('#chapter').inner_text()=='短章 '+str(i+1).zfill(2)
        p.click('#options button')
    assert p.locator('#title').inner_text()=='窗边的椅子'
    profile('all')
    walk('pro post box plan run arrival late radio kitchen ask supply steps dusk bell bread last return','11111112111111111')
    for w in [375,768,1280]:
        p.set_viewport_size(dict(width=w,height=844))
        bad=p.evaluate("""()=>{
          const bad=[],saved=trail;
          for(const ex of [false,true]){
            extra=ex
            Object.keys(ex?side:main).forEach((k,i)=>{
              trail=[['pro',''],[ex?'end':k,'']];card=i;read(false)
              if(document.documentElement.scrollWidth>innerWidth||!$('options').childElementCount)bad.push(k)
            })
          }
          extra=false;trail=saved;read(false)
          return bad
        }""")
        assert not bad,(w,bad)
    assert not errors,errors
    print('Three routes, undo, all short chapters, 3 viewport widths, offline OK')
    b.close()
