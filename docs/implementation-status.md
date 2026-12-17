# Stabilisation implementation status

This branch implements the deployable foundations of the approved plan. It is
still a synthetic-data test release, not approval for real patient data.

## Implemented and verified

- Root npm workspaces, one lockfile, shared TypeScript baseline, and root check.
- HTTP black-box safety tests covering session, CSRF, roles, and patient scope.
- Explicit proxy modes, first-party Lax session cookies, risk-based device/IP
  changes, idle and absolute expiry, recent-authentication guard, TOTP MFA, and
  recovery codes.
- Cloudflare same-origin `/api` proxy, origin-secret boundary, Nginx template,
  frontend CSP/security headers, and native amd64/arm64 container workflow.
- Strict schemas for new persistence paths, MealTemplates, deterministic
  catalogue-backed nutrition, immutable publication snapshots, and the
  deterministic draft plan generator.
- `MealImageStore` implementations for GridFS, in-memory tests, and private OCI
  Object Storage, plus bounded orphan reconciliation.
- Independent multi-food Vision Lab and an outbound-only local Ollama worker.
  Async job results contain observations and real catalogue IDs only; nutrients
  remain deterministic and server-side.

## Deliberately not represented as production-complete

- Existing raw-driver route groups still need incremental migration to the new
  service/repository boundaries. The large workspace controller and dashboard
  remain candidates for behaviour-preserving splits under the black-box suite.
- The deployed diary now supports separate observations, correction/removal,
  adding missed items, manual catalogue search and selection, grams/servings,
  and deterministic per-item/combined known totals. Persisting that reviewed
  multi-item meal as structured diary components, and exposing trusted
  piece/bowl conversions, remain required before declaring the deployed
  end-to-end workflow production-complete. The isolated Vision Lab remains the
  benchmark and full feasibility surface.
- Staff MFA enrolment/recovery administration needs product UI and a rehearsed
  recovery runbook before enforcement.
- OCI storage needs tenancy-specific IAM, quota/metric alerts, and a restore
  drill. The implementation has no authority to create or modify tenancy
  resources.
- Cloudflare/OCI firewall changes, secrets, database account restrictions,
  backups, and deployment are operator actions and have not been applied from
  this branch.
- The 20–30 image benchmark is not complete until the private manifest and
  consented/synthetic images are supplied and measured.

## Release gates

Run `npm ci`, `npm run check`, and `npm run audit:production`; build and smoke
test both container architectures; test the Worker-origin secret and trusted
proxy chain; exercise TOTP recovery; test an OCI object lifecycle and orphan
scan; complete a backup restore; and conduct authenticated staging security
testing with synthetic users. Real patient use remains prohibited until the
privacy, retention, consent, clinical, MFA, backup, and recognition-provider
reviews are signed off.
