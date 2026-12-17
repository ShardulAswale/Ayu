import { publicRecord } from "./catalogue/normalize.mjs";

const SYNONYMS = new Map([
  ["roti", "chapati"],
  ["phulka", "chapati"],
  ["dahi", "curd yoghurt"],
  ["yogurt", "curd yoghurt"],
  ["yoghurt", "curd yoghurt"],
  ["sabji", "vegetable curry"],
  ["sabzi", "vegetable curry"],
  ["daal", "dal"],
  ["lentils", "dal"],
  ["chawal", "rice"],
  ["raita", "curd yoghurt"],
]);

const COMPLEX_WORDS = new Set([
  "curry",
  "masala",
  "sabzi",
  "sabji",
  "gravy",
  "biryani",
  "dal",
  "poha",
  "upma",
]);
const SIMPLE_WORDS = new Set(["rice", "curd", "yoghurt", "salad", "chapati"]);

export function normalizeFoodName(value) {
  const basic = String(value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SYNONYMS.get(basic) || basic;
}

function tokens(value) {
  return new Set(normalizeFoodName(value).split(" ").filter(Boolean));
}

function tokenDice(left, right) {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return (2 * intersection) / (a.size + b.size);
}

function editSimilarity(left, right) {
  const a = normalizeFoodName(left);
  const b = normalizeFoodName(right);
  if (!a.length || !b.length) return 0;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

function typePreference(query, recordType) {
  const queryTokens = tokens(query);
  const isComplex = [...queryTokens].some((token) => COMPLEX_WORDS.has(token));
  const isSimple = [...queryTokens].some((token) => SIMPLE_WORDS.has(token));
  if (isComplex && recordType === "recipe") return 0.005;
  if (isSimple && recordType === "food") return 0.005;
  return 0;
}

function compareName(query, record) {
  const normalizedQuery = normalizeFoodName(query);
  const normalizedName = normalizeFoodName(record.name);
  if (normalizedQuery === normalizedName) {
    return { score: 1, reason: "name-exact" };
  }
  if (
    (record.aliases || []).some(
      (alias) => normalizeFoodName(alias) === normalizedQuery,
    )
  ) {
    return { score: 0.98, reason: "alias-exact" };
  }
  const candidates = [record.name, ...(record.aliases || [])];
  const tokenScore = Math.max(...candidates.map((name) => tokenDice(query, name)));
  const editScore = Math.max(...candidates.map((name) => editSimilarity(query, name)));
  if (tokenScore >= editScore && tokenScore > 0) {
    return { score: Math.min(0.84, tokenScore * 0.84), reason: "token-overlap" };
  }
  return { score: Math.min(0.82, editScore * 0.82), reason: "edit-similarity" };
}

function bestForRecord(observation, record) {
  const queries = [observation.name, ...(observation.alternatives || [])];
  return queries
    .map((query, index) => {
      const comparison = compareName(query, record);
      return {
        ...comparison,
        score: Math.min(
          1,
          Math.max(
            0,
            comparison.score -
              (index === 0 ? 0 : 0.07) +
              typePreference(query, record.recordType),
          ),
        ),
      };
    })
    .sort((a, b) => b.score - a.score)[0];
}

export async function matchObservation(observation, provider, limit = 5) {
  const records = await provider.candidates();
  const ranked = records
    .map((record) => ({ record, ...bestForRecord(observation, record) }))
    .filter((entry) => entry.score >= 0.25)
    .sort(
      (left, right) =>
        right.score - left.score || left.record.name.localeCompare(right.record.name),
    )
    .slice(0, limit);
  const margin =
    ranked.length > 1 ? ranked[0].score - ranked[1].score : ranked[0]?.score || 0;
  const recommendation =
    ranked.length > 0 && ranked[0].score >= 0.85 && margin >= 0.1
      ? ranked[0].record.id
      : null;
  return ranked.map((entry) => ({
    ...publicRecord(entry.record),
    matchScore: Number(entry.score.toFixed(4)),
    matchReason: entry.reason,
    recommended: entry.record.id === recommendation,
  }));
}

export async function searchCatalogue(provider, query, limit = 10) {
  const records = await provider.search(query, Math.min(Math.max(limit, 1), 20));
  return records.map(publicRecord);
}
