# Ayu

Ayu is a local-first nutrition and patient-management platform for Dietitian Shruti Aswale.

## Product direction

The platform is being designed around two primary experiences:

- **Dietitian/Admin:** patient management, appointments, notes, recipes, nutrition review, CGM review, reports, and practice operations.
- **Patient/Customer:** secure access, meal logging, local AI-assisted food recognition, nutrition tracking, CGM integration, appointments, and shared recommendations.

### Privacy principle

Clinical data, meal images, nutrition analytics, CGM data, and AI inference should remain local/private wherever technically possible. External services such as Google Meet, Google Calendar, email, or CGM-provider APIs must be treated as explicit integration boundaries and receive only the minimum data required.

---

## SDLC

Ayu follows a controlled Software Development Life Cycle:

1. **Requirements** — define the business requirement, acceptance criteria, privacy/security impact, and dependencies.
2. **Design** — confirm architecture, data model, API contracts, UI/UX, and threat considerations.
3. **Implementation** — develop on an isolated feature branch.
4. **Verification** — run linting, automated tests, security checks, and feature-specific validation.
5. **Review** — review code and acceptance criteria before integration.
6. **Integration** — merge the completed, reviewed and verified feature into `dev`.
7. **Testing/Release** — deploy the integrated `dev` branch to the development environment after CI succeeds. `test` and `prod` branches are reserved for later release workflows.
8. **Operations** — monitor, document, and maintain released functionality when deployment begins.

---

## Branch strategy

Long-lived branches:

- `main` — documentation/bootstrap baseline; no feature merges during the current phase.
- `dev` — active feature integration branch and source for development deployments.
- `test` — reserved QA/UAT branch; leave untouched for now.
- `prod` — reserved production branch; leave untouched for now.

### Feature development

Every feature must be developed in its own branch created from the latest `dev`.

Naming convention:

```text
feature/<short-feature-name>
```

Examples:

```text
feature/authentication
feature/admin-dashboard
feature/patient-meal-log
feature/local-food-ai
feature/cgm-integration
```

Required flow:

```text
dev
  └── feature/<feature-name>
          ├── implementation
          ├── tests
          ├── review
          └── pull request and merge back to dev
```

For the current phase, do **not** promote changes to `main`, `test` or `prod`.
Deploy only from `dev`, with CI success required. The frontend is built for the
Cloudflare Worker described below; there is no second GitHub Pages deployment
path. The API, database, and local AI worker are never bundled into static
assets.

---

## Engineering rules

- Never develop a product feature directly on `main` or `dev`.
- Keep feature branches focused on one bounded change.
- Require a pull request to `dev`, code review, passing lint/type checks, relevant unit/integration tests, and security checks before merging.
- Run deployment only after the merge to `dev` and successful post-merge checks; never deploy from an unreviewed feature branch.
- Keep `main`, `test` and `prod` unchanged until an explicit release-strategy decision.
- Define acceptance criteria before implementation.
- Add or update automated tests with each feature.
- Do not commit credentials, API keys, connection strings, tokens, or patient data.
- Configuration must come from environment variables.
- Secrets must be stored in an approved secret store such as GitHub Actions secrets/environment secrets and injected at runtime.
- Keep `.env` files local and excluded from source control when application code is introduced.
- Apply least-privilege access to external integrations.
- Treat patient and CGM information as sensitive health data.
- Require explicit consent and auditable access for health-data integrations.
- Prefer deterministic nutrition calculations from structured food/recipe data; AI should assist recognition rather than invent clinical values.

---

## Initial architecture scope

Planned capability areas include:

- Authentication and role-based access
- Dietitian/admin dashboard
- Patient dashboard
- Patient records
- Appointments and Google Meet integration
- Shared and practitioner-only notes
- Meal photo capture
- Local AI food recognition
- Food and recipe database
- Nutrition calculation
- CGM integration
- Combined meal + glucose timelines
- Reports and progress tracking
- Privacy, consent, audit, and integration controls

Architecture and implementation decisions will evolve through feature-level SDLC work.

## Repository and local checks

This is one npm-workspace repository with one root lockfile. Dependency
boundaries remain per application; do not run separate installs under each
app.

```powershell
npm ci
npm run check
npm run dev:api
npm run dev:web
```

