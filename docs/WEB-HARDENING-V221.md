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


## BFF foundation (offline only)

The server-only module `community/bff/session-security.cjs` now provides the
opaque 256-bit session identifier, SHA-256 lookup key, strict cookie parser,
Secure/HttpOnly/SameSite=Lax host-only cookie, exact configured HTTPS Origin
check for POST/JSON, session-bound CSRF HMAC, no-store response headers, and
AES-256-GCM encrypted token records. A record is bound to the opaque cookie
hash and key ID via authenticated additional data; a separate CSRF key is
required. Server-generated identifiers must be rotated on login and privilege
changes. Candidate policy: eight-hour maximum and thirty-minute inactivity;
the provider JWT expiry remains separate from local session expiry. Previous
vault keys can decrypt for explicit re-encryption during key rotation.

This is not yet a BFF endpoint, a database migration, or a deployable service.
The browser SDK and existing web auth remain unchanged. No token is sent to
a real service by the offline tests. The foundation is outside the static
site and desktop packaging allowlists; the existing deployment staging
continues to reject new API files.

Remaining integration gates:
1. Durable, shared server-side session store, encrypted records only, unique
   session hash, atomic version checks and lease/fencing for refresh/logout
   and identity transitions, bounded cleanup, fail-closed errors; no memory-only
   session map on serverless workers. A private store must not be exposed via
   browser anon/authenticated APIs.
2. Pre-login CSRF bootstrap (opaque, short-lived, separate server-side state),
   rotate on successful sign-in; use strict request-body limits and exact
   configured origin. No arbitrary RPC/table/URL proxy.
3. Per-request Supabase client, validated user and provider session identity
   before sealing; authorized reads/RPC under the user's JWT and existing RLS,
   never service-role data queries. Check revocation and AAL on sensitive
   operations. Store pending MFA/recovery state server-side; never expose tokens.
4. Serialize refresh and MFA transitions across instances, handle failure and
   logout without resurrecting revoked sessions. PKCE or verified token-hash
   callbacks replace implicit URL-fragment tokens. Preserve captcha, age,
   charter and all current account/recovery functions.
5. Connect frontend only after the backend flows and staging allowlist are
   reviewed. Remove browser bearer storage, rebuild the bundle and tighten
   CSP. Test real isolated browser flows, no cache leakage or token disclosure.
   Do not deploy or change live Supabase policies in this foundation commit.

Reference: https://supabase.com/docs/guides/auth/sessions and
https://supabase.com/docs/guides/auth/server-side/advanced-guide
(checked 11 December 2026; the markdown changelog endpoint was unavailable,
breaking-change index and auth documentation reviewed instead).


## Private PostgreSQL store review

`community/bff/session-store.review.sql` is a review-only schema, NOT a
Supabase migration. `community/bff/session-store.cjs` uses parameterized SQL
through an injected server-only executor. The private schema grants no
access to anon, authenticated or service_role; a dedicated NOLOGIN runtime
role without RLS bypass can access only its encrypted session records.
A real deployment would require a separately provisioned restricted login
and connection, a reviewed migration, server-only environment variables,
TLS, a bounded connection pool, and real ACL/advisor verification. No
production database or deployment has been changed. PGlite 0.3.14 is already
pinned as a dev dependency and is used for an offline SQL regression suite.

The database clock enforces absolute/idle deadlines, and an exclusive
30-second lease plus revision and random fencing ID protects changes.
A refresh/MFA handler must finish provider calls comfortably inside that
lease (including its timeout); it may not return authenticated success
before committing its new encrypted record. Cookie rotation deletes the
old row and inserts the new row in one atomic statement. Logout deletes
the row; a late commit cannot reinsert it. Expired leases are not taken
over: ambiguous provider refresh results require new authentication rather
than risking refresh-token replay. Cleanup is bounded to 100 rows per call
and must be scheduled on an approved server-side path. These SQL and
cryptographic primitives are not yet connected to an HTTP auth handler.


## Offline session lifecycle

`session-lifecycle.cjs` composes the vault and store with an injected
trusted Auth provider. It establishes a fresh ID after server-side verified
authentication, checks provider user and session identity, uses one fenced
refresh at a time, and rotates the opaque cookie on assurance changes.
Only an explicitly projected body (identity ID, MFA state, recovery flag,
CSRF token) is returned; the cookie is a separate response header.
Recovery records have a ten-minute maximum and are never connected for
ordinary community use. Ambiguous refresh/identity errors invalidate the
fenced record, and a late worker cannot resurrect a logged-out session.
A provider failure after local logout is reported explicitly as
providerRevoked=false. A production adapter must handle that condition
and must not report global revocation. No browser token acceptance.

