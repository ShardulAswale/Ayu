import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { freemem, totalmem } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { FixtureCatalogueProvider } from "../src/catalogue/fixture-provider.mjs";
import { loadConfig } from "../src/config.mjs";
import { sanitiseWebp } from "../src/image.mjs";
import { matchObservation, normalizeFoodName } from "../src/matching.mjs";
import { calculateNutrition } from "../src/nutrition.mjs";
import { OllamaQwenVisionProvider } from "../src/providers/ollama-qwen.mjs";

const execFileAsync = promisify(execFile);
const manifestArgument = process.argv[2];
if (!manifestArgument) {
  process.stderr.write(
    "Usage: npm run evaluate -- path/to/private-manifest.json [output-directory]\n",
  );
  process.exit(1);
}

const manifestPath = resolve(manifestArgument);
const manifestRoot = dirname(manifestPath);
const outputDirectory = resolve(
  process.argv[3] ||
    join(
      "evaluation",
      "outputs",
      new Date().toISOString().replace(/[:.]/g, "-"),
    ),
);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (!Array.isArray(manifest.images) || !manifest.images.length) {
  throw new Error("The evaluation manifest must contain at least one image.");
}

const config = loadConfig({
  ...process.env,
  VISION_LAB_CATALOGUE_MODE: "fixture",
});
const provider = new OllamaQwenVisionProvider({
  url: config.ollamaUrl,
  timeoutMs: config.ollamaTimeoutMs,
});
const catalogue = await FixtureCatalogueProvider.create();

async function gpuMemoryMiB() {
  try {
    const result = await execFileAsync("nvidia-smi", [
      "--query-compute-apps=used_memory",
      "--format=csv,noheader,nounits",
    ]);
    return result.stdout
      .trim()
      .split(/\r?\n/)
      .map(Number)
      .filter(Number.isFinite)
      .reduce((sum, value) => sum + value, 0);
  } catch {
    return null;
  }
}

function acceptedNames(truth) {
  return [truth.name, ...(truth.acceptedSynonyms || [])].map(normalizeFoodName);
}

function observationNames(observation) {
  return [observation.name, ...(observation.alternatives || [])].map(
    normalizeFoodName,
  );
}

function scorePair(observation, truth) {
  const observed = observationNames(observation);
  const accepted = acceptedNames(truth);
  if (observed.some((value) => accepted.includes(value))) return 1;
  const observedTokens = new Set(observed.join(" ").split(" "));
  const acceptedTokens = new Set(accepted.join(" ").split(" "));
  let overlap = 0;
  for (const token of observedTokens) if (acceptedTokens.has(token)) overlap += 1;
  return overlap / Math.max(observedTokens.size, acceptedTokens.size, 1);
}

function pairDetections(observations, groundTruth) {
  const pairs = [];
  const usedObservations = new Set();
  const usedTruth = new Set();
  const candidates = [];
  observations.forEach((observation, observationIndex) => {
    groundTruth.forEach((truth, truthIndex) => {
      candidates.push({
        observationIndex,
        truthIndex,
        score: scorePair(observation, truth),
      });
    });
  });
  candidates
    .filter((candidate) => candidate.score >= 0.5)
    .sort((left, right) => right.score - left.score)
    .forEach((candidate) => {
      if (
        !usedObservations.has(candidate.observationIndex) &&
        !usedTruth.has(candidate.truthIndex)
      ) {
        pairs.push(candidate);
        usedObservations.add(candidate.observationIndex);
        usedTruth.add(candidate.truthIndex);
      }
    });
  return { pairs, usedObservations, usedTruth };
}

async function prepareImage(path) {
  const original = await readFile(path);
  const metadata = await sharp(original, {
    failOn: "error",
    limitInputPixels: 20_000_000,
  }).metadata();
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > 20_000_000) {
    throw new Error("Evaluation image exceeds the decode limit.");
  }
  const webp = await sharp(original, { limitInputPixels: 20_000_000 })
    .rotate()
    .resize({
      width: 1024,
      height: 1024,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 78 })
    .toBuffer();
  return sanitiseWebp(webp);
}

const reports = [];
let peakRssBytes = process.memoryUsage().rss;
let minimumFreeMemoryBytes = freemem();
let peakGpuMemoryMiB = await gpuMemoryMiB();
const baselineSystemUsedBytes = totalmem() - freemem();

