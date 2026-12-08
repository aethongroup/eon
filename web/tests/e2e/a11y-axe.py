# Accessibility scan (axe-core) over every route, in dark/light and English/Arabic. Prints nothing when clean.
# Needs Playwright (python), `npm i axe-core` and a server on :8124 serving web/public.
from playwright.sync_api import sync_playwright
import json,sys,collections
import os
AXE=open(os.environ.get('AXE_JS','node_modules/axe-core/axe.min.js')).read()
ROUTES=['#/','#/entities','#/new','#/net','#/squads','#/market','#/dev','#/about','#/relations','#/messages','#/governance','#/federation']
URL='http://localhost:8124/'
res=collections.OrderedDict()
with sync_playwright() as p:
    b=p.chromium.launch()
    for lang,theme in [('en','dark'),('ar','light'),('en','light')]:
        ctx=b.new_context(viewport={'width':420,'height':900})
        ctx.add_init_script(f"localStorage.setItem('eon_lang','{lang}');localStorage.setItem('eon_theme','{theme}')")
        pg=ctx.new_page(); pg.goto(URL+'#/new',wait_until='networkidle'); pg.wait_for_timeout(3400)
        pg.fill('#fn','Axe Test'); pg.fill('#fp','Entity for an accessibility scan.'); pg.fill('#ft','calm'); pg.fill('#fs','research'); pg.fill('#fg','Stay useful')
        pg.evaluate("document.getElementById('gGo').click()"); pg.wait_for_timeout(1500)
        eid=pg.evaluate("location.hash")
        for r in ROUTES+[eid]:
            pg.evaluate("h=>{location.hash=h}",r); pg.wait_for_timeout(1300)
            pg.evaluate(AXE)
            out=pg.evaluate("axe.run(document,{resultTypes:['violations'],runOnly:['wcag2a','wcag2aa','wcag21aa','best-practice']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:v.nodes[0].target.join(' ').slice(0,80),msg:(v.nodes[0].any[0]||v.nodes[0].all[0]||v.nodes[0].none[0]||{}).message})))")
            for v in out:
                key=(v['id'],v['impact'])
                d=res.setdefault(key,{'pages':set(),'n':0,'sample':v['sample'],'msg':v['msg']})
                d['pages'].add(f"{lang}/{theme}{r if r.startswith('#/e/')==False else '#/e/*'}"); d['n']+=v['n']
        ctx.close()
    b.close()
for (i,imp),d in res.items(): print(f"{imp:9} {i:28} nodes={d['n']:4} pages={len(d['pages']):2} sample={d['sample']} | {str(d['msg'])[:110]}")
