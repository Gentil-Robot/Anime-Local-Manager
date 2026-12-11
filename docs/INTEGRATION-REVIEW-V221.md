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
- Verify current hosting request/response limits and paginate large community payloads if needed; the fixture's 24 MiB response cap is not a verified Vercel platform limit.
- Keep release on hold until the Electron-bundled Node.js runtime reaches the required patched security floor and passes native verification; system Node.js alone is insufficient.

No automatic publication or deployment is introduced.
