import { HttpError } from "./errors.mjs";

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

function integerEnv(value, fallback, minimum, maximum) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error("Environment value must be an integer between " + minimum + " and " + maximum + ".");
  }
  return parsed;
}

export function assertLoopbackUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("The Ollama URL is invalid.");
  }
  if (
    url.protocol !== "http:" ||
    !LOOPBACK_NAMES.has(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Ollama must use an uncredentialed loopback HTTP URL.");
  }
  return url.toString();
}

export function loadConfig(env = process.env) {
  const host = env.VISION_LAB_HOST || "127.0.0.1";
  if (host !== "127.0.0.1") {
    throw new Error("VISION_LAB_HOST must be 127.0.0.1.");
  }
  const catalogueMode = env.VISION_LAB_CATALOGUE_MODE || "fixture";
  if (!["fixture", "mongodb"].includes(catalogueMode)) {
    throw new Error("VISION_LAB_CATALOGUE_MODE must be fixture or mongodb.");
  }
  if (catalogueMode === "mongodb" && !env.VISION_LAB_MONGODB_URI) {
    throw new Error("MongoDB mode requires VISION_LAB_MONGODB_URI.");
  }
  return {
    host,
    port: integerEnv(env.VISION_LAB_PORT, 8788, 1, 65535),
    ollamaUrl: assertLoopbackUrl(
      env.VISION_LAB_OLLAMA_URL || "http://127.0.0.1:11434/api/chat",
    ),
    ollamaTimeoutMs: integerEnv(
      env.VISION_LAB_OLLAMA_TIMEOUT_MS,
      30000,
      1000,
      60000,
    ),
    catalogueMode,
    mongoUri: env.VISION_LAB_MONGODB_URI || null,
    mongoDatabase: env.VISION_LAB_MONGODB_DATABASE || "Ayu",
  };
}

export function ensureCatalogueSource(requested, active) {
  if (requested !== active) {
    throw new HttpError(
      400,
      "catalogue_source_mismatch",
      "The selected record does not belong to the active catalogue.",
    );
  }
}