The provider implementation is deliberately not yet wired: the adapter must
verify identity with Auth and the existing alm_security_state RPC, check
trusted session/AAL claims, preserve captcha/MFA/recovery, and enforce
server-side route policy. No real Auth request is made by this module's
test. The web client is unchanged; no production BFF completion is claimed.


## Supabase provider and logout/rotation review

Server-only `supabase-provider.cjs` now uses the existing pinned SDK
2.120.0, new client per operation, publishable key only, disabled persistent
storage/automatic refresh/URL detection, strict destination allowlist and
abort propagation. Login requires the captcha token. JWT claims must be
verified, then Auth getUser and alm_security_state enforce live session and
MFA policy. Refresh must preserve both user ID and provider session ID.
Revocation uses alm_logout_session under the user's JWT, never a global
sign-out or service-role key. The SDK test uses a fictional HTTP transport.

Logout now requires the same exclusive fenced lease as assurance rotation.
If status is already rotating the session, logout cannot acknowledge success
against the old cookie: the future HTTP/client adapter must serialize
requests and retry using the current cookie and CSRF token. No cookie-clearing
header is returned for the unavailable lease. This avoids an acknowledged
logout leaving a rotated server record alive. Local deletion remains
distinct from confirmed provider revocation.

References reviewed: Supabase JavaScript getClaims, getUser, refreshSession,
Auth server-side client and user sessions (11 December 2026). The markdown
changelog endpoint was inaccessible. This is still an offline candidate;
pre-auth bootstrap, routes, recovery/MFA actions and browser integration
remain open. No live session or database changed.


## Pre-authentication and offline HTTP contract

The review-only private schema now includes one-use nonce hashes (5-minute
expiry) and shared fixed-window rate counters. Raw client identifiers are
not stored; a separate server HMAC key hashes the trusted ingress identity.
Proposed limits per five minutes: bootstrap 30, login 10, status 120,
logout 30. The eventual Vercel adapter must derive the normalized client
identity from trusted platform ingress, not a caller-controlled header,
and add perimeter limits and scheduled bounded cleanup.

`auth-routes.cjs` accepts four exact POST/JSON routes, validates the configured
HTTPS Origin, Fetch Metadata, bounded raw UTF-8 body, exact field allowlists
and session or pre-auth CSRF. The bootstrap nonce is HttpOnly, Secure,
SameSite=Strict and consumed atomically before a login request. A fresh
session ID is issued only on successful establishment. Status and logout
require the session CSRF; the response never contains bearer tokens.
No arbitrary RPC, table, or URL proxy. A bootstrap session-cookie hint is
not proof of authentication. Errors do not expose provider details.

This router is not mounted. Before integration, implement a safe expired/
replaced-cookie recovery protocol and cross-tab request coordination,
trusted ingress/body streaming and cleanup; finish signup/confirmation,
recovery, MFA enrollment/reauthentication and community routes. The
database schema remains a PGlite review fixture, not an applied migration.
No changes to production, existing web UI or browser bundle.

The initial offline route CI exposed a cleanup/privilege conflict: the nonce
role intentionally lacks UPDATE, which SELECT FOR UPDATE requires. Cleanup
now uses bounded DELETE with a target-row expiry recheck, preserving least
privilege. The fixture explicitly proves nonce UPDATE is denied. A real
deployment must configure database statement and lock timeouts; no live
schema changes have been applied.


## MFA sign-in verification (offline candidate)

The existing pinned SDK validates the trusted TOTP factors returned by
alm_security_state. Only projected factor IDs/names/types are exposed, not
credentials or the provider session. The exact POST /mfa/verify route has
a ten-attempt/five-minute ingress limit, bounded JSON, same-origin and
session CSRF checks. MFA verification holds the same fenced lease as
refresh and logout. The SDK is seeded from the encrypted server record;
implicit refresh during the MFA operation is blocked, and only the
selected factor's challenge and verify endpoints are allowed. A verified
new token must preserve user and provider-session identity, reach AAL2,
and pass the live ALM policy. Success rotates the opaque cookie and CSRF.
A documented wrong-code error leaves the pending session usable; ambiguous
provider failures fail closed. Recovery-purpose sessions cannot use this
route for normal login. The real SDK and PostgreSQL test fixtures cover
these cases without network or production data.

References: Supabase Auth MFA TOTP, challengeAndVerify, verify, setSession,
and error codes, checked 11 December 2026. Changelog markdown inaccessible.
This is not yet a browser-integrated or deployed BFF. Enrollment/removal,
sensitive reauthentication, signup/confirmation/recovery, safe cookie
reset and the community routes remain separate tasks.

The first MFA SDK fixture omitted the Auth response API-version header.
The SDK's modern structured `code` parsing depends on that header (legacy
responses use `error_code`). The fixture now models the actual versioned
response. Runtime error handling remains fail closed and unchanged.


