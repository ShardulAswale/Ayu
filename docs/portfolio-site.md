# Ayu portfolio site

The `portfolio` branch builds `apps/web` as a standalone public brochure site. It does not import the Ayu login, activation, dashboard, API client or patient-management application into the browser bundle.

## Contact configuration

Copy `apps/web/.env.example` to `apps/web/.env` and replace both placeholder values:

```dotenv
VITE_CONTACT_EMAIL=shruti@example.com
VITE_CONTACT_PHONE=+91 00000 00000
```

These are intentionally public build-time values because the page displays them. Do not put secrets in a `VITE_` variable.

The contact form validates the visitor's details and opens their configured email application with a completed message addressed to Shruti. The website does not store or transmit the enquiry itself. A direct background-submission form would require a mail provider or a server-side Cloudflare Worker secret and should include spam protection and a privacy review.

## Local preview

From the repository root:

```text
npm run dev --workspace=@ayu/web
```

Then open `http://127.0.0.1:5173`.

## Verification

```text
npm run typecheck --workspace=@ayu/web
npm run test --workspace=@ayu/web
npm run build --workspace=@ayu/web
```
