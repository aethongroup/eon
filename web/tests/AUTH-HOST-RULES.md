# Sign-in host rules (measured 2026-12-07)

The account system has two hosts and they are not interchangeable.

- `https://aethongroup.pages.dev` is the sign-in PAGE.
- `https://datumhq.pages.dev` is the account BACKEND (`/api/auth/*`).

The page host answers `/api/auth/*` with a 301 to the backend. That redirect is what breaks things,
and it breaks them silently.

## 0. The page host redirects the whole site, not just the API
Measured: `GET https://aethongroup.pages.dev/` -> `301`, `location: https://datumhq.pages.dev/`.
Every path there redirects. So the sign-in page must be loaded from `https://datumhq.pages.dev` as
well: a page running on the redirecting host fires its own relative POSTs (login, signup, password
change, handoff) into a 301, a 301 turns a POST into a GET, and no code is ever issued.

## 1. Never call `/api/auth/*` on the page host
Measured with curl: `GET aethongroup/api/auth/me` -> `301` to `datumhq`; `POST
aethongroup/api/auth/handoff/exchange` -> `301`. In a browser the same POST from a live page fails
with `net::ERR_INVALID_REDIRECT` and "blocked by CORS policy", because a CORS preflight is not allowed
to follow a redirect and a 301 turns a POST into a GET. Call the backend host directly.

## 2. Server-side token checks must call the backend directly too
A cross-origin 301 drops the `Authorization` header. A worker function that verified tokens with
`fetch('https://aethongroup.pages.dev/api/auth/me', {headers:{authorization:'Bearer '+t}})` therefore
got a 401 for every signed-in user and failed closed: users were silently treated as signed out.
Fix: `fetch('https://datumhq.pages.dev/api/auth/me', ...)`. EON's copy of this bug lived in
`web/functions/_lib.js`, in `who()`.

## 3. Every shell has its own allowlist, and each one needs the split
Fixing the page's script is not enough. Measured on EON:
- Electron `desktop/main.js` gated `auth:fetch` on `AUTH_BASE + '/api/auth/'`. With the fixed script
  sending the backend URL, the gate returned `400 {"error":"bad_auth_url"}` and sign-in died inside
  the installed app while the website worked. Now: `AUTH_PAGE` for opening the sign-in page,
  `AUTH_API` for the fetch allowlist, both accepted so an older cached script fails visibly.
- Android `android/www/native-shim.js` had no auth bridge at all; see rule 4.

## 4. A WebView served from `https://localhost` cannot use plain fetch
The backend echoes `access-control-allow-origin` only for origins it knows. Measured:
- `Origin: https://aethon-eon.pages.dev` -> allow header on both OPTIONS and POST.
- `Origin: http://localhost` -> allow header.
- `Origin: https://localhost` (the Capacitor 6 WebView origin) -> `204`/`401` with NO allow header.

So on Android the native bridge is not optional: route `/api/auth/*` through `CapacitorHttp`
(native HTTP, no CORS), accept only the backend host and path, and fail closed to `{status:0}` when
the plugin is missing. EON does this in `native-shim.js`, proven by a Node VM test with a stubbed
plugin (`android-auth-shim-regression.mjs`).

## 5. Verify it the way it will fail, not the way it should work
For each surface, prove all four:
1. POST `<backend>/api/auth/handoff/exchange` with a bogus code -> `401 {"ok":false,"error":"invalid_code"}`, body intact.
2. GET `<backend>/api/auth/me` -> `401 {"ok":false,"error":"no_session"}`.
3. POST the same exchange to the PAGE host -> the 301 landing on the sign-in page (a 200 with HTML in
   a server-side fetch, `ERR_INVALID_REDIRECT` in a browser). This is what the silent failure looks like.
4. `AethonAuth.check()` with no token -> `false` immediately, no hang.

Probe commands:
```
curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' https://aethongroup.pages.dev/api/auth/me
curl -s -w ' [%{http_code}]\n' https://datumhq.pages.dev/api/auth/me
curl -s -X POST -H 'content-type: application/json' -d '{"code":"bogus"}' -w ' [%{http_code}]\n' https://datumhq.pages.dev/api/auth/handoff/exchange
curl -s -D - -o /dev/null -X OPTIONS -H 'Origin: https://localhost' -H 'Access-Control-Request-Method: POST' https://datumhq.pages.dev/api/auth/handoff/exchange
```

## 6. Grep for this before shipping any product
```
grep -rn 'aethongroup\.pages\.dev/api/auth' --include=*.js --include=*.mjs . | grep -v node_modules
```
Every hit in a `functions/` tree, a shell, or a shim is a bug unless it is a redirect to the sign-in
page. The web client's CSP must also list the backend in `connect-src`.

## 7. The handoff return scheme must be on the server allowlist
Measured 2026-12-07, `GET https://datumhq.pages.dev/api/auth/handoff?return=<scheme>://auth`:

| return | answer | meaning |
| --- | --- | --- |
| `aethonprism://auth`, `aethonlucid://auth`, `aethonforge://auth`, `aethonomniverse://auth` | `401 no_session` | accepted, needs a session |
| `https://aethon-eon.pages.dev/`, `https://localhost/`, `http://localhost:5173/` | `401 no_session` | accepted |
| `eon://auth`, `aethoneon://auth` | `400 bad_return` | rejected |
| `https://evil.example.com/`, `https://prism.example.dev/` | `400 bad_return` | rejected |

So a product must hand back `aethon<product>://auth`, not its own bare name. EON now sends
`aethoneon://auth` and still accepts `eon://auth`; until the server adds `aethoneon:` the return is
still refused, and that is a server-side allowlist change, not a client fix.

## 8. Desktop does not need OS protocol registration, Android does
The Electron shell opens the sign-in page in a modal window and catches the return by intercepting
`will-redirect` / `will-navigate`, so the scheme only has to be accepted by the backend. Android
needs an intent-filter with the scheme in AndroidManifest.xml plus an `appUrlOpen` listener, and the
code arrives as a `?code=` query parameter.
