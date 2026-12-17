# Synthetic end-to-end data

The `ayu-synthetic-e2e-v1` dataset is a repeatable test fixture for the complete
admin, dietitian and patient workflow. It contains no real people, clinical
facts, photographs or credentials.

## Coverage

The seed creates reserved ObjectIds for:

- one administrator, two dietitians, four active patients and one pending
  patient;
- assigned, differently assigned and unassigned patient access scenarios;
- Indian food tags, Foods and Recipes with deterministic nutrition and trusted
  portion conversions;
- approved and draft MealTemplates, legacy weekly plan templates, draft and
  published DietPlans, immutable nutrition snapshots and revision history;
- known and unknown diary items, appointments, messages, private clinical
  notes, progress trends, dashboard layouts and audit events;
- successful and failed synthetic recognition jobs containing real fixture
  catalogue IDs but no image bytes; and
- a one-time activation token for the pending synthetic patient.

Meal photographs are deliberately not seeded. Upload a synthetic or explicitly
consented test image through the existing meal-image workflow. The seed never
fabricates an OCI/GridFS pointer for an object that does not exist.

## Safety boundary

The command replaces or deletes only its fixed reserved ObjectIds. It never
empties a collection and never modifies an unrelated record. It also refuses to
run unless all of the following match the selected MongoDB URI:

```text
AYU_SYNTHETIC_CONFIRM_DATABASE=<exact database name>
AYU_SYNTHETIC_CONFIRM_HOST=<distinctive hostname fragment>
AYU_SYNTHETIC_SEED_CONFIRM=replace-ayu-synthetic-e2e-v1
```

The normal API `AUTH_PASSWORD_PEPPER` is required so login hashes are compatible.
Set a development-only password of at least 12 characters in
`AYU_SYNTHETIC_PASSWORD`. The password is never written into MongoDB or printed.

Production runtime mode is refused by default. The current synthetic-only test
deployment may opt in explicitly with:

```text
AYU_SYNTHETIC_ALLOW_PRODUCTION_RUNTIME=synthetic-test-only
```

That flag is not approval to run against a real-patient database.

## Commands

From the repository root, with environment variables supplied privately:

```powershell
npm run db:seed-synthetic
npm run db:clean-synthetic
```

Seeding is idempotent. Re-running it refreshes only the reserved fixture records
and invalidates old synthetic sessions through a new session version. Cleanup
uses the same safety confirmations and deletes only the fixture IDs.

The seed output lists the synthetic account emails and prints the pending
patient's activation token once. Every active account uses the private value of
`AYU_SYNTHETIC_PASSWORD`.
