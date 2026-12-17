# Multi-Food Vision Lab trial

## Scope and architecture

The Vision Lab is a local-only feasibility boundary:

~~~text
browser image
  -> browser WebP sanitisation
  -> server WebP validation and re-encoding
  -> VisionProvider (visual observations only)
  -> catalogue matcher (trusted records and IDs)
  -> human correction and portion confirmation
  -> deterministic nutrition calculator
  -> per-item values and known subtotal
~~~

OllamaQwenVisionProvider is the only implemented visual provider. Matching,
portion logic, calculation, and UI depend on the provider-neutral observation
shape, so Hugging Face or Oracle implementations can be evaluated later
without restructuring those layers.

FixtureCatalogueProvider is the default. MongoCatalogueProvider is an optional
read-only adapter for development data. Fixture IDs have a fixture prefix;
MongoDB IDs are actual document _id strings. No ID is accepted from model
output.

## Matching policy

Names are Unicode-normalised, lowercased, trimmed, and stripped of punctuation.
A controlled Indian-food synonym map is applied. The matcher compares the
primary name and up to three alternatives to both Foods and Recipes using:

1. exact name;
2. exact alias;
3. token overlap;
4. edit similarity.

Alternative-only matches receive a small penalty. The five strongest matches
are returned. The first result is marked recommended only at a score of at
least 0.85 and a margin of at least 0.10 over second place. The reviewer must
still select it. Complex dishes prefer an equally strong recipe; simple
components prefer a food.

## Nutrition policy

- Foods use per-100 g values multiplied by confirmed grams divided by 100.
- Food pieces and bowls require an explicit catalogue gram conversion or a
  manually entered gram equivalent.
- Recipes use per-serving values multiplied by confirmed servings.
- Other recipe units require an explicit trusted servings conversion.
- Missing items and nutrients remain unavailable, never zero.
- The API reloads selected records and ignores client nutrient fields.
- Full precision is retained by the server; the browser rounds for display.

## Evaluation dataset

The initial private dataset should include 20–30 images:

- single foods;
- thalis with at least four components;
- rice, chapati, dal, curries, vegetables, curd, salads, and chutneys;
- mixed and similar-looking dishes;
- partial dishes, poor lighting, and varied angles;
- at least three unknown or non-food cases.

Repeated chapatis are one distinct food class; visible count and confirmed
portion handle quantity. The manifest stays outside version control and holds
ground-truth names, accepted synonyms, and expected fixture IDs. Patient images
must not be committed.

## Metrics

- Detection precision = correct distinct detections / all detections.
- Detection recall = correct distinct detections / all ground-truth items.
- Catalogue top-1 and top-3 accuracy are measured among correctly paired items
  with an annotated record ID.
- Reports include missed, incorrect and unknown observations, structured-output
  validity, cold and warm latency, process/system RAM samples, GPU memory when
  nvidia-smi is available, and per-image matches.
- Nutrition correctness is covered by exact fixture tests and must remain
  within 1e-6 before display rounding.
- Human corrections are represented in exported review JSON for manual
  aggregation during the first trial.

Initial aspirational targets:

| Metric | Target |
| --- | ---: |
| Detection precision | at least 80% |
| Detection recall | at least 75% |
| Catalogue top-1 accuracy | at least 90% |
| Final structured JSON validity | 100% |
| Deterministic nutrition correctness | 100% |
| Warm p95 inference | at most 20 seconds |
| Cold inference | at most 45 seconds |
| Peak GPU VRAM | at most 5.5 GB |
| Additional system RAM | at most 4 GB |
| Sequential stability | 20 analyses without OOM or crash |

Targets are feasibility measures, not release claims. Missed targets must be
reported with failure categories. The Lab remains isolated until results are
reviewed.

## Functional release gates

- Every successful recognition response conforms to version 2.0.
- Invalid model output is retried once and then becomes a controlled error.
- Every returned record ID exists in the active catalogue.
- Model-generated IDs and nutrition never reach the browser.
- Correction, alternative selection, removal, addition, rematching, and portion
  edits work without rerunning inference.
- Fixture arithmetic passes exact automated tests.
- Unknown foods visibly reduce coverage and yield a known subtotal.
- Multi-component plates remain separate observation records.
- Images, base64, prompts, results, credentials, and filenames are absent from
  logs.
