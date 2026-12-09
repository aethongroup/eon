# Browser test: entity search/filter, keyboard tabs, activity-log CSV, last-backup date, offline mode.
# Needs Playwright (python) and a server on :8124 that serves web/public with its _headers.
from playwright.sync_api import sync_playwright
import csv, io
import sys
URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8124/'
fails=[]
def check(c,m):
    print(('ok   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(accept_downloads=True,viewport={'width':1000,'height':900}); errs=[]
    ctx.add_init_script("localStorage.setItem('eon_lang','en')")
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)[:150])); pg.on('console',lambda m:errs.append(m.text[:150]) if m.type=='error' and '404' not in m.text else None)
    pg.goto(URL+'#/new',wait_until='networkidle'); pg.wait_for_timeout(3400)
    for n,t in (('Alpha','research'),('Beta','writing'),('=cmd|evil','calm')):
        pg.goto(URL+'#/new'); pg.wait_for_timeout(500)
        pg.fill('#fn',n); pg.fill('#fp','Entity '+n); pg.fill('#ft',t); pg.fill('#fs',t); pg.fill('#fg','Stay useful')
        pg.evaluate("document.getElementById('gGo').click()"); pg.wait_for_timeout(1400)
    # search / filter
    pg.goto(URL+'#/entities'); pg.wait_for_timeout(900)
    check(pg.locator('#eg .ag').count()==3,'entities page lists 3 cards')
    pg.fill('#eq','beta'); pg.wait_for_timeout(200)
    check(pg.locator('#eg .ag').count()==1,'search narrows to 1 card')
    pg.fill('#eq','zzz'); pg.wait_for_timeout(200)
    check('match' in pg.inner_text('#eg').lower(),'no-match message shown')
    pg.fill('#eq','')
    states=pg.evaluate("Object.values(window.__EON.DB().entities).map(e=>e.lifecycle)")
    pick=states[0]; pg.select_option('#ef',pick); pg.wait_for_timeout(200)
    check(pg.locator('#eg .ag').count()==states.count(pick),'state filter shows only '+pick+' entities')
    pg.select_option('#ef','ALL'); pg.wait_for_timeout(200)
    check(pg.locator('#eg .ag').count()==3,'filter reset restores all cards')
    pg.fill('#eq','alpha'); pg.locator('#eg .ag a').first.click(); pg.wait_for_timeout(800)
    check(pg.evaluate("location.hash").startswith('#/e/'),'card link still opens the entity after filtering')
    # keyboard tabs
    pg.focus('.tab[data-tab].on'); pg.keyboard.press('ArrowRight'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
    check(pg.locator('.tab.on').count()==1 and pg.get_attribute('.tab.on','aria-selected')=='true','entity tabs work from the keyboard')
    # audit CSV
    pg.goto(URL+'#/about'); pg.wait_for_timeout(800)
    check('never' in pg.inner_text('#bkL'),'last backup says never')
    with pg.expect_download() as d: pg.click('#bkA')
    raw=open(d.value.path(),encoding='utf-8-sig').read(); rows=list(csv.reader(io.StringIO(raw)))
    check(rows[0]==['time','entity','kind','text'] and len(rows)>3,'CSV has header and rows')
    check(any(r[1].startswith("'=cmd") for r in rows[1:]),'formula-looking names are neutralised in CSV')
    with pg.expect_download() as d2: pg.click('#bkX')
    check('never' not in pg.inner_text('#bkL'),'last backup updates after an export')
    # offline
    pg.goto(URL,wait_until='networkidle'); pg.wait_for_timeout(3600)
    pg.evaluate("navigator.serviceWorker.ready"); pg.wait_for_timeout(800)
    pg.reload(wait_until='networkidle'); pg.wait_for_timeout(3600)
    check(pg.evaluate("!!navigator.serviceWorker.controller"),'service worker controls the page')
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(4000)
    txt=pg.inner_text('body')
    check(len(txt)>200 and 'EON' in txt,'app loads while offline')
    pg.goto(URL+'#/entities'); pg.wait_for_timeout(1200)
    check(pg.locator('#eg .ag').count()==3,'entities still available offline')
    check(not errs,'no console/page errors: '+str(errs[:3]))
    b.close()
raise SystemExit(1 if fails else 0)
