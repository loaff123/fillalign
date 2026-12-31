"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/fillalign/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/fillalign/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0]])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        assert not review,review
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def load(data):
        loc('#file').set_input_files(dict(name='input.json',mimeType='application/json',buffer=data))

    page.goto(base,wait_until='networkidle')
    assert loc('html').get_attribute('lang')=='en'
    assert loc('.line').count()==6 and '0.3 ms' in loc('#metrics').inner_text()
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    layout()
    page.mouse.move(0, 0)
    page.screenshot(animations="disabled",path=folder/f'{width}.png',full_page=True)
    audit('default')
    assert save('#download')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    assert save("#settings")==subprocess.check_output(["node","cli.mjs","demo","--settings"],cwd=ROOT)
    raw=save('#save')
    assert json.loads(raw)==json.loads((ROOT/'examples/hall.json').read_bytes())
    loc('.line').nth(2).press('Space')
    assert '0.7 … 1.2' in loc('#detail').inner_text()
    loc('summary').first.press('Enter')
    assert '0 ≤ -2' in loc('#proof').inner_text()
    loc('#lang').click()
    assert loc('html').get_attribute('lang')=='zh-CN'
    loc('summary').first.click()
    page.evaluate('window.scrollTo(0,0)')
    layout()
    page.mouse.move(0, 0)
    page.screenshot(animations="disabled",path=folder/f'{width}-zh.png',full_page=True)
    audit('zh')
    loc('#test').click()
    loc('#apply').click()
    assert '0 ms' == loc('#metrics strong').nth(2).inner_text()
    loc('#balcony').click()
    assert '0.004 ms' in loc('#metrics').inner_text()
    loc('#edit').click()
    layout()
    assert loc('#download').is_disabled()
    audit('editor')
    loc('#tick').fill('0')
    loc('#apply').press('Enter')
    assert 'tick' in loc('#editError').inner_text()
    loc('#tick').fill('1')
    loc('#channels .record').nth(1).locator('input').nth(2).fill('100000')
    loc('#newCh').click()
    loc('#channels .record').last.locator('input').first.fill('左侧')
    loc('#newCheck').click()
    loc('#checks .record').last.locator('input').first.fill('侧门')
    loc('#checks .record').last.locator('select').last.select_option('2')
    loc('#channels .record').last.locator('button').click()
    assert '输出' in loc('#editError').inner_text()
    loc('#lang').click()
    loc('#apply').click()
    assert loc('#metrics strong').first.inner_text()=='0 ms'
    assert loc('.line').count()==2
    assert "Unmeasured" not in loc("#outputs").inner_text()
    assert '88.496 ms' in loc('#outputs').inner_text()
    assert json.loads(save('#save'))['checks'][1]['name']=='侧门'
    loc("#edit").click()
    loc("#checks .record").last.locator("button").click()
    loc("#apply").click()
    assert "Unmeasured" in loc("#outputs").inner_text()
    load(b'{')
    page.wait_for_function("document.querySelector('#alert').textContent.includes('JSON')")
    assert loc('.line').count()==1
    load(raw)
    page.wait_for_function("document.querySelectorAll('.line').length===6")
    assert save('#save')==raw
    loc('#edit').click()
    loc('#cancel').click()
    if width in (390,1366):
        big=subprocess.check_output(['node','benchmark.mjs','--case','420'],cwd=ROOT)
        load(big)
        page.wait_for_function("document.querySelectorAll('.line').length===1024")
        layout()
        assert save('#settings')==subprocess.check_output(['node','cli.mjs','-','--settings'],input=big,cwd=ROOT)
        loc('#edit').click()
        assert loc('#page option').count()==64
        loc('#page').select_option('1008')
        assert loc('#checks .record').last.locator('input').first.input_value()=='Seat 1024'
        loc('#checks .record').last.locator('input').first.fill('Back right')
        loc('#page').select_option('0')
        loc('#apply').click()
        assert json.loads(save('#save'))['checks'][-1]['name']=='Back right'
        layout()
    page.reload(wait_until='networkidle')
    assert '0.3 ms' in loc('#metrics').inner_text() and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width, height=height, scans=scans, errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'fillalign'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
