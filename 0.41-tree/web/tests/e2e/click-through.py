# Click-through test: clicks every button, link, select and tab on every page (English/dark phone, Arabic/light desktop),
# sends a chat message through a stubbed model and prints any JavaScript error. Prints 'ISSUES: 0' when clean.
# Needs Playwright (python) and a server on :8124 serving web/public. Skips delete/reset style buttons.
from playwright.sync_api import sync_playwright
import json, re
URL='http://localhost:8124/'
SKIP=re.compile(r'delete|remove|reset|clear|wipe|retire|erase|حذف|مسح|إزالة|تقاعد',re.I)
def api(route):
    u=route.request.url; m=route.request.method
    if '/api/auth/me' in u: return route.fulfill(status=401,body='{"ok":false}',content_type='application/json')
    if '/api/think' in u: return route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'out':{'reply':'stub reply','learn':[{'type':'semantic','text':'a stub memory'}],'summary':'s','rationale':'r','changes':{'add_traits':['x']},'name':'Genesis','purpose':'p','traits':['a'],'skills':['b'],'goals':['c']}}))
    return route.fulfill(status=401,body='{"error":"auth"}',content_type='application/json')
issues={}
def note(where,msg):
    issues.setdefault(msg[:160],[]).append(where)
with sync_playwright() as p:
    b=p.chromium.launch()
    for lang,theme,W in [('en','dark',420),('ar','light',1100)]:
        ctx=b.new_context(viewport={'width':W,'height':900},accept_downloads=True); ctx.add_init_script(f"localStorage.setItem('eon_lang','{lang}');localStorage.setItem('eon_theme','{theme}')")
        ctx.route('**/api/**',api)
        pg=ctx.new_page(); cur=['start']
        pg.on('pageerror',lambda e:note(cur[0],'PAGEERROR '+str(e)))
        pg.on('console',lambda m:note(cur[0],'CONSOLE '+m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
        pg.on('dialog',lambda d:d.dismiss())
        pg.goto(URL+'#/new',wait_until='networkidle'); pg.wait_for_timeout(3400)
        for n in ('Alpha','Beta'):
            pg.goto(URL+'#/new'); pg.wait_for_timeout(400); pg.fill('#fn',n); pg.fill('#fp','Entity '+n); pg.fill('#ft','calm'); pg.fill('#fs','research'); pg.fill('#fg','Stay useful')
            pg.evaluate("document.getElementById('gGo').click()"); pg.wait_for_timeout(1300)
        eid=pg.evaluate("Object.values(window.__EON.DB().entities)[0].id")
        # chat flow
        cur[0]=f'{lang} chat flow'
        pg.evaluate("h=>location.hash=h",'#/e/'+eid); pg.wait_for_timeout(400); pg.evaluate("document.querySelector('.tab[data-tab=chat]').click()"); pg.wait_for_timeout(300)
        pg.evaluate('h=>location.hash=h','#/e/'+eid); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.tab[data-tab=chat]').click()"); pg.wait_for_timeout(500)
        pg.fill('#cm','hello there'); pg.evaluate("document.querySelector('#cs').click()"); pg.wait_for_timeout(1800)
        print('  chat after send:',pg.evaluate("Object.values(window.__EON.DB().entities)[0].chat.map(m=>m.role+': '+m.text)"))
        pg.evaluate("document.querySelector('.tab[data-tab=evo]').click()"); pg.wait_for_timeout(500)
        print('  evo controls:',pg.evaluate("[...document.querySelectorAll('main button')].map(b=>b.id+':'+b.innerText.trim().slice(0,22))"))
        pages=['#/','#/entities','#/net','#/squads','#/market','#/dev','#/about','#/federation','#/new']
        total=0
        pg.evaluate('h=>location.hash=h','#/e/'+eid); pg.wait_for_timeout(700)
        print('TABS:',pg.evaluate("[...document.querySelectorAll('.tab')].map(t=>(t.dataset.tab||'?')+':'+t.innerText.trim())"))
        targets=[(r,None) for r in pages]+[('#/e/'+eid,t) for t in ['chat','mem','gen','evo','gov','aud']]
        for route,tab in targets:
            pg.evaluate("h=>{location.hash=h}",route); pg.wait_for_timeout(500)
            if tab:
                tabs=pg.evaluate("[...document.querySelectorAll('.tab[data-tab]')].map(t=>t.dataset.tab)")
                if tab not in tabs: print('  (no tab',tab,')'); continue
                pg.evaluate("t=>document.querySelector('.tab[data-tab='+t+']').click()",tab); pg.wait_for_timeout(500)
            n=pg.evaluate("document.querySelectorAll('main button:not([disabled]),main a[href^=\"#\"],main select,main summary').length")
            for i in range(min(n,45)):
                pg.evaluate("h=>{if(location.hash!==h)location.hash=h}",route); pg.wait_for_timeout(120)
                if tab:
                    pg.evaluate("t=>{const x=document.querySelector('.tab[data-tab='+t+']');if(x)x.click()}",tab); pg.wait_for_timeout(150)
                info=pg.evaluate("i=>{const e=document.querySelectorAll('main button:not([disabled]),main a[href^=\"#\"],main select,main summary')[i];return e?(e.innerText||e.getAttribute('aria-label')||e.id||e.tagName).slice(0,40):null}",i)
                if info is None or SKIP.search(info or ''): continue
                cur[0]=f'{lang} {route}{"/"+tab if tab else ""} [{info.strip()}]'
                try:
                    pg.evaluate("i=>{const e=document.querySelectorAll('main button:not([disabled]),main a[href^=\"#\"],main select,main summary')[i];if(e){if(e.tagName==='SELECT'){e.selectedIndex=e.options.length-1;e.dispatchEvent(new Event('change',{bubbles:true}))}else e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))}}",i)
                except Exception as ex: note(cur[0],'EVAL '+str(ex)[:100])
                pg.wait_for_timeout(120); total+=1
        print(lang,'clicked',total,'elements')
        ctx.close()
    b.close()
print('ISSUES:',len(issues))
for k,v in issues.items(): print('-',k,'| first seen at:',v[0],'| x',len(v))