## Password recovery candidate

The existing password policy is reused from public/community-security.js.
The server-only provider has explicit resetPasswordForEmail and verifyOtp
(type fixed to recovery) calls. Redirect is fixed to the configured HTTPS
origin's compte.html, never a request-supplied URL. The POST-only recovery
request consumes a preauth nonce and has captcha, shared ingress limits
and a uniform accepted response (not proof of account existence or mail
delivery). The separate verified-token route accepts only a bounded
one-time token hash and creates a ten-minute recovery-purpose session.
An existing normal session cannot be converted into a recovery session.
MFA still uses only trusted factors; verifying it rotates the cookie but
never changes the recovery purpose or permits normal community access.
The password endpoint verifies the live policy and consumes the fenced
local record before calling updateUser, preventing replay after an
ambiguous result. Confirmed password change and global provider revocation
are separate response fields. Global sign-out is restricted to this
password-recovery flow and uses only the recovering user's JWT. All
transport and database fixtures are fictional.

The live email templates still use ConfirmationURL; they are shared with
existing desktop/web flows and have NOT been changed. Before activating
the candidate, coordinate a backward-compatible email transition on an
isolated Auth environment: an explicit user-confirmed POST from the
recovery page using TokenHash (not a bearer JWT in the URL); no automatic
GET consumption, no token logging, no email tracking, fixed redirect
allowlist, strip the fragment before other requests, retain desktop and
old-link compatibility. Never activate a new template against the
unchanged production browser. Verify real recovery/MFA/global revocation
with isolated accounts and test invalid/expired/replayed links. Sources:
Supabase resetPasswordForEmail, verifyOtp, admin.signOut and email template
guides, reviewed on 11 December 2026.


## Registration and email confirmation candidate

The new server-only registration-input module reuses the exact ALM password,
age declaration and charter-version helpers. Only those four metadata
fields are forwarded to Auth; user-supplied authorization metadata and
redirects cannot enter the request. The existing private age and charter
triggers remain authoritative; no authorization from editable user_metadata.
Signup and resend require captcha, a one-use preauth nonce, exact Origin,
bounded POST JSON and independent five-attempt/five-minute ingress limits.
The redirect is fixed to the configured HTTPS origin's confirmation.html.
The generic accepted response is not proof of account creation or delivery.
Unexpected autoconfirm sessions are never persisted; revocation is attempted
and email confirmation must be explicitly checked in isolated Auth settings.
The confirmation route uses the SDK's documented email token_hash exchange,
requires a confirmed user and verified current-session revocation, and
returns only confirmed/loginRequired. It cannot issue a BFF session or
promote any verified email token into community access. The caller must
sign in normally after confirmation, preserving MFA. Expired/replayed
tokens fail. The GET path is deliberately not a verification endpoint.

As with password recovery, existing live templates and legacy clients
are unchanged. A future explicit POST confirmation page and compatible
template transition must be validated on isolated Auth; these offline
fixtures do not establish hosted token subtype behavior or timing
indistinguishability. References: Supabase signUp, resend, verifyOtp,
password-based auth and email template documentation reviewed 11 Dec 2026.
The changelog markdown endpoint was inaccessible. No migration, live
email, real account or production deployment performed.


## Explicit expired-session reset and cross-tab transport

A failed status request never clears a cookie automatically. The candidate
POST /session/reset requires the current cookie's CSRF and same-origin
checks, and can discard only an expired/ambiguous record or a missing
record. A live row or live lease returns conflict without Set-Cookie.
An explicit re-login action clears the unusable browser cookie; it is
not proof of provider revocation. A new password login remains required.

The non-deployed browser-auth-transport uses an origin-wide exclusive
Web Lock across bootstrap and the subsequent allowlisted JSON request,
including response consumption. It obtains a fresh cookie-bound CSRF
after locking, does not store or expose it to UI callers, does not send
bearer headers, and does not auto-retry mutations or reset on 409. All
cooperating tabs must use this same transport before activation; no
unsafe per-tab fallback for browsers without Web Locks. This is a
candidate browser compatibility restriction, not a change to the live
site. Tests use two simulated tabs, shared cookie jar and delayed
responses with the real local router/store. Real browser lock lifecycle,
navigation/disconnection, deployment ingress, and cookie processing
still require isolated browser end-to-end testing. A non-cooperating
client is not made safe by Web Locks; server-side identity, leases and
CSRF remain mandatory. Reference: MDN Web Locks API, 11 December 2026.


## Sensitive reauthentication and factor-management candidate