for (let index = 0; index < manifest.images.length; index += 1) {
  const annotation = manifest.images[index];
  const imagePath = isAbsolute(annotation.imagePath)
    ? annotation.imagePath
    : resolve(manifestRoot, annotation.imagePath);
  const beforeRss = process.memoryUsage().rss;
  const beforeFree = freemem();
  const beforeGpu = await gpuMemoryMiB();
  const image = await prepareImage(imagePath);
  const startedAt = performance.now();
  let observations;
  let providerError = null;
  try {
    observations = await provider.analyse(image);
  } catch (error) {
    observations = [];
    providerError = error;
  }
  const latencyMs = performance.now() - startedAt;
  const matches = await Promise.all(
    observations.map((observation) => matchObservation(observation, catalogue)),
  );
  const pairing = pairDetections(observations, annotation.groundTruth || []);
  const matchedWithExpectedId = pairing.pairs.filter(
    (pair) => annotation.groundTruth[pair.truthIndex].expectedRecordId,
  );
  const top1Correct = matchedWithExpectedId.filter((pair) => {
    const expected = annotation.groundTruth[pair.truthIndex].expectedRecordId;
    return matches[pair.observationIndex][0]?.recordId === expected;
  }).length;
  const top3Correct = matchedWithExpectedId.filter((pair) => {
    const expected = annotation.groundTruth[pair.truthIndex].expectedRecordId;
    return matches[pair.observationIndex]
      .slice(0, 3)
      .some((match) => match.recordId === expected);
  }).length;
  const nutritionTruth = (annotation.groundTruth || []).filter(
    (truth) =>
      truth.expectedRecordId &&
      truth.recordType &&
      truth.portion &&
      truth.expectedNutrients,
  );
  const nutritionResult = nutritionTruth.length
    ? await calculateNutrition(
        {
          items: nutritionTruth.map((truth, truthIndex) => ({
            clientItemId: "nutrition-" + truthIndex,
            source: "fixture",
            recordType: truth.recordType,
            recordId: truth.expectedRecordId,
            portion: truth.portion,
          })),
        },
        catalogue,
      )
    : null;
  const nutrientDifferences = [];
  if (nutritionResult) {
    nutritionTruth.forEach((truth, truthIndex) => {
      for (const nutrient of ["calories", "protein", "carbs", "fat", "fiber"]) {
        if (truth.expectedNutrients[nutrient] === null || truth.expectedNutrients[nutrient] === undefined) {
          continue;
        }
        nutrientDifferences.push({
          nutrient,
          difference: Math.abs(
            nutritionResult.items[truthIndex].nutrients[nutrient] -
              truth.expectedNutrients[nutrient],
          ),
        });
      }
    });
  }
  const afterRss = process.memoryUsage().rss;
  const afterFree = freemem();
  const afterGpu = await gpuMemoryMiB();
  peakRssBytes = Math.max(peakRssBytes, beforeRss, afterRss);
  minimumFreeMemoryBytes = Math.min(minimumFreeMemoryBytes, beforeFree, afterFree);
  for (const sample of [beforeGpu, afterGpu]) {
    if (sample !== null) peakGpuMemoryMiB = Math.max(peakGpuMemoryMiB || 0, sample);
  }
  reports.push({
    imageIndex: index,
    imageLabel: annotation.label || "image-" + (index + 1),
    latencyMs,
    coldInference: index === 0,
    counts: {
      groundTruth: (annotation.groundTruth || []).length,
      detected: observations.length,
      correct: pairing.pairs.length,
      missed: (annotation.groundTruth || []).length - pairing.pairs.length,
      incorrect: observations.length - pairing.pairs.length,
    },
    observations: observations.map((observation, observationIndex) => ({
      ...observation,
      catalogueMatches: matches[observationIndex].slice(0, 3),
    })),
    missedGroundTruth: (annotation.groundTruth || []).filter(
      (_truth, truthIndex) => !pairing.usedTruth.has(truthIndex),
    ),
    catalogue: {
      annotated: matchedWithExpectedId.length,
      top1Correct,
      top3Correct,
    },
    nutrition: {
      comparisons: nutrientDifferences.length,
      correctWithinTolerance: nutrientDifferences.filter(
        (entry) => entry.difference <= 1e-6,
      ).length,
      maximumAbsoluteDifference: nutrientDifferences.length
        ? Math.max(...nutrientDifferences.map((entry) => entry.difference))
        : null,
    },
    corrections: Array.isArray(annotation.corrections)
      ? annotation.corrections
      : [],
    structuredJsonValid: providerError === null,
    providerError: providerError
      ? {
          code: providerError.code || "provider_error",
          message: providerError.message,
        }
      : null,
  });
  process.stdout.write(
    "Evaluated " + (index + 1) + "/" + manifest.images.length + "\n",
  );
}

