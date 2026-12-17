# Portfolio image protection

Public web images cannot be made impossible to copy: a browser that can display an image can also capture it. AYU therefore uses layered deterrence and limits the value of any copied public asset.

## Current controls

| Control | Status | Notes |
| --- | --- | --- |
| Private original storage | Operational requirement | Original photographs must stay outside Git and the public build. Only approved derivatives belong in `apps/web/public`. |
| Reduced resolution | Active | The current public portrait is a 240 × 240 WebP weighing 3.1 KB. It is not suitable as a high-resolution reproduction. |
| EXIF removal | Active | Sharp reports no embedded profile, EXIF, GPS or device metadata in the public portrait. |
| Hotlink protection | Active at the Worker | Cross-site embeds are rejected for the portrait using `Sec-Fetch-Site` and the referrer origin. The response also sets `Cross-Origin-Resource-Policy: same-origin`. |
| Image indexing and caching | Active at the Worker | The portrait returns `X-Robots-Tag: noimageindex, noarchive` and `Cache-Control: private, no-store`. |
| Bot protection and rate limiting | Cloudflare configuration | Enable Cloudflare bot controls and a rate-limit rule for protected image paths at the zone level. These settings are not stored in this repository. |
| Visible embedded watermark | Not active | Add this only when an approved watermark treatment and higher-resolution source are supplied. A CSS overlay is not an embedded watermark and is not treated as protection. |
| Invisible forensic watermark | Not active | This requires a specialist service or controlled derivative pipeline and provides attribution evidence, not access control. |
| Expiring image URLs | Not active | Signed, short-lived URLs require private object storage and an authenticated delivery endpoint. They are unnecessary for the current deliberately public portrait. |
| Disable dragging/right-click | Deliberately excluded | These controls are easy to bypass and interfere with accessibility and ordinary browser behaviour. |

## Cloudflare boundary

`run_worker_first` is enabled so the Worker evaluates the protected portrait before the static asset binding serves it. Missing referrer headers are allowed for direct navigation and privacy-conscious browsers. This means the rule is a hotlink deterrent, not authentication: automated clients can spoof request headers.

For genuinely private clinical photographs, use the authenticated `MealImageStore` path. Never place them in the frontend build, and never rely on these public-portfolio controls.

## Future signed-image design

If private portfolio galleries are introduced:

1. Keep originals in a private OCI Object Storage bucket.
2. Generate metadata-free, reduced-resolution, visibly watermarked derivatives.
3. Store object keys rather than public URLs.
4. Authorise each request in the Worker or API and issue a short-lived signed token.
5. Apply per-IP and per-session rate limits.
6. Log access decisions without logging image bytes or sensitive visitor data.
