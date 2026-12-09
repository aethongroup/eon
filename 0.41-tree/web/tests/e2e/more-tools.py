# Browser test: offline banner, install button, keyboard-shortcut help (and its palette entry).
# Needs Playwright (python) and a server on :8124 that serves web/public with its _headers.
import sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8124/'
fails = []
def check(c, m):
    print(('ok   ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1000, 'height': 900}); errs = []
    ctx.add_init_script("localStorage.setItem('eon_lang','en')")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:150])); pg.on('console', lambda m: errs.append(m.text[:150]) if m.type == 'error' and '404' not in m.text else None)
    pg.goto(URL + '#/about', wait_until='networkidle'); pg.wait_for_timeout(3400)
    # offline banner
    check(pg.locator('#netbar').count() == 0, 'no offline banner while online')
    ctx.set_offline(True); pg.wait_for_timeout(300)
    check(pg.locator('#netbar[role=status]').count() == 1 and 'offline' in pg.inner_text('#netbar').lower(), 'offline banner appears when the network drops')
    ctx.set_offline(False); pg.wait_for_timeout(300)
    check(pg.locator('#netbar').count() == 0, 'banner disappears when the network returns')
    # install button (synthetic beforeinstallprompt)
    check(pg.locator('#ins').count() == 0, 'no install card without an install prompt')
    pg.evaluate("""()=>{const ev=new Event('beforeinstallprompt',{cancelable:true});ev.prompt=()=>{window.__prompted=(window.__prompted||0)+1};window.dispatchEvent(ev)}""")
    pg.wait_for_timeout(500)
    check(pg.locator('#ins').count() == 1, 'install card appears on About once the browser offers installation')
    pg.click('#ins'); pg.wait_for_timeout(400)
    check(pg.evaluate("window.__prompted") == 1 and pg.locator('#ins').count() == 0, 'Install triggers the browser prompt once and hides the card')
    # help dialog
    pg.goto(URL + '#/'); pg.wait_for_timeout(600)
    pg.keyboard.press('Shift+Slash'); pg.wait_for_timeout(250)
    check(pg.locator('#pal [role=dialog] h2').count() == 1 and pg.evaluate("document.activeElement.id") == 'hlpX', '? opens the shortcuts help with focus inside')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    check(pg.locator('#pal').count() == 0, 'Escape closes the help')
    pg.keyboard.press('Control+k'); pg.keyboard.type('shortcuts'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    check(pg.locator('#pal #hlpT').count() == 1, 'palette entry opens the help')
    pg.click('#hlpX'); pg.wait_for_timeout(150)
    pg.goto(URL + '#/entities'); pg.wait_for_timeout(600)
    pg.keyboard.press('Control+k'); pg.keyboard.type('?'); pg.wait_for_timeout(200)
    check(pg.locator('#pal #hlpT').count() == 0, 'typing ? inside a text field does not open the help')
    check(not errs, 'no console/page errors: ' + str(errs[:3]))
    b.close()
raise SystemExit(1 if fails else 0)
