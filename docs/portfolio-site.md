# AYU public portfolio

The `portfolio` branch adds a multi-page public website to `apps/web` while preserving the existing login, activation and role-specific dashboard routes. Public pages do not require authentication.

## Public routes

- `/` — portfolio home
- `/about` — Shruti's approach and verified qualifications
- `/services` — areas of expertise and programme rates
- `/approach` — five-stage AYU process
- `/insights` — planned editorial themes, clearly marked as coming soon
- `/contact` — consultation enquiry
- `/privacy` and `/terms` — public-site information

The existing `/login`, activation hash route and dashboard routes remain available. The portfolio does not change authentication or backend behaviour.

## Contact configuration

Copy `apps/web/.env.example` to `apps/web/.env` and replace both placeholder values:

```dotenv
VITE_CONTACT_EMAIL=shruti@example.com
VITE_CONTACT_PHONE=+91 00000 00000
VITE_SITE_URL=https://REPLACE_WITH_PUBLIC_DOMAIN
```

These are intentionally public build-time values because the page displays them. Do not put secrets in a `VITE_` variable.

The contact form validates the visitor's details and opens their configured email application with a completed message addressed to Shruti. The website does not store or transmit the enquiry itself. A direct background-submission form would require a mail provider or a server-side Cloudflare Worker secret and should include spam protection and a privacy review.

`VITE_SITE_URL` enables the production sitemap and canonical URLs. Leave it unset until the public hostname is known.

## Content and asset boundaries

Only details supported by the supplied AYU material are published. Community totals, corporate participant counts, employment dates, testimonials, public email, phone and social accounts are intentionally omitted until they are supplied and verified.

Before launch, provide:

- Shruti's approved public email and phone number;
- a verified CV or professional timeline if an experience section is wanted;
- approved testimonials and consent to publish them;
- a higher-resolution portrait and a dedicated 1200 × 630 social-sharing image;
- the final public domain.

## Design and motion

The visual system uses AYU's forest, sage, ivory and warm-gold palette with editorial serif typography. Interaction ideas were informed by the pacing of Onion Creative Studio and Milena MK: staged typography, masked media, sticky storytelling, directional link states, a page curtain and a restrained moving ribbon. They are implemented locally without GSAP, Lenis or another animation dependency. All continuous and entrance animation is disabled by `prefers-reduced-motion`.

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
