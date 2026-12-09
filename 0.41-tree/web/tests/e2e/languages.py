# Browser test: the fully translated languages show the new screens translated (Backup card, palette), fill their
# placeholders, never overflow and raise no errors. Needs Playwright (python) and a server on :8124 serving web/public.
import sys, json, re, os, unicodedata
from playwright.sync_api import sync_playwright
URL = 'http://localhost:8124/'
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = os.path.join(HERE, '..', '..', 'public')
LANGS = ['es', 'fr', 'de', 'pt', 'it', 'ru', 'tr', 'zh', 'ja', 'ko', 'hi', 'ur', 'fa', 'id']
def table(code):
    s = open(os.path.join(PUB, 'i18n', code + '.js'), encoding='utf8').read()
    return json.loads(re.search(r'\]=(\{.*\});\s*$', s, re.S).group(1))
strip = lambda x: ''.join(c for c in unicodedata.normalize('NFKD', x.casefold()) if not unicodedata.combining(c)).replace('ı', 'i')
fails = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for lang in LANGS:
        t = table(lang); ctx = b.new_context(viewport={'width': 390, 'height': 900}); ctx.add_init_script(f"localStorage.setItem('eon_lang','{lang}')")
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
        pg.goto(URL + '#/about', wait_until='networkidle'); pg.wait_for_timeout(3600); pg.wait_for_timeout(800)
        body = pg.inner_text('body')
        ok_title = strip(t['Backup and restore']) in strip(body)
        ok_last = strip(t['Last backup: {date}'].replace('{date}', '')).strip() in strip(body)
        raw = bool(re.search(r'\{(date|name|added|updated|skipped)\}', body))
        ov = pg.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        pg.keyboard.press('Control+k'); pg.wait_for_timeout(400); pal = pg.inner_text('#pal'); ok_pal = t['Action'] in pal and t['Keyboard shortcuts'] in pal; pg.keyboard.press('Escape')
        open('/tmp/empty_bk.json', 'w').write(json.dumps({'format': 'eon-backup', 'version': 1, 'entities': {}}))
        pg.set_input_files('#bkF', '/tmp/empty_bk.json'); pg.wait_for_timeout(500)
        toast = pg.evaluate("(([...document.querySelectorAll('.toast')].pop())||{}).innerText||''")
        ok_toast = '{' not in toast and '0' in toast
        good = ok_title and ok_last and ok_pal and ok_toast and not raw and not ov and not errs
        print(('ok   ' if good else 'FAIL ') + f'{lang}: title={ok_title} last={ok_last} palette={ok_pal} toast={ok_toast} raw={raw} overflow={ov} errors={errs}')
        if not good: fails.append(lang)
        ctx.close()
    b.close()
sys.exit(1 if fails else 0)