The BFF reuses community/auth-security.js and its existing one-use SQL
proof protocol for enrollment, factor removal/disable, other-session
revocation and explicit account deletion. The approved provider session
replaces the prior one; the local record is committed only under its
fenced lease, with a new opaque cookie when the provider identity changes.
All sensitive requests use fixed action/field contracts, password and
captcha, existing trusted TOTP proof where required, exact Origin and
session CSRF, and shared rate limits. Recovery or MFA-pending sessions
cannot invoke these operations. No arbitrary RPC proxy or privileged key.

Pending enrollment stores only factor ID and bounded deadline in the
encrypted record, not password or TOTP secret. Completion checks the
provider-owned unverified factor and calls alm_confirm_mfa_enrollment;
cancel refuses a verified/trusted factor. The setup response alone may
contain the TOTP secret and URI, never raw provider HTML. A failed
verification code retains the pending enrollment; ambiguous provider
failures abandon the local record and require login. Account deletion
reports success only after the existing explicit DELETE confirmation and
one-use SQL proof have completed. Tests are offline, not live operations.
The existing SQL authorization regression is included in web review;
the new PGlite lifecycle suite exercises rotation, denial, persistence
and final deletion. Actual provider enrollment/removal and browser flows
still need isolated Auth end-to-end testing before activation. The
10-second total provider budget may need measurement in staging; no
timeout weakening or live settings changes made.


## Community API candidate

The fixed community contract covers dashboard, own library, profile save,
publication/withdrawal, age settings, friends and profile reads, recommendations
and session list. A live normal session with satisfied MFA is mandatory.
The server derives ownership from the verified JWT and issues only fixed
SELECTs and named RPCs under that user's credentials, retaining existing
RLS and RPC checks. Browser input cannot supply an owner, table, SQL,
arbitrary RPC, arbitrary URL or a publication snapshot: publishing derives
items/DNA/activity from the user's existing rows and applies only owned
favorite edits and projected profile fields. Age/charter/content policies
remain authoritative. Explicit columns and bounded response sizes are used;
invalid ownership in returned rows fails closed. Auth/session routes retain
the 16 KiB request bound; community routes allow at most 512 KiB and responses
at most 24 MiB, to accommodate profile avatars and existing libraries.
These are candidate limits, with ingress and hosted performance still to test.
Session list includes non-secret IDs for existing per-device revocation.
Known business denials are separate from transport failures, and are not
treated as successful operations. No arbitrary RPC proxy or privileged key.
The browser transport adds only fixed community operations under its same
origin-wide lock. The old deployed browser bundle is still unchanged.
Tests exercise SDK transport and the local encrypted-session router.


## Existing UI contract and HTTP boundary

The new web-api adapter maps the current ALM UI endpoints to the fixed
BFF operations. It keeps profile/favorite drafts in memory only, resets
them on account changes, and binds cooperating UI mutations to the opaque
record's non-secret random authentication-attempt ID. That ID is not a
credential; the cookie, CSRF, live provider identity and RLS still govern
authorization. A delayed cancellation can affect only its original
attempt. Sensitive reauthentication rotates the attempt along with the
provider session. Status can discover a changed login; mutations are not
automatically replayed. The old browser bundle is not replaced yet.

The generic Node HTTP adapter accepts only bounded POST bodies at /api/bff,
rejects query strings, duplicated sensitive headers and unsupported body
encoding, preserves multiple Set-Cookie headers, and uses no-store.
Trusted ingress identity and the real database executor remain explicitly
injected; the fixture uses loopback only. These tests are not a hosted
browser or Supabase deployment. Real ingress, template transition, bundle
cutover, native cookie behavior and actual Auth validation remain gates.


## Separate BFF browser preview

The local-only preview builder stages existing public assets in a temporary
directory, replaces web-client.js with the candidate BFF entry (exactly
four browser-only modules, no Supabase SDK/server code), substitutes a
fictional public configuration, removes the deployment configuration/API
files, and emits restrictive test headers. Never deploy this directory.
The production bundle and live email templates remain unchanged.
The entry clears legacy ALM bearer storage instead of migrating it, strips
callback tokens from the URL before requests, rejects legacy bearer callbacks,
and consumes new fragment token hashes only after an explicit user click.
Recovery stays purpose-restricted and requires any configured MFA.
The isolated fixture uses JSDOM, a simulated Web Lock and cookie jar, actual
loopback HTTP framing, encrypted PGlite records and fictional Auth/provider
operations to exercise login/dashboard/favorite publication/logout and
confirmation. This does not claim real browser Secure-cookie/TLS or hosted
Auth compatibility. No hosted staging project was available (only the
production ALM Community project was returned by list_projects).
A real isolated Auth project or local Auth stack, a restricted PostgreSQL
executor, trusted ingress, deployment configuration and compatible email
templates must still be provisioned and tested before activating the BFF.
