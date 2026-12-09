# Browser test for backup/restore. Needs Playwright (python) and a static server on :8124 serving web/public
# (e.g. `npx serve -l 8124 web/public`). Not part of `npm test` because it needs a browser.
import json, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8124/'
fails = []
def check(c, m):
    print(('ok   ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={'width': 1100, 'height': 900})
    ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('eon_lang','en')}")
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    pg.goto(URL + '#/new', wait_until='networkidle'); pg.wait_for_timeout(3300)
    for n in ('Alpha', 'Beta'):
        pg.goto(URL + '#/new'); pg.wait_for_timeout(500)
        pg.fill('#fn', n); pg.fill('#fp', 'Backup test entity ' + n); pg.fill('#ft', 'calm'); pg.fill('#fs', 'research'); pg.fill('#fg', 'Stay useful')
        pg.evaluate("document.getElementById('gGo').click()"); pg.wait_for_timeout(1500)
    pg.goto(URL + '#/about'); pg.wait_for_timeout(800)
    check(pg.locator('#bk').count() == 1, 'backup card is on the About page')
    with pg.expect_download() as d: pg.click('#bkX')
    path = d.value.path(); data = json.load(open(path))
    check(data['format'] == 'eon-backup' and len(data['entities']) == 2, 'export has 2 entities')
    check('keys' not in data, 'private keys are NOT included by default')
    pg.check('#bkK')
    with pg.expect_download() as d2: pg.click('#bkX')
    data2 = json.load(open(d2.value.path()))
    check(len(data2.get('keys', {})) == 2, 'keys are included only when ticked')
    # wipe everything and restore
    pg.evaluate("localStorage.removeItem('eon_v1');localStorage.removeItem('eon_keys_v1')"); pg.reload(wait_until='networkidle'); pg.wait_for_timeout(3300)
    pg.goto(URL + '#/about'); pg.wait_for_timeout(500)
    check(pg.evaluate("JSON.parse(localStorage.getItem('eon_v1')||'{\"entities\":{}}').entities && Object.keys(JSON.parse(localStorage.getItem('eon_v1')||'{\"entities\":{}}').entities).length") == 0, 'storage is empty before restore')
    pg.set_input_files('#bkF', d2.value.path()); pg.wait_for_timeout(800)
    st = pg.evaluate("JSON.parse(localStorage.getItem('eon_v1'))"); ks = pg.evaluate("JSON.parse(localStorage.getItem('eon_keys_v1')||'{}')")
    check(len(st['entities']) == 2 and sorted(e['name'] for e in st['entities'].values()) == ['Alpha', 'Beta'], 'restore brings both entities back')
    check(len(ks) == 2, 'restore brings the keys back')
    # restoring the same file again changes nothing (merge, newer wins)
    pg.set_input_files('#bkF', d2.value.path()); pg.wait_for_timeout(600)
    check(len(pg.evaluate("JSON.parse(localStorage.getItem('eon_v1'))").get('entities')) == 2, 'second restore does not duplicate')
    # hostile / malformed files are rejected without touching data
    bad = {'format': 'eon-backup', 'version': 1, 'entities': {'__proto__': {'id': '__proto__', 'name': 'x'}, 'eon_zzzzzzzzzz': {'id': 'eon_zzzzzzzzzz', 'name': '<img src=x onerror=alert(1)>'}, 'eon_0123456789': {'id': 'eon_9999999999', 'name': 'mismatch'}}}
    open('/tmp/bad.json', 'w').write(json.dumps(bad)); open('/tmp/notjson.json', 'w').write('hello')
    pg.set_input_files('#bkF', '/tmp/bad.json'); pg.wait_for_timeout(600)
    check(len(pg.evaluate("JSON.parse(localStorage.getItem('eon_v1'))").get('entities')) == 2, 'hostile entities are skipped')
    check(pg.evaluate("({}).polluted") is None, 'no prototype pollution')
    pg.set_input_files('#bkF', '/tmp/notjson.json'); pg.wait_for_timeout(400)
    check(len(pg.evaluate("JSON.parse(localStorage.getItem('eon_v1'))").get('entities')) == 2, 'non-JSON file leaves data intact')
    check(not errs, 'no page errors: ' + str(errs))
    b.close()
sys.exit(1 if fails else 0)