const sums = reports.reduce(
  (aggregate, report) => ({
    truth: aggregate.truth + report.counts.groundTruth,
    detected: aggregate.detected + report.counts.detected,
    correct: aggregate.correct + report.counts.correct,
    annotated: aggregate.annotated + report.catalogue.annotated,
    top1: aggregate.top1 + report.catalogue.top1Correct,
    top3: aggregate.top3 + report.catalogue.top3Correct,
    valid: aggregate.valid + (report.structuredJsonValid ? 1 : 0),
    nutritionComparisons:
      aggregate.nutritionComparisons + report.nutrition.comparisons,
    nutritionCorrect:
      aggregate.nutritionCorrect + report.nutrition.correctWithinTolerance,
  }),
  {
    truth: 0,
    detected: 0,
    correct: 0,
    annotated: 0,
    top1: 0,
    top3: 0,
    valid: 0,
    nutritionComparisons: 0,
    nutritionCorrect: 0,
  },
);
const warmLatencies = reports
  .filter((report) => !report.coldInference)
  .map((report) => report.latencyMs)
  .sort((a, b) => a - b);
const percentile = (values, fraction) =>
  values.length
    ? values[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)]
    : null;
const aggregate = {
  detectionPrecision: sums.detected ? sums.correct / sums.detected : 1,
  detectionRecall: sums.truth ? sums.correct / sums.truth : 1,
  catalogueTop1Accuracy: sums.annotated ? sums.top1 / sums.annotated : null,
  catalogueTop3Accuracy: sums.annotated ? sums.top3 / sums.annotated : null,
  structuredJsonValidity: sums.valid / reports.length,
  nutritionCorrectness: sums.nutritionComparisons
    ? sums.nutritionCorrect / sums.nutritionComparisons
    : null,
  coldLatencyMs: reports[0]?.latencyMs || null,
  warmP95LatencyMs: percentile(warmLatencies, 0.95),
  peakProcessRssBytes: peakRssBytes,
  peakGpuMemoryMiB,
  additionalSystemMemoryBytes: Math.max(
    0,
    totalmem() - minimumFreeMemoryBytes - baselineSystemUsedBytes,
  ),
  humanCorrections: reports.reduce((summary, report) => {
    for (const correction of report.corrections) {
      const type = String(correction.type || "unspecified");
      summary.total += 1;
      summary.byType[type] = (summary.byType[type] || 0) + 1;
    }
    return summary;
  }, { total: 0, byType: {} }),
  targets: {
    detectionPrecision: 0.8,
    detectionRecall: 0.75,
    catalogueTop1Accuracy: 0.9,
    structuredJsonValidity: 1,
    nutritionCorrectness: 1,
    warmP95LatencyMs: 20_000,
    coldLatencyMs: 45_000,
    peakGpuMemoryMiB: 5632,
  },
};
const report = {
  dataset: manifest.dataset || "unnamed",
  generatedAt: new Date().toISOString(),
  provider: { id: provider.providerId, model: provider.modelId },
  aggregate,
  images: reports,
};

await mkdir(outputDirectory, { recursive: true });
await writeFile(
  join(outputDirectory, "report.json"),
  JSON.stringify(report, null, 2),
);
const escapedJson = JSON.stringify(report, null, 2)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");
const html = [
  "<!doctype html><meta charset=\"utf-8\"><title>Ayu Vision Lab evaluation</title>",
  "<style>body{font-family:system-ui;max-width:1100px;margin:40px auto;padding:0 20px;color:#18221d}pre{white-space:pre-wrap;background:#f4f6f4;padding:20px;border-radius:12px}</style>",
  "<h1>Ayu Vision Lab evaluation</h1>",
  "<p>No image bytes are included in this report.</p>",
  "<pre>" + escapedJson + "</pre>",
].join("");
await writeFile(join(outputDirectory, "report.html"), html);
process.stdout.write("Reports written to " + outputDirectory + "\n");