- Server and Ollama endpoints remain loopback-only.
- Mocked CI passes without Ollama or model downloads.
- Existing Ayu application and security tests stay green.

## Explicitly deferred

Bounding boxes, segmentation, automatic weight or volume estimation, model
fine-tuning, persistent correction datasets, additional vision providers,
cloud fallback, diary integration, OCI/Cloudflare deployment, and production
retention or consent workflows are outside this trial.

## Future improvement plan: Indian-cuisine specialisation

This roadmap is intentionally deferred until the local MVP benchmark has been
reviewed. Improvements should be introduced and measured in the following
order so prompt, catalogue, and data-quality problems are not mistaken for a
need to retrain the model.

### 1. Indian-food ontology and regional vocabulary

- Define canonical food families and specific dishes across North, South,
  East, West, and Central Indian cuisines.
- Cover staples, rice dishes, dals and legumes, vegetable dishes, paneer
  dishes, meat and fish dishes, breakfast foods, sweets, drinks, condiments,
  and sides.
- Store common English names, regional names, spelling variants, and
  transliterations such as roti/phulka, dahi/doi/thayir, and sabzi/subzi.
- Preserve hierarchical labels so an observation may be correct at the
  `vegetable curry` family level even when the exact recipe cannot be inferred
  visually.

### 2. Observation before dish identification

- Inspect each bowl, katori, and plate compartment independently.
- Record visible colour, consistency, ingredients, garnish, coarse location,
  and visibility before selecting a dish name.
- Return a primary name, plausible alternatives, and calibrated uncertainty.
- Prefer an honest family-level name over an unsupported exact recipe or
  protein. Visually similar foods must continue to require human confirmation.

### 3. Catalogue and matcher expansion

- Expand Foods and Recipes with representative Indian dishes and trusted
  nutrition and portion data.
- Add controlled aliases such as white rice, green chutney, naan, regional
  spellings, and dish-family relationships.
- Improve ranking for exact regional aliases and hierarchical matches without
  accepting a model-generated record ID.
- Benchmark catalogue changes independently from vision changes.

### 4. Representative labelled dataset

- Begin with 300–500 diverse, consented or synthetic photographs; expand to
  1,000–3,000 only if early results justify model training.
- Annotate canonical item names, accepted alternatives, food family, coarse
  location, visible count, visibility, and expected catalogue IDs.
- Include home and restaurant meals, regional cuisines, thalis, mixed dishes,
  poor lighting, occlusion, partial portions, unknown foods, and non-foods.
- Include hard comparisons such as paneer/chicken curry, rajma/chole,
  dal/kadhi, sambar/rasam, pulao/biryani, and curd/raita.
- Split train, validation, and test data by source or meal session to prevent
  near-duplicate leakage. Patient photographs remain untracked and private.

### 5. Expanded evaluation

- Report exact-dish and food-family top-1/top-3 accuracy separately.
- Add per-class precision and recall, uncertainty calibration, over-specific
  guesses, duplicate/combined bowl errors, and regional coverage.
- Maintain a fixed held-out benchmark for comparisons with the current base
  model. Never tune prompts or training examples against the held-out set.

### 6. Optional crop-based second pass

- Detect or request food regions, create temporary in-memory crops, and
  classify each crop independently before merging duplicates.
- Evaluate this only after the single-pass baseline because it increases
  latency and complexity.
- Continue discarding image bytes after the request. Region detection must not
  introduce automatic portion-weight estimation.

### 7. Optional Qwen3-VL LoRA

LoRA is a final option only if the preceding changes plateau on the held-out
benchmark. Training must use the full-precision Qwen3-VL Instruct checkpoint,
not the quantised Ollama inference file. Start with a small rank such as 8 or
16, freeze the vision encoder initially, train for a small number of epochs,
and stop based on validation performance. Compare language/multimodal adapter
tuning with a separately measured projector-tuning experiment.

Training output must be versioned as a separate model (for example,
`ayu-indian-food-v1`) so the base model remains available for comparison.
Before local use, validate the merged Safetensors or prepared GGUF export,
structured-output validity, privacy boundary, latency, VRAM, and all existing
acceptance gates. The official references are the
[Qwen3-VL fine-tuning framework](https://github.com/QwenLM/Qwen3-VL/tree/main/qwen-vl-finetune)
and [Ollama model import documentation](https://docs.ollama.com/import).
