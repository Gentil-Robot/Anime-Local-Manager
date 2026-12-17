# ALM 2.2.1 — combined review, not a release

## Provenance
- Desktop review: 9da512bff07d3bd20c35fc8b5314e75fde4f0451 (195 suites and native Windows/Linux previews passed on its own branch).
- Web review: 451920ef2e62d567bbe869c430f7994eb3ed4356 (previous BFF suites passed; corrected browser-realm fixture awaiting its independent rerun at integration time).
- Common ancestor: 13264c1c70e365a0c4dd9eb35ed332fdfbdbc1fe.
- The original review PRs remain open. No merge to a release branch, production deployment, or live database change is authorized by this review.

## Integration
Three-way comparison of every tracked blob found only the root source manifest conflict. Its entries were recombined using the reviewed hashes; the site manifest is retained from the web branch. CI gates are extended to the same-repository combined draft PR so the full source review, dependency audit, native previews, Graphify and BFF suite run again against the combined commit.

## Explicit validation gates
- Inspect all combined CI results before any release decision. Repeat the disposable Windows VM acceptance tests on the final candidate.
- BFF browser preview uses JSDOM, simulated Web Locks/cookies, real loopback HTTP, PGlite and a fictional Auth provider. It does not prove real browser TLS/Secure-cookie handling, actual MFA management, email delivery or hosted Supabase Auth behavior.
- Keep the BFF outside production packaging. A separate local or hosted Auth/database environment, restricted PostgreSQL runtime identity, secret provisioning, trusted ingress, real HTTPS browser tests and email callback migration are required before activation. Never test destructive Auth operations against production.
- The initial 24 MiB cap has been replaced by bounded UTF-8 response pagination for Vercel Hobby. Keep the existing BFF preview boundary until real browser and hosted-environment validation.
- Electron 45.8.1 embeds Node.js 24.24.0 and Chromium 156.0.8078.157; the local native runtime identity probe passed. Keep release on hold until native Windows/Linux and combined CI acceptance.

No automatic publication or deployment is introduced.

## 2026-12-17 — security and Hobby integration candidate
- Applied the previously reviewed desktop/server and public edge hardening, plus BFF pagination, to this combined branch. No styling changes, no paid service and no live configuration changes. Existing deployment isolation is preserved. Before production edge activation, provision the required `ALM_PUBLIC_HMAC_KEY` in the target environment and explicitly assess any need for temporary `ALM_NEWSLETTER_VERIFY_LEGACY=1`; never store secrets in source.
- Dependency lock refreshed for Electron 45.8.1, Supabase SDK 2.120.1 and PGlite 0.3.16 (existing minor line). Build Node 24.24.0 and the actual embedded Electron Node 24.24.0 verified. Existing compatible stable dependency branches retained rather than introducing unrelated major upgrades.
- npm audit: production dependency tree had zero reported findings; full tree had 11 moderate findings in development packaging dependencies, no high/critical findings. Do not apply npm's forced builder downgrade or unvalidated major glob/minimatch overrides; investigate compatible upstream packaging fixes and revalidate package boundaries.
- All 13 targeted BFF, desktop boundary, request protection and web-hardening suites passed locally. Fictional own libraries: 1,000 / 5,000 / 20,000 items used 2 / 6 / 21 page requests; largest standard page 635,402 UTF-8 bytes, dense fixture 3,794,802 bytes across own/friend paths. Full release and native acceptance remain separate gates.
- Combined local acceptance: **207/207** planned suites passed individually (initial run, isolated shards and targeted reruns, not one uninterrupted run). Fixed legacy Electron mocks, the former conditional runtime-floor assertion, preservation of the historical config-read error, and exclusion of npm's non-runtime .bin shims from test payload copies; reject all other symlinks. Real electron-builder packaging and ASAR verification succeeded. Three real Electron native recipes passed (private engine session rotation and recovery, account/MFA, notification/update UI in seven languages), using isolated Linux test profiles. The OS keyring was unavailable in the Linux test runner, so native Windows safeStorage migration and final installer acceptance remain mandatory. Real Chrome TLS cookie and hosted BFF validation still require CI/controlled environment.
