# Ayu Local Multi-Food Vision Lab

This is an isolated local feasibility application. It observes multiple foods
in a meal image with Ollama, matches each observation to a trusted catalogue,
supports human correction and portion confirmation, and calculates nutrition
with deterministic code.

It does not start or modify apps/web, apps/api, Ayu authentication, patient
diaries, OCI, DuckDNS, Cloudflare Workers, or the deployed recognition
connector.

## Prerequisites

- Node.js 22.12 or newer.
- Ollama listening on 127.0.0.1.
- The exact local model qwen3-vl:4b-instruct-q4_K_M.

Confirm the model is present:

~~~powershell
ollama list
~~~

If the same Q4_K_M weights are registered only under the short
qwen3-vl:4b tag, create the required local alias without downloading another
model:

~~~powershell
ollama cp qwen3-vl:4b qwen3-vl:4b-instruct-q4_K_M
~~~

Install and run:

~~~powershell
cd apps/vision-lab
npm ci
npm start
~~~

Open http://127.0.0.1:8788. The server refuses a non-loopback bind address.
Only one Ollama inference runs at a time; at most two additional requests wait
in memory.

## Browser workflow

1. Select a JPEG, PNG, or WebP file of at most 5 MB and 20 megapixels.
2. The browser converts it to a metadata-free WebP of at most 1024 pixels and
   2 MB. The server independently validates and re-encodes it.
3. Run local multi-item analysis.
4. Correct names, choose alternatives, remove false detections, or add missed
   foods.
5. Explicitly select a catalogue record. A recommendation is not an automatic
   confirmation.
6. Confirm grams, pieces, bowls, or servings where the record supports a
   trusted conversion.
7. Calculate individual nutrition and combined known subtotals.
8. Export review JSON. Image bytes are not included.

The page and process keep images and results in memory only.

## API contracts

POST /api/v2/recognise accepts Content-Type: image/webp. It returns:

~~~json
{
  "version": "2.0",
  "provider": {
    "id": "ollama-qwen3-vl",
    "model": "qwen3-vl:4b-instruct-q4_K_M"
  },
  "durationMs": 1234,
  "items": [
    {
      "observationId": "server-generated-uuid",
      "name": "dal",
      "alternatives": ["lentil curry"],
      "uncertainty": "medium",
      "modelScore": null,
      "location": "top-left",
      "visibleCountHint": null,
      "catalogueMatches": []
    }
  ],
  "warnings": []
}
~~~

The server generates observation IDs and attaches catalogue matches. Provider
fields outside the observation schema are discarded. Catalogue IDs are returned
only when the active provider supplied the record.

GET /api/v1/catalogue/search?q=dal&limit=10 supports explicit rematching.

POST /api/v1/nutrition/calculate accepts selected source, record type, record
ID, and confirmed portion for each reviewed item. The server reloads all
records. Client-supplied nutrition is ignored. Unknown items remain visible and
make totals incomplete rather than contributing zero.

The deployed Ayu single-food `/recognise` contract remains unchanged for
compatibility. Ayu's new asynchronous job contract returns the same multi-item
observation concepts without trusting model IDs or nutrients.

## Outbound Ayu worker

The RTX machine can process deployed Ayu jobs without accepting inbound home
network connections. The worker polls the authenticated API over HTTPS, pulls
only a sanitised WebP, calls loopback Ollama, and submits observations. It does
not receive patient identity, nutrition, or catalogue data.

Generate a high-entropy token secret locally, store only its SHA-256 hash in
the API configuration, and keep the original only on the worker machine. For
example, if the token is `rtx2060.<secret>`, the API setting is
`AI_WORKER_TOKENS=rtx2060:<sha256-of-secret>`.

~~~powershell
$env:AYU_WORKER_API_BASE="https://your-worker-hostname.example/api/"
$env:AYU_WORKER_TOKEN="rtx2060.REPLACE_WITH_RANDOM_SECRET"
$env:VISION_LAB_OLLAMA_URL="http://127.0.0.1:11434/api/chat"
npm run vision:worker
~~~

The API base must use HTTPS except for loopback development. Logs contain only
worker readiness, completion, and content-free failure messages. If the worker
is offline, queued jobs expire and the patient is directed back to manual
entry; no cloud inference fallback is attempted.

## Configuration

Copy .env.example values into the process environment as needed. No environment
loader dependency is used.

| Variable | Default | Constraint |
| --- | --- | --- |
| VISION_LAB_HOST | 127.0.0.1 | Must remain 127.0.0.1 |
| VISION_LAB_PORT | 8788 | Local port |
| VISION_LAB_OLLAMA_URL | http://127.0.0.1:11434/api/chat | Uncredentialed loopback HTTP only |
| VISION_LAB_OLLAMA_TIMEOUT_MS | 30000 | 1000–60000 |
| VISION_LAB_CATALOGUE_MODE | fixture | fixture or mongodb |
| VISION_LAB_MONGODB_URI | none | Required only for mongodb |
| VISION_LAB_MONGODB_DATABASE | Ayu | Database containing Foods and Recipes |
| AYU_WORKER_API_BASE | loopback API | HTTPS Ayu `/api/` base for optional pull worker |
| AYU_WORKER_TOKEN | none | Required `workerId.secret`; never commit |
| AYU_WORKER_POLL_MS | 5000 | 1000–60000 ms |

MongoDB mode must use a database account restricted to find on Foods and
Recipes. The implementation requests only matching, portion, and nutrition
fields, never creates indexes, and performs no writes. Only explicit numeric
portion weights are used.

## Tests

~~~powershell
npm test
npm audit --omit=dev --audit-level=high
~~~

Tests use a mock vision provider and fixture catalogue. CI does not require
Ollama or a model download.

## Private evaluation

Copy evaluation/manifest.example.json outside version control, point it at
20–30 consented local images, and annotate accepted food synonyms and fixture
record IDs. Run:

~~~powershell
npm run evaluate -- D:\private\ayu-evaluation\manifest.json
~~~

JSON and HTML reports are written under evaluation/outputs by default. Reports
contain observations, metrics, latency and resource samples, but no image
bytes. See ../../docs/vision-lab.md for the benchmark definition.

## Privacy boundary

- Use only synthetic or explicitly consented images.
- No cloud fallback or public tunnel exists.
- Filenames, original bytes, EXIF and GPS are not sent to inference or logged.
- Logs contain only method, path, status, and elapsed time.
- Prompts, observations, photographs, credentials, and query strings are not
  logged.
- Ollama receives a fixed prompt, a sanitised image, no conversation history,
  no tools, and no catalogue access.
- The model cannot supply catalogue IDs, nutrients, weight estimates, clinical
  advice, or recommendations to the browser.
