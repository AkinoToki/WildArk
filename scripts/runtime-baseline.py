"""Chromium measurements on a local production build. No instrumentation outside ?baseline=1.
Example: python scripts/runtime-baseline.py web-build --scene storm --runs 3 --frames 600
Use --software in a VM. These results must not be extrapolated to a physical GPU.
"""
import argparse
import functools
import http.server
import json
import math
import os
from pathlib import Path
import threading
import platform
from playwright.sync_api import sync_playwright


class Local(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def resident_bytes(browser):
    # Linux only, for this isolated Chromium process tree. Shared pages can be counted more than once.
    if platform.system() != 'Linux':
        return None
    session = browser.new_browser_cdp_session()
    try:
        processes = session.send('SystemInfo.getProcessInfo')['processInfo']
        sizes = []
        for process in processes:
            lines = Path('/proc',str(process['id']),'status').read_text().splitlines()
            sizes.extend(int(line.split()[1])*1024 for line in lines if line.startswith('VmRSS:'))
        return sum(sizes) or None
    except (OSError, ValueError):
        return None
    finally:
        session.detach()


def measure(browser, url, args, run):
    with browser.new_context(viewport={'width': args.width, 'height': args.height}, locale='zh-CN') as context:
        page = context.new_page()
        page.set_default_timeout(240000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)[:150]))
        if args.fixture:
            data = json.loads(args.fixture.read_text(encoding='utf8'))
            state = data['snapshot']
            meta = dict(activeSlot=0,revision=state['header']['revision'],schemaVersion=1,tabId='baseline')
            # An isolated browser context, discarded at the end of this run.
            page.add_init_script('localStorage.setItem("wildark.recovery.v1.slot0",'+json.dumps(json.dumps(data))+');'
                                'localStorage.setItem("wildark.recovery.v1.meta",'+json.dumps(json.dumps(meta))+');')
        page.goto(url + '?baseline=1', wait_until='domcontentloaded')
        page.locator('#wa-deploy-btn:enabled').wait_for()
        deploy = {'storm':'recovery', 'home':'recovery'}.get(args.scene, args.scene)
        page.locator('#wa-' + deploy + '-btn:enabled').evaluate('button=>button.click()')
        if args.scene in ('storm', 'home'):
            page.locator('.wa-field-cue').wait_for()
            page.keyboard.press('f')
            page.locator('[data-action="' + args.scene + '_trial"]').click()
            page.locator('.wa-order').wait_for()
        page.wait_for_function('window.waPerformance?.frames.length >= 1')
        # Keep both loading and settled statistics. No frame interception or dropped draws.
        start = page.evaluate('window.waPerformance.frames.length') + args.warmup
        if start + args.frames > 18000:
            raise RuntimeError('Frame sample exceeded the local buffer. Reduce warmup or frame count.')
        page.wait_for_function('n=>window.waPerformance.frames.length>=n', arg=start+args.frames,
                                timeout=max(240000, args.frames*20000))
        data = page.evaluate("""() => {
          const canvas = document.querySelector('#app > canvas'), gl=canvas.getContext('webgl2');
          const info = gl.getExtension('WEBGL_debug_renderer_info');
          return {...window.waPerformance, gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown',
            bytes:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
              .reduce((total,r)=>total+r.encodedBodySize,0),
            saveBytes: Object.keys(localStorage).filter(k=>k.startsWith('wildark.'))
              .reduce((sum,k)=>sum+new Blob([localStorage[k]]).size,0)};
        }""")
        if errors:
            raise RuntimeError(errors)
        session = context.new_cdp_session(page)
        session.send('Performance.enable')
        stats = {e['name']:e['value'] for e in session.send('Performance.getMetrics')['metrics']}
        frames = sorted(data.pop('frames')[start:start+args.frames])
        def percentile(percent):
            return round(frames[math.ceil(len(frames)*percent/100)-1], 3)
        return dict(run=run, scene=args.scene, chromium=browser.version, os=platform.system(),
                    logicalCPUs=os.cpu_count(), viewport=[args.width,args.height], count=len(frames),
                    fps=round(1000*len(frames)/sum(frames), 2), medianMs=percentile(50), p95Ms=percentile(95),
                    over100ms=sum(1 for ms in frames if ms>100), jsHeapBytes=stats['JSHeapUsedSize'],
                    domNodes=stats['Nodes'], linuxProcessRssSum=resident_bytes(browser),
                    queuedSteps=math.floor(data['maxAccumulatorMs']/100) if 'maxAccumulatorMs' in data else None,
                    **data)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('build', type=Path)
    p.add_argument('--fixture', type=Path, help='Optional local recovery export, e.g. a 12-house estate')
    p.add_argument('--scene', choices=['deploy','lake','mine','east','astra','recovery','home','storm'], default='deploy')
    p.add_argument('--runs', type=int, default=3)
    p.add_argument('--frames', type=int, default=300)
    p.add_argument('--warmup', type=int, default=30)
    p.add_argument('--width', type=int, default=1280)
    p.add_argument('--height', type=int, default=720)
    p.add_argument('--software', action='store_true')
    args = p.parse_args()
    if args.frames < 1 or args.warmup < 0 or args.frames + args.warmup > 17000 or args.runs < 1:
        p.error('Choose positive runs/frames, non-negative warmup, and at most 17000 frames total per run.')
    handler = functools.partial(Local, directory=str(args.build.resolve()))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        flags = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] if args.software else []
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=flags)
        for n in range(args.runs):
            report = measure(browser,'http://127.0.0.1:%d/' % server.server_port, args, n+1)
            print(json.dumps(report, ensure_ascii=False),flush=True)
        browser.close()
        server.shutdown()
