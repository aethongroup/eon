EON v0.41 source
web/      Cloudflare Pages site (public/, functions/ API, schema.sql, migrations/, tests/). Deploy: wrangler pages deploy public
desktop/  Electron app source 1.11.0 (renderer/ is the web build)
android/  Capacitor Android source 1.11.0 (www/ is the web build)
No secrets or tokens included. Set operator secrets yourself (brain key, federation vars).
tools/    sync-builds.mjs: copies web/public into desktop and android (run after any web change; --check to verify)
Tests:    cd web && npm test
Health:   GET /api/health
E2E:      python3 web/tests/e2e/backup-restore.py (needs Playwright and a server on :8124 serving web/public)
E2E:      web/tests/e2e/features.py (search, tabs, CSV, offline) and web/tests/e2e/a11y-axe.py (needs `npm i axe-core`, set AXE_JS to its axe.min.js)
E2E:      web/tests/e2e/tools.py (palette, sort, memory search, chat export, backup reminder)
E2E:      web/tests/e2e/click-through.py (clicks every control on every page, reports JavaScript errors)
E2E:      web/tests/e2e/more-tools.py (offline banner, install card, shortcut help)
API doc:  web/public/openapi.json
E2E:      web/tests/e2e/languages.py (the 14 translated languages in the real app)
Languages: node tools/i18n-missing.mjs (what each language still lacks)
