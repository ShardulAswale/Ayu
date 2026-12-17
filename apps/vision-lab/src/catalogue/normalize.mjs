const NUTRIENT_ALIASES = {
  calories: ["caloriesKcal", "energyKcal", "calories", "kcal", "energy_kcal"],
  protein: ["protein", "proteinG", "protein_g"],
  carbs: [
    "carbsG",
    "carbohydrateG",
    "carbohydratesG",
    "carbs",
    "carbohydrates",
    "carbohydrate",
    "carbs_g"
  ],
  fat: ["fatG", "totalFatG", "fat", "totalFat", "fat_g"],
  fiber: [
    "fiberG",
    "fibreG",
    "fiber",
    "fibre",
    "dietaryFiberG",
    "fiber_g",
    "fibre_g"
  ],
};

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function firstNumber(source, aliases) {
  if (!source || typeof source !== "object") return null;
  for (const alias of aliases) {
    const value = finiteNumber(source[alias]);
    if (value !== null) return value;
  }
  return null;
}

export function normalizeNutrients(source) {
  return Object.fromEntries(
    Object.entries(NUTRIENT_ALIASES).map(([key, aliases]) => [
      key,
      firstNumber(source, aliases),
    ]),
  );
}

function strings(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry) => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizePortion(portion, index, recordType) {
  if (!portion || typeof portion !== "object") return null;
  const rawUnit = String(
    portion.unit || portion.measure || portion.name || portion.label || "",
  ).toLowerCase();
  const unit = rawUnit.includes("piece")
    ? "pieces"
    : rawUnit.includes("bowl")
      ? "bowls"
      : rawUnit.includes("serv")
        ? "servings"
        : rawUnit.includes("gram") || rawUnit === "g"
          ? "grams"
        : null;
  if (!unit) return null;
  const amount = finiteNumber(portion.amount) || 1;
  const rawGrams =
    finiteNumber(portion.grams) ?? finiteNumber(portion.gramWeight);
  const gramsPerUnit = rawGrams === null ? null : rawGrams / amount;
  const servingsPerUnit =
    recordType === "recipe"
      ? finiteNumber(portion.servingsPerUnit) ??
        (unit === "servings" ? 1 : null)
      : null;
  if (gramsPerUnit === null && servingsPerUnit === null && unit !== "servings") {
    return null;
  }
  return {
    id: String(portion.id || portion._id || "portion-" + index),
    unit,
    label: String(portion.label || portion.name || rawUnit || unit),
    gramsPerUnit,
    servingsPerUnit,
  };
}

export function normalizeMongoRecord(document, recordType, source = "mongodb") {
  const id = document?._id?.toString();
  const name = String(document?.name || document?.title || "").trim();
  if (!id || !name) return null;
  const primaryNutrition =
    recordType === "food"
      ? normalizeNutrients(document.nutritionPer100g || document.nutrition || {})
      : normalizeNutrients(document.nutritionPerServing || document.nutrition || {});
  const legacyNutrition = normalizeNutrients(document);
  return {
    id,
    source,
    recordType,
    name,
    aliases: [
      ...new Set([
        ...strings(document.aliases),
        ...strings(document.synonyms),
        ...strings(document.alternateNames),
      ]),
    ],
    nutritionBasis: recordType === "food" ? "per100g" : "perServing",
    nutrients: Object.fromEntries(
      Object.keys(NUTRIENT_ALIASES).map((nutrient) => [
        nutrient,
        primaryNutrition[nutrient] ?? legacyNutrition[nutrient],
      ]),
    ),
    portions: (Array.isArray(document.portions) ? document.portions : [])
      .map((portion, index) => normalizePortion(portion, index, recordType))
      .filter(Boolean),
  };
}

export function publicRecord(record) {
  return {
    source: record.source,
    recordType: record.recordType,
    recordId: record.id,
    name: record.name,
    nutritionBasis: record.nutritionBasis,
    portionOptions: record.portions,
  };
}
