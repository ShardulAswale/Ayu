import { HttpError } from "./errors.mjs";

export const LOCATIONS = [
  "top-left",
  "top",
  "top-right",
  "left",
  "centre",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
];

export const PROVIDER_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "alternatives", "uncertainty"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          alternatives: {
            type: "array",
            maxItems: 3,
            items: { type: "string", minLength: 1, maxLength: 100 },
          },
          uncertainty: { enum: ["low", "medium", "high"] },
          modelScore: { type: ["number", "null"], minimum: 0, maximum: 1 },
          location: { type: ["string", "null"], enum: [...LOCATIONS, null] },
          visibleCountHint: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 20,
          },
        },
      },
    },
  },
};

function cleanName(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  return cleaned && cleaned.length <= 100 ? cleaned : null;
}

function normalizeUncertainty(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (["low", "medium", "high"].includes(normalized)) return normalized;
  if (normalized.includes("confidence") || normalized.includes("confident")) {
    if (normalized.includes("high") || normalized.includes("very")) return "low";
    if (normalized.includes("medium") || normalized.includes("moderate")) {
      return "medium";
    }
    return "high";
  }
  if (normalized.includes("low")) return "low";
  if (normalized.includes("medium") || normalized.includes("moderate")) {
    return "medium";
  }
  return "high";
}

function normalizeLocation(value) {
  if (value === null || value === undefined || value === "") return null;
  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/\bcenter\b/g, "centre")
    .replace(/\bmiddle\b/g, "centre")
    .replace(/\bupper\b/g, "top")
    .replace(/\blower\b/g, "bottom")
    .replace(/[\s_]+/g, "-");
  return LOCATIONS.includes(normalized) ? normalized : null;
}

export function validateProviderPayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.items)) {
    throw new Error("Provider response must contain an items array.");
  }
  if (payload.items.length > 20) {
    throw new Error("Provider response contains too many items.");
  }
  return payload.items.map((item) => {
    const name = cleanName(item?.name);
    if (!name) throw new Error("Each provider item needs a valid name.");
    const rawAlternatives = Array.isArray(item.alternatives)
      ? item.alternatives
      : item.alternatives === null || item.alternatives === undefined
        ? []
        : [item.alternatives];
    const alternatives = [
      ...new Set(rawAlternatives.map(cleanName).filter(Boolean)),
    ]
      .filter((alternative) => alternative.toLowerCase() !== name.toLowerCase())
      .slice(0, 3);
    const uncertainty = normalizeUncertainty(item.uncertainty);
    const rawModelScore =
      item.modelScore === null || item.modelScore === undefined
        ? null
        : Number(item.modelScore);
    const modelScore =
      rawModelScore !== null &&
      Number.isFinite(rawModelScore) &&
      rawModelScore >= 0 &&
      rawModelScore <= 1
        ? rawModelScore
        : null;
    const location = normalizeLocation(item.location);
    const rawVisibleCount =
      item.visibleCountHint === null || item.visibleCountHint === undefined
        ? null
        : Number(item.visibleCountHint);
    const visibleCountHint =
      Number.isInteger(rawVisibleCount) &&
      rawVisibleCount >= 1 &&
      rawVisibleCount <= 20
        ? rawVisibleCount
        : null;
    return {
      name,
      alternatives,
      uncertainty,
      modelScore,
      location,
      visibleCountHint,
    };
  });
}

export function parseJsonBody(buffer, maximumBytes = 128 * 1024) {
  if (buffer.length > maximumBytes) {
    throw new HttpError(413, "request_too_large", "The JSON request is too large.");
  }
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "The request body is not valid JSON.");
  }
}
