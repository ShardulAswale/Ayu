# Ayu: Private Meal Photographs, Local Recognition and Advanced Diet Plans

## Scope and maturity
This change supplies executable groundwork, not clinical production sign-off. It does **not** bundle an AI model, connect a commercial vision service, or give clinical dietary advice.

### Meal-image data flow
1. A patient creates a food diary entry. Images belong to existing entries, not unsaved forms.
2. In the browser, the selected JPEG/PNG/WebP (maximum 5 MB) is decoded and re-encoded to WebP at up to 1,024 pixels, stripping browser-side EXIF/GPS metadata.
3. The same transformation is independently enforced on the API using **Sharp**, validating actual content rather than trusting the filename/MIME. The server caps input bytes (5 MB), pixels (20 million) and stored WebP bytes (2 MB).
4. Sanitised WebP bytes go through `MealImageStore`. `gridfs` preserves existing records; `oci` stores new objects in one private Object Storage bucket using an OCI instance principal; `memory` is test-only and is rejected in production. No public or pre-signed URL is generated.
5. Access to the photo requires an authenticated session and checks the entry's patient owner or the clinician's patient assignment. Admins can view a patient's image. Upload, replace, deletion and local recognition requests require patient ownership and CSRF.
6. The image is served with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`; client uses an authenticated Blob URL which is revoked when the component unmounts.
7. Upload writes the object before conditionally attaching its random UUID key to MongoDB. A lost update deletes the new orphan immediately. Deleting an entry deletes its linked object. A bounded reconciliation job marks unreferenced OCI objects and deletes them only after a second scan and grace period. **Soft-deleting a patient does not erase clinical records or photos**; clinician-approved retention/erasure controls are still required.

**Storage caveat:** OCI Object Storage and Atlas GridFS are private cloud storage,
not on-device storage. The bucket is capacity, not a backup: it shares the OCI
tenancy with the VM. Review the tenancy's current free quotas, region,
encryption, retention, processor terms, backups and legal basis before storing
actual patient photographs. API access remains authorised and `no-store`, so
each view consumes an object GET in OCI mode.

### Recognition contracts (local only by default)

The existing synchronous single-food connector remains available for backward
compatibility and still accepts only a configured loopback service. New
multi-food recognition uses an asynchronous `AiJobs` flow:

1. An authenticated patient creates a job for their own diary entry.
2. A scoped worker token claims the oldest job under a short lease.
3. The worker downloads only the sanitised WebP; no patient ID or diary fields
   are included.
4. Local Ollama returns visual observations only.
5. The API generates observation IDs, maps labels to actual catalogue records,
   and exposes results to the authorised patient.

The home worker makes outbound HTTPS requests and opens no inbound port. Worker
secrets are stored as hashes on the API. There is no implicit cloud fallback.
Expired jobs return a manual-entry-required state.

The legacy model response remains small JSON:
```json
{
  "candidates": [
    {"label": "Poha", "confidence": 0.84},
    {"label": "Upma", "confidence": 0.12}
  ]
}
```
The v2 result keeps distinct foods separate and accepts names, up to three
alternatives, uncertainty, optional score, coarse location, and optional visible
count. Neither contract accepts model-supplied catalogue IDs, calorie estimates,
health conclusions, ingredient quantities, or portion weights. The API reloads
catalogue records and the user confirms portions before deterministic nutrition.

The current trial model is `qwen3-vl:4b-instruct-q4_K_M` through loopback
Ollama. It must meet the documented private benchmark and licence review before
real-patient use. The independent Vision Lab remains the full correction,
matching, portion, and nutrition feasibility surface; the deployed diary UI
currently exposes asynchronous multi-item observations but still keeps manual
food logging as the authoritative fallback.

### Advanced weekly plan workflows
- Dietitians/admins can save up to 28 recommendations from the current week as a practitioner-owned template.
- Templates can be reused for a selected patient and selected week, **always creating drafts**.
- A week can be duplicated into another week, again **as drafts**. Duplicate planned time+name combinations are skipped in normal sequential use; simultaneous batch requests need stronger server-side idempotency before production.
- An explicit confirmation is required to publish the selected week's drafts.
- Individual edits and week publishing create plan revision documents for authorised practitioner inspection.
- Date/time scheduling is currently explicit **UTC**; patient-facing local time zones and daylight-saving time-aware recurrence remain future work.

### Mandatory review gates
- Run `npm run db:meal-plan-indexes` only after reviewing Atlas credentials and indexes.
- Run `npm run storage:reconcile` first in report-only conditions and inspect the missing-reference report before allowing OCI deletion.
- Verify private read/write/delete and cross-patient access restrictions in a seeded *test* database.
- Verify file-size limits, spoofed MIME, SVG/polyglots, decompression bombs, GPS EXIF stripping, concurrent replace/delete races, orphan cleanup, and safe download headers.
- Review sharp/libvips advisories and refuse release if `npm audit --omit=dev --audit-level=high` fails.
- Check plan cloning around midnight, weekends, timezone boundaries, DST, multiple clinicians, duplicate runs, and patient activation/deactivation.
- Perform clinical and privacy review (consent, retention, erasure, data rights) before patient data.
- Run authenticated OWASP ZAP testing **only in staging using synthetic patients**, after merging and deploying a reviewed build.

## Deferred improvements
A quota for stored images per user, OCI request/capacity alerts, a separately
tested off-tenancy backup, secure anti-malware processing where needed,
attachment retention/erasure workflows, API pagination, and patient-local
time-zone plan scheduling are not yet production hardened. The deterministic
generator cleans up its own batch after insertion failure, but database
transactions and idempotency keys remain required before concurrent production
batch generation.
