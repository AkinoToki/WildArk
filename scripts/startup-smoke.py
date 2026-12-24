"""Fault injection against a local web build, never a real save or public site."""
import functools
import http.server
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright


class Local(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(pw, url, case, block=None):
    flags = ['--disable-webgl'] if case == 'graphics' else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=flags)
    page = browser.new_page(viewport={'width': 800, 'height': 480}, locale='zh-CN', service_workers='block')
    page.set_default_timeout(180000)
    if block:
        page.route(block, lambda route: route.abort())
    if case == 'fallback':
        # Exercise game state at native rAF cadence on software GL. This is NOT a frame benchmark.
        page.add_init_script("""for (const fn of ['drawArrays','drawElements','drawArraysInstanced',
          'drawElementsInstanced','drawRangeElements']) WebGL2RenderingContext.prototype[fn] = () => {};""")
    page.goto(url, wait_until='domcontentloaded')
    panel = page.locator('#wa-fault')
    if case != 'fallback':
        panel.wait_for(state='visible')
        assert case.upper() in panel.locator('small').text_content(), panel.inner_text()
        assert panel.locator('[data-retry]').is_enabled()
        assert panel.locator('[data-copy]').is_enabled()
    else:
        page.locator('#wa-deploy-btn:enabled').wait_for()
        assert page.locator('#wa-degraded').is_visible()
        page.evaluate("""() => {
          const gl = document.querySelector('#app > canvas').getContext('webgl2');
          window.extension = gl.getExtension('WEBGL_lose_context');
          if (!extension) throw Error('No WEBGL_lose_context');
          extension.loseContext();
        }""")
        panel.wait_for(state='visible')
        assert 'LOST' in panel.locator('small').text_content()
        page.evaluate('window.extension.restoreContext()')
        panel.wait_for(state='hidden')
        page.locator('#wa-deploy-btn:enabled').click()
        page.locator('.wa-jar.active').wait_for()
    browser.close()
    print(case, 'ok', flush=True)


if __name__ == '__main__':
    build = Path(sys.argv[1])
    assert (build / 'index.html').is_file()
    handler = functools.partial(Local, directory=str(build.resolve()))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        root = 'http://127.0.0.1:%d/' % server.server_port
        check(pw, root, 'script', '**/assets/index-*.js')
        check(pw, root, 'graphics')
        check(pw, root, 'physics', '**/assets/rapier*.bin')
        check(pw, root, 'fallback', '**/assets/WildArk-Rabbit*.glb')
        server.shutdown()
