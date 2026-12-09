# Browser test: command palette (Ctrl+K), entity sort, memory search, chat export, backup reminder.
# Needs Playwright (python) and a server on :8124 that serves web/public with its _headers.
import sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8124/'
fails = []
def check(c, m):
    print(('ok   ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={'width': 1000, 'height': 900}); errs = []
    ctx.add_init_script("localStorage.setItem('eon_lang','en')")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:150])); pg.on('console', lambda m: errs.append(m.text[:150]) if m.type == 'error' and '404' not in m.text else None)
    pg.goto(URL + '#/new', wait_until='networkidle'); pg.wait_for_timeout(3400)
    for n in ('Charlie', 'Alpha', 'Bravo'):
        pg.goto(URL + '#/new'); pg.wait_for_timeout(500)
        pg.fill('#fn', n); pg.fill('#fp', 'Entity ' + n); pg.fill('#ft', 'calm'); pg.fill('#fs', 'research'); pg.fill('#fg', 'Stay useful')
        pg.evaluate("document.getElementById('gGo').click()"); pg.wait_for_timeout(1300)
    # seed memory + chat on Bravo
    pg.evaluate("""()=>{const D=window.__EON.DB().entities;const b=Object.values(D).find(e=>e.name==='Bravo');
      for(let i=0;i<20;i++)b.mem.push({id:'m'+i,type:'semantic',text:'fact number '+i+(i===17?' about tea':''),ts:Date.now()});
      b.chat.push({role:'user',text:'hello there',ts:Date.now()},{role:'entity',text:'hi, line one\\nline two',ts:Date.now()});}""")
    # palette
    pg.goto(URL + '#/'); pg.wait_for_timeout(800)
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(200)
    check(pg.locator('#pal [role=dialog]').count() == 1, 'Ctrl+K opens the palette')
    check(pg.evaluate("document.activeElement.id")=='pq', 'search input is focused')
    pg.keyboard.type('alp'); pg.wait_for_timeout(150)
    check(pg.locator('#pl li[role=option]').count() == 1, 'typing filters results')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
    check(pg.evaluate("location.hash").startswith('#/e/') and pg.locator('#pal').count() == 0, 'Enter opens the entity and closes the palette')
    pg.click('#bK'); pg.wait_for_timeout(150); pg.keyboard.type('about'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowUp'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
    check(pg.evaluate("location.hash")=='#/about','header button + arrow keys navigate to a page')
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(150); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    check(pg.locator('#pal').count() == 0, 'Escape closes the palette')
    theme0 = pg.evaluate("document.documentElement.getAttribute('data-theme')")
    pg.keyboard.press('Control+k'); pg.keyboard.type('toggle'); pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    check(pg.evaluate("document.documentElement.getAttribute('data-theme')") != theme0, 'palette action toggles the theme')
    # sort
    pg.goto(URL + '#/entities'); pg.wait_for_timeout(900)
    pg.select_option('#es', 'name'); pg.wait_for_timeout(200)
    names = pg.locator('#eg .ag h2, #eg .ag h3, #eg .ag b').all_inner_texts()
    order = [n for n in names if n in ('Alpha', 'Bravo', 'Charlie')]
    check(order[:3] == ['Alpha', 'Bravo', 'Charlie'], 'sort by name: ' + str(order[:3]))
    pg.select_option('#es', 'mem'); pg.wait_for_timeout(200)
    order = [n for n in pg.locator('#eg .ag h2, #eg .ag h3, #eg .ag b').all_inner_texts() if n in ('Alpha', 'Bravo', 'Charlie')]
    check(order[0] == 'Bravo', 'sort by memories puts Bravo first')
    # memory search + chat export
    bid = pg.evaluate("Object.values(window.__EON.DB().entities).find(e=>e.name==='Bravo').id")
    pg.goto(URL + '#/e/' + bid); pg.wait_for_timeout(700)
    pg.evaluate("document.querySelector('.tab[data-tab=mem]').click()"); pg.wait_for_timeout(500)
    check(pg.locator('.tg[data-q]:not([hidden])').count() == 12, 'memory shows 12 rows by default')
    pg.fill('#mq', 'tea'); pg.wait_for_timeout(150)
    check(pg.locator('.tg[data-q]:not([hidden])').count() == 1, 'memory search finds a row beyond the first 12')
    pg.fill('#mq', ''); pg.wait_for_timeout(150)
    check(pg.locator('.tg[data-q]:not([hidden])').count() == 12, 'clearing search restores the default view')
    pg.evaluate("document.querySelector('.tab[data-tab=chat]').click()"); pg.wait_for_timeout(500)
    with pg.expect_download() as d: pg.click('#cx')
    md = open(d.value.path(), encoding='utf-8-sig').read()
    check(md.startswith('# Chat with Bravo') and '**You:** hello there' in md and '> line two' in md, 'chat exports as Markdown (multi-line quoted)')
    # backup reminder
    pg.evaluate("""()=>{const D=window.__EON.DB().entities;Object.values(D).forEach(e=>{e.created=Date.now()-40*864e5});localStorage.removeItem('eon_lastbk');localStorage.removeItem('eon_bkdismiss')}""")
    pg.goto(URL + '#/'); pg.wait_for_timeout(300); pg.goto(URL + '#/entities'); pg.wait_for_timeout(300); pg.goto(URL + '#/'); pg.wait_for_timeout(800)
    check(pg.locator('#bkNote').count() == 1, 'backup reminder shows for old, never-backed-up data')
    pg.click('#bkLater'); pg.wait_for_timeout(200)
    check(pg.locator('#bkNote').count() == 0, 'Remind me later hides it')
    pg.goto(URL + '#/entities'); pg.wait_for_timeout(300); pg.goto(URL + '#/'); pg.wait_for_timeout(600)
    check(pg.locator('#bkNote').count() == 0, 'and it stays hidden after navigating')
    check(not errs, 'no console/page errors: ' + str(errs[:3]))
    b.close()
raise SystemExit(1 if fails else 0)