The workspaces are `apps/api`, `apps/web`, `apps/vision-lab`,
`apps/edge-worker`, and `packages/domain`. The API container installs only its
production workspace dependencies, so React, Vite, and Vision Lab tooling are
not shipped to OCI.

Repeatable fictional records for full role and workflow testing are documented
in [docs/synthetic-data.md](docs/synthetic-data.md). The guarded seed command
only replaces its reserved fixture IDs and must never be used for real patients.

## Current test architecture

```text
browser
  -> Cloudflare Worker (static app and /api/* same-origin proxy)
  -> HTTPS DuckDNS origin
  -> Nginx origin-secret check and rate limit
  -> NestJS on 127.0.0.1:3000
  -> MongoDB Atlas (structured test data)
  -> private OCI Object Storage or legacy GridFS (sanitised meal photos)
```

This is a synthetic-data test architecture. OCI, DuckDNS, and Cloudflare are
not modified automatically by this repository. Deployment steps and required
secrets are documented in [deploy/README.md](deploy/README.md).

## Local multi-food Vision Lab

The isolated feasibility trial is in [apps/vision-lab](apps/vision-lab/README.md).
Its browser lab runs against local Ollama and fixture catalogue data without
starting the Ayu frontend or API. The same workspace also includes an optional
outbound-only worker which pulls authorised recognition jobs from Ayu, runs
the local model, and returns observations without opening a home-network port.

## Cloudflare development deployment

The development frontend is in `apps/web` on the `dev` branch. Cloudflare builds should use the `dev` branch, run `npm ci` once at the repository root, build the `@ayu/web` workspace, and publish `apps/web/dist`. The NestJS API and database are not part of this static frontend deployment.

### Cloudflare Workers application routes

The Cloudflare deployment serves the same React application for all browser paths using `wrangler.jsonc` with `assets.not_found_handling = "single-page-application"`.

- `/login` — universal sign-in for all account roles. Existing sessions redirect automatically.
- `/dashboard/admin` — admin dashboard; `/dashboard/dietitian` — dietitian dashboard; `/dashboard/patient` — patient dashboard. Each route verifies the current session and redirects to the canonical route for the verified role.
- `/admin` — legacy redirect to `/login`; existing `/#login` and `/#dashboard` bookmarks remain accepted.
- `/` — public landing page with a single Log in link and informational Sign up page.

Build the web workspace, set the Worker's `API_ORIGIN` to the HTTPS DuckDNS
origin, and provision `AYU_ORIGIN_SECRET` with `wrangler secret put`; never put
the secret in source control. The browser uses the default same-origin `/api`
path, so production does not need `VITE_API_URL` or cross-site cookies. Deploy
from the repository root with `npx wrangler deploy --config wrangler.jsonc`.
Verify direct navigation and refresh, login in Safari/Firefox, CSRF rejection,
and that the DuckDNS origin rejects requests without the origin secret. The
frontend chooses the dashboard from the authenticated role returned by the
API, but every endpoint still enforces server-side role and resource access.
Signup is not enabled.

## API documentation (Swagger/OpenAPI)

The NestJS API serves Swagger UI at `/api/docs` and an OpenAPI JSON document at `/api/docs-json`.

- **Local development:** Run `npm ci` once at the repository root, start the API with `npm run dev:api`, then open `http://localhost:3000/api/docs`.
- **Production:** The documentation endpoints are **disabled by default**. Set `SWAGGER_ENABLED=true` on the API service to opt in explicitly. This exposes API metadata publicly; do not enable on a sensitive deployment without appropriate access controls.
- Set `SWAGGER_ENABLED=false` to disable the documentation in any environment.

### Trying authenticated operations

Ayu uses a server-side, HttpOnly session cookie rather than a bearer JWT. Request `GET /auth/csrf`, then submit `POST /auth/login` with the returned `x-ayu-csrf` token. The login response returns a fresh CSRF token. For subsequent mutating `POST`, `PUT`, `PATCH` and `DELETE` requests, supply that fresh token as `x-ayu-csrf`. Swagger UI sends browser cookies automatically on same-origin requests. Role and patient-assignment checks still apply. Never put passwords, tokens, session cookies or patient data in shared OpenAPI examples.
