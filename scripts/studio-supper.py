"""Run vite-node scripts/studio-supper-demo.ts first.
Usage: python scripts/studio-supper.py [offline.html] [album]
Set CHROMIUM for an alternate executable. On slow software GL, SUPPER_SAMPLE=1
submits complete scene draws only when capturing evidence.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import Error as BrowserError, sync_playwright

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'dist/WildArk.html'
album = Path(sys.argv[2]) if len(sys.argv) > 2 else root / '.review/supper'
album.mkdir(parents=True, exist_ok=True)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width': 650, 'height': 430}, offline=True,
                                  device_scale_factor=float(os.getenv('SUPPER_DPR', '1')), locale='zh-CN', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(240000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda e: errors.append(e.text[:400]) if e.type == 'error' else None)
    page.on('request', lambda req: errors.append(req.url[:200])
            if req.url.startswith(('https:', 'http:')) else None)

    # Only seed an isolated context before boot. Subsequent writes belong to the game.
    sampled = os.getenv('SUPPER_SAMPLE') == '1'
    if sampled:
        # SwiftShader can take seconds per frame. Leave rAF, time, physics, input
        # and HUD alone. Drop redundant WebGL draws between real screenshots.
        page.add_init_script('''{
          window.supperFrame = false;
          const gl = WebGL2RenderingContext.prototype;
          for (const method of ['clear', 'drawArrays', 'drawElements', 'drawElementsInstanced',
                                'drawArraysInstanced', 'drawRangeElements']) {
            const original = gl[method];
            gl[method] = function(...args) {
              if (!window.supperFrame) return;
              if (method !== 'clear') ++window.supperDraws;
              return original.apply(this, args);
            };
          }
        }''')
    fixture = (root / '.review/Supper-demo.json').read_text()
    page.add_init_script("""{
      const sample = FIXTURE;
      localStorage.setItem('wildark.recovery.v1.slot0',JSON.stringify({checksum:sample.checksum,snapshot:sample.snapshot}));
      localStorage.setItem('wildark.recovery.v1.meta',JSON.stringify({activeSlot:0,revision:sample.snapshot.header.revision,schemaVersion:1,tabId:'test15'}));
      localStorage.setItem('wildark.graphics.v1', JSON.stringify({pointer:'free',high:false,clouds:false,gi:false,fps:60}));
    }""".replace('FIXTURE', fixture))
    print('Loading', source, flush=True)
    page.goto(source.resolve().as_uri(), wait_until='domcontentloaded')
    page.locator('#wa-recovery-btn:enabled').evaluate('button => button.click()')
    print('Entering 07', flush=True)
    jars = page.locator('.wa-jar')
    cue = page.locator('.wa-field-cue')
    title = cue.locator(':scope > :first-child')
    page.locator('.wa-field-cue').wait_for(state='attached')
    page.on('console', lambda msg: print(msg.text, flush=True) if msg.text.startswith('Cue:') else None)
    page.evaluate('''() => {
        const cue = document.querySelector('.wa-field-cue');
        let prev;
        new MutationObserver(() => {
          const text = cue.hidden ? '' : cue.textContent;
          if (text && text !== prev) console.log('Cue: ' + text);
          prev = text;
        }).observe(cue, {childList:true, subtree:true});
    }''')
    evidence = {}
    saved = """() => {
      const k = 'wildark.recovery.v1.';
      const meta = JSON.parse(localStorage.getItem(k+'meta'));
      return JSON.parse(localStorage.getItem(k+'slot'+meta.activeSlot)).snapshot.ecology;
    }"""

    def render(name):
        if sampled:
            # Wait for one complete draw, even if a frame is skipped by the FPS cap.
            draws = page.evaluate("""async () => {
              const frame = () => new Promise(requestAnimationFrame);
              window.supperDraws = 0;
              window.supperFrame = true;
              for (let n = 0; n < 30 && !window.supperDraws; ++n) await frame();
              window.supperFrame = false;
              if (!window.supperDraws) throw Error("No scene rendered");
              return window.supperDraws;
            }""")
            print('WebGL draws', draws, flush=True)
        page.screenshot(path=album / (name + '.png'), timeout=45000)

    def capture(name):
        ecology = page.evaluate(saved)
        data = dict(cue=cue.inner_text(),
                    energy=jars.evaluate_all("els=>els.map(el=>Number(el.getAttribute('aria-valuenow')))"),
                    stock=ecology['stock'], cooked=ecology['ledger']['cooked'],
                    eaten=ecology['ledger']['rationsUsed'], buffTicks=ecology['buffTicks'])
        print(name, data, flush=True)
        evidence[name] = data
        (album/'evidence.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2))
        if not sampled or name in ('02-rest', '04-cooked'):
            try:
                render(name)
            except BrowserError as error:
                errors.append(str(error))
                print(name, error, flush=True)
        return data

    page.locator('.wa-jar.active').wait_for()
    # Aimed tap spends SP that cannot regenerate passively above the emergency floor.
    print('Spending SP', flush=True)
    page.mouse.move(320, 210)
    page.mouse.down(button='right')
    page.mouse.click(320, 210)
    page.mouse.up(button='right')
    # Advance controls by rendered frames, even on a software WebGL renderer.
    def move(steps):
        return page.evaluate("""async steps=>{
          const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:'Key'+code,key:code.toLowerCase(),bubbles:true}));
          const f=()=>new Promise(res=>requestAnimationFrame(res));
          let last=await f(), trace=[];
          for(const [keys,n] of steps){
            for(const k of keys)key(k,true);
            for(let i=0;i<n;i++){
              const ts=await f();trace.push(Math.round(ts-last));last=ts
            }
            for(const k of keys)key(k,false);
          }
          return trace;
        }""",steps)

    def pos():
        page.keyboard.press('o')
        loc = page.locator('.wa-atlas > g[pointer-events="none"]')
        loc.wait_for(state='visible')
        point = loc.get_attribute('transform')[10:-1].split()
        x, z = [float(a) / 3 - 50 for a in point]
        print('map', x, z, flush=True)
        page.keyboard.press('Escape')
        return x, z

    print(move([['AS', 10], ['A', 5], ['', 2]]))
    print('SP', jars.evaluate_all("els=>els.map(el=>el.getAttribute('aria-valuenow'))"), flush=True)
    for _ in range(12):
        if cue.is_visible() and '进入' in cue.inner_text():
            break
        x, z = pos()
        dx, dz = 48.62 - x, 4 - z
        if abs(dx) > abs(dz):
            key, dist = ('A' if dx < 0 else 'D'), abs(dx)
        else:
            key, dist = ('W' if dz < 0 else 'S'), abs(dz)
        print('adjust', key, move([[key, max(1, round(dist / .37))], ['', 3]]))
    cue.filter(has_text='进入松风小屋').wait_for()
    print('Approaching door', flush=True)
    page.mouse.move(648, 210)
    page.mouse.down(button='right')
    page.mouse.move(0, 210)
    page.mouse.up(button='right')

    page.keyboard.press('f')
    print('Pressed F', flush=True)
    cue.filter(has_text='出门').wait_for(timeout=220000)
    print('Entered', flush=True)

    assert not page.locator('.wa-fielddesk').is_visible()
    # The angled bed stops the capsule alongside the stove. Allow extra
    # frames in case a faster renderer advances only a partial movement step.
    for n in [7] + [3] * 9:
        print(move([['A', n], ['', 2]]), flush=True)
        message = cue.inner_text()
        print('Furniture', message, flush=True)
        if '暖炉' in message and '1/8' in message:
            break
    assert '暖炉' in message and '1/8' in message, message

    def select(label, key='ArrowRight'):
        page.keyboard.press(key)
        title.filter(has_text=label).wait_for()

    select('上床睡眠', 'ArrowLeft')
    select('床边休息', 'ArrowLeft')
    tired = capture('01-bed')
    assert len(tired['energy']) == 4 and 20 < min(tired['energy']) < 100
    page.keyboard.press('f')
    title.filter(has_text='起身').wait_for()
    page.wait_for_function('''() => [...document.querySelectorAll('.wa-jar')]
        .every(el => Number(el.getAttribute('aria-valuenow')) === 100)''')
    rested = capture('02-rest')
    assert rested['energy'] == [100] * 4
    page.keyboard.press('f')
    title.filter(has_text='熄灭暖炉').wait_for()
    select('烹饪行粮')
    before = capture('03-kitchen')
    page.keyboard.press('f')
    page.wait_for_function(f"() => ({saved})().ledger.cooked === 1")
    select('食用行粮 ×1')
    cooked = capture('04-cooked')
    costs = dict(grain=2, sapMl=200, honey=1, ration=-1)
    assert {k: before['stock'][k] - cooked['stock'][k] for k in costs} == costs
    assert before['cooked'] == 0 and cooked['cooked'] == 1 and cooked['stock']['ration'] == 1
    assert cooked['eaten'] == cooked['buffTicks'] == 0
    page.keyboard.press('f')
    page.wait_for_function(f"() => ({saved})().ledger.rationsUsed === 1")
    title.filter(has_text='食用行粮 ×0').wait_for()
    eaten = capture('05-eaten')
    assert eaten['stock']['ration'] == 0 and 0 < eaten['buffTicks'] <= 900
    browser.close()
    assert not errors, errors
