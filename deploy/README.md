# Optional same-origin proxy deployment boundary

The default Cloudflare deployment is assets-only and the browser connects to
the DuckDNS API using the build-time `VITE_API_URL`. It does not require an
origin secret.

The proxy configuration in `apps/edge-worker` is retained as an optional
future hardening path. If it is enabled, configure
`API_ORIGIN` as the HTTPS DuckDNS origin and store `AYU_ORIGIN_SECRET` with
`wrangler secret put AYU_ORIGIN_SECRET`; never put the secret in `wrangler.jsonc`.

On OCI, render the Nginx template with a root-only environment file. Configure
the API with `PROXY_MODE=trusted-reverse-proxy` and
`TRUSTED_PROXY_CIDRS=127.0.0.1/32` when Nginx and the API share the host.
Publish the container as `127.0.0.1:3000:3000`.

Before restricting OCI ingress, verify Worker traffic in Nginx logs, install
Cloudflare's current published address ranges in the OCI security list and host
firewall, and keep SSH restricted to the administrator address. The origin
secret is still required because Cloudflare's shared ranges do not identify a
specific Worker or zone.

Nginx logs must redact `X-Ayu-Origin-Secret`, `X-Ayu-Client-IP`, cookies and
authorization material. Rotate the origin secret by accepting old and new
values briefly at the proxy, updating the Worker secret, then removing the old
value.

Use the immutable multi-architecture GHCR tag or digest produced for the commit,
not the moving `dev` tag. Bind it with `127.0.0.1:3000:3000`, run as the image's
non-root user, set `no-new-privileges`, drop Linux capabilities, and apply an
explicit memory limit. Keep the root-owned environment file mode `600` or use
OCI Vault. SSH is key-only with root login disabled.

Production API configuration must include:

- `PROXY_MODE=trusted-reverse-proxy` and exact loopback/proxy CIDRs;
- separate high-entropy session, password-pepper, MFA-encryption, and origin
  secrets;
- a least-privilege application MongoDB account and a separate index-maintenance
  account;
- `STAFF_MFA_ENFORCED=true` only after enrolment and administrator recovery have
  been exercised;
- `MEAL_IMAGE_STORE=oci` only after the private home-region bucket and instance
  principal policy have passed read/write/delete tests.

For OCI storage, restrict the dynamic-group policy to the single bucket. Do not
place API keys on disk. Schedule `npm run storage:reconcile` nightly and alert
on missing referenced objects, capacity, and request-count thresholds. The
bucket is not a backup; keep an encrypted restore-tested copy outside the VM
and preferably outside the tenancy.

Set the GitHub repository variable `DEV_APP_URL` to the current Worker URL for
manual passive scans. No workflow should contain a Render or other stale host.
