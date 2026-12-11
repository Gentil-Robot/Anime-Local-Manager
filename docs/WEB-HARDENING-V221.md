# Web security — V2.2.1 review gate

Scope: ALM website only. The desktop Electron auth path, live Supabase data,
and Vercel production aliases are unchanged. GitHub source backup branches and
the existing Vercel deployment must be retained until acceptance.

## Candidate

- Web SDK uses a tab-scoped sessionStorage adapter with in-memory fallback;
  obsolete localStorage credentials are removed without copying them. Existing
  web users sign in again after rollout. Separate tabs may need separate login;
  duplicated/restored tabs may copy storage. This is a risk reduction, not an
  HttpOnly design or a complete XSS defense.
- Preserve production Turnstile, Supabase and YouTube CSP allowlists; no
  unsafe-inline or unsafe-eval. HSTS stays at one year with includeSubDomains.
- No-store on auth pages and the auth bundle. Build logs/source visibility
  explicitly disabled. No public release manifest or source maps in allowlisted
  staging. Public release version, downloads and legal notices remain.
- The public Edge Function already checks exact allowed origins; the current
  bearer-token model does not attach an ambient web auth cookie. Do not relax
  existing RLS, origin, Turnstile or session revocation controls.

## Before deployment

1. Preserve the currently deployed website assets/design and check the exact
   source baseline; do not replace the production site with an older checkout.
2. Run npm ci --ignore-scripts, npm run build:community, node
   scripts/test-v221-web-hardening.cjs, existing MFA/recovery/browser tests,
   node scripts/refresh-release-manifests.cjs and the full project verification.
   The generated web-client must be rebuilt from source; never release an
   independently hand-edited minified bundle.
3. Stage the reviewed website with node scripts/prepare-web-deploy.cjs
   [site-directory] [empty-output-directory]. Upload only files in this
   directory, including via explicit Vercel API file uploads. Do not use the
   internal manifest as a public deployment file. Keep THIRD-PARTY-NOTICES.txt.
4. Use a protected preview and a disposable test account. Verify login, sign
   out, reload, tab isolation, token refresh, confirmation, password recovery
   with and without MFA, cancellation, reauthentication, revoking another
   session, desktop login unchanged, community reads/writes, Turnstile, YouTube,
   seven languages and downloads. Inspect DevTools storage and network without
   recording credentials. Test a blocked storage setting and duplicated tabs.
5. Run node scripts/check-web-security.cjs on the reviewed origin; verify live
   headers, HTTP redirect, hidden files and actual cookies. Anonymous responses
   cannot establish authenticated cookie safety. Check authenticated browser
   network separately, including logout, expired and revoked sessions.
6. HSTS preload is NOT enabled: first inventory every present/future subdomain
   (including www and any webmail), validate HTTPS redirects/certificates and
   operational recovery, then review official preload requirements. It is
   difficult to undo and does not replace TLS configuration.
7. Promote only after a green preview and explicit review of the production
   alias/rollback target. Roll back to the retained deployment if regressions
   appear.

## Next phase: true server-managed web sessions (BFF)

Do not add an HttpOnly cookie while leaving usable bearer tokens in browser
storage; that would not complete this objective. Move web auth and authorized
database/RPC calls to narrowly allowlisted, same-origin Vercel handlers. Use
an opaque random session identifier in a __Host-alm_session cookie (Secure,
HttpOnly, SameSite=Lax, Path=/, no Domain), with encrypted server-side token
storage and strict retention, expiry, rotation, and revocation. Never ship
service-role keys to the browser. Execute data operations as the authenticated
user so existing RLS applies.

All state-changing handlers must validate exact trusted Origin, method,
Content-Type and a session-bound CSRF token; reject cross-origin/null origins,
use no-store, cap input sizes, preserve Turnstile and rate limits. Account for
concurrent refreshes, MFA AAL changes and reauthentication; do not log
passwords, tokens, cookies or recovery URLs. Replace implicit browser recovery
with a verified server-side callback / token-hash or PKCE flow as appropriate.
Test fixation, CSRF, replay, logout, revocation, expired tokens, cross-account
access, parallel refresh and one-time recovery. Prove no auth token appears
in JavaScript-readable storage or response bodies before claiming HttpOnly
completion. The current candidate does not implement this BFF.
