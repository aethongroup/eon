/*!
 * DATUM OAuth v1 - the one place that knows which origin is which OAuth client,
 * and how a product starts and finishes the DATUM authorize flow (PKCE, no secret).
 * Hosted at https://datumhq.pages.dev/datum-oauth.v1.js
 *
 *   <script src="https://datumhq.pages.dev/datum-oauth.v1.js"></script>
 *   DATUM_OAUTH.start()          // build the authorize URL and leave the page
 *   DATUM_OAUTH.finish(got)      // exchange a captured ?code, store the token
 *   DATUM_OAUTH.client(origin)   // this origin's {client_id, redirect_uri} or null
 *
 * Rules this file keeps:
 *  - ONE table of origin -> client. A product's client id is looked up by the origin
 *    the page is actually on, never hard-coded and never defaulted. An origin that is
 *    not in the table cannot start a flow: start() resolves false and navigates nowhere.
 *    LUCID and CORTEX are not in it because their client ids and their agents own them;
 *    their rows belong in CLIENTS when those ids arrive, in this file only.
 *  - The redirect_uri sent is the exact registered string for that origin, not one built
 *    from location at call time, so a www/port/trailing-slash difference cannot make a
 *    flow that fails at the provider.
 *  - PKCE S256, a fresh 32-byte state per attempt, verifier kept in sessionStorage
 *    (tab-scoped) with localStorage as the fallback where sessionStorage is blocked.
 *    The verifier never leaves this browser.
 *  - The token lands in localStorage["aethon_token"], the key the products and the shared
 *    modal already read, so nothing else has to change to see the session.
 */
(function(){
"use strict";
var API = "https://datumhq.pages.dev";
var CLIENTS = {
  "https://datumhq.pages.dev":     { client_id: "datum_14b892e3f5461f33", redirect_uri: "https://datumhq.pages.dev/auth" },
  "https://prism-axd.pages.dev":   { client_id: "datum_ca111430320adee8", redirect_uri: "https://prism-axd.pages.dev/auth" },
  "https://aethonforge.pages.dev": { client_id: "datum_9e980d05e631b92d", redirect_uri: "https://aethonforge.pages.dev/auth" },
  "https://aethon-eon.pages.dev":  { client_id: "datum_04382ffe48771a8c", redirect_uri: "https://aethon-eon.pages.dev/auth" }
};
var PEND = "datum_oauth_pending";
var TOK  = "aethon_token";

function client(origin){
  var o = String(origin || "").replace(/\/+$/, "").toLowerCase();
  return CLIENTS[o] || null;
}
function hex(buf){
  var s = "", b = new Uint8Array(buf), i;
  for (i = 0; i < b.length; i++) s += ("0" + b[i].toString(16)).slice(-2);
  return s;
}
function b64u(buf){
  var s = "", b = new Uint8Array(buf), i;
  for (i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function rand(bytes){
  var a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}
function s256(text){
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(b64u);
}
function save(o){
  var s = JSON.stringify(o);
  try { sessionStorage.setItem(PEND, s); return; } catch (e) {}
  try { localStorage.setItem(PEND, s); } catch (e) {}
}
function load(){
  var s = null;
  try { s = sessionStorage.getItem(PEND); } catch (e) {}
  if (!s) { try { s = localStorage.getItem(PEND); } catch (e) {} }
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}
function drop(){
  try { sessionStorage.removeItem(PEND); } catch (e) {}
  try { localStorage.removeItem(PEND); } catch (e) {}
}
function storeToken(t){
  try { if (t) localStorage.setItem(TOK, t); else localStorage.removeItem(TOK); } catch (e) {}
}

/* Start the flow. Resolves false when this origin has no client row - the caller shows
   the "this address cannot sign in" message and the browser stays where it is. */
function start(next){
  var row = client(location.origin);
  if (!row) return Promise.resolve(false);
  var verifier = rand(32);
  var state = rand(16);
  return s256(verifier).then(function(challenge){
    save({ v: verifier, s: state, next: next || "/", o: location.origin });
    var q = [
      "response_type=code",
      "client_id=" + encodeURIComponent(row.client_id),
      "redirect_uri=" + encodeURIComponent(row.redirect_uri),
      "scope=identify",
      "state=" + encodeURIComponent(state),
      "code_challenge=" + encodeURIComponent(challenge),
      "code_challenge_method=S256"
    ].join("&");
    location.href = API + "/api/auth/oauth/datum/authorize?" + q;
    return true;
  });
}

/* Finish the flow. `got` is what the callback page captured before anything else ran:
   {code, state, error, error_description}. The URL is cleared by the caller. */
function finish(got){
  got = got || {};
  if (got.error) { drop(); return Promise.resolve({ ok: false, error: got.error, description: got.error_description || "" }); }
  if (!got.code) return Promise.resolve({ ok: false, error: "no_code" });
  var p = load();
  if (!p || !p.v) return Promise.resolve({ ok: false, error: "no_verifier" });
  if (got.state && p.s && got.state !== p.s) { drop(); return Promise.resolve({ ok: false, error: "state_mismatch" }); }
  var row = client(p.o) || client(location.origin);
  if (!row) { drop(); return Promise.resolve({ ok: false, error: "unknown_origin" }); }
  var body = [
    "grant_type=authorization_code",
    "code=" + encodeURIComponent(got.code),
    "redirect_uri=" + encodeURIComponent(row.redirect_uri),
    "client_id=" + encodeURIComponent(row.client_id),
    "code_verifier=" + encodeURIComponent(p.v)
  ].join("&");
  return fetch(API + "/api/auth/oauth/datum/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body
  }).then(function(r){ return r.json().then(function(d){ return { s: r.status, d: d }; }); }).then(function(o){
    var d = o.d || {};
    if (!d.access_token) {
      drop();
      return { ok: false, error: d.error || ("http_" + o.s), description: d.error_description || "" };
    }
    storeToken(d.access_token);
    drop();
    return who(d.access_token).then(function(u){
      return { ok: true, token: d.access_token, expires_in: d.expires_in || 0, email: u && u.email || "", next: p.next || "/" };
    });
  }).catch(function(){ return { ok: false, error: "network" }; });
}

/* Who the token belongs to. The provider answers this so a product never reads the
   account database itself. */
function who(t){
  return fetch(API + "/api/auth/oauth/datum/userinfo", { headers: { Authorization: "Bearer " + t } })
    .then(function(r){ return r.json(); })
    .then(function(d){ return d && d.ok ? d : null; })
    .catch(function(){ return null; });
}

window.DATUM_OAUTH = {
  api: API,
  clients: CLIENTS,
  client: client,
  start: start,
  finish: finish,
  userinfo: who,
  token: function(){ try { return localStorage.getItem(TOK); } catch (e) { return null; } },
  signOut: function(){ storeToken(null); }
};
})();
