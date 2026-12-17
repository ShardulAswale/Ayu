import { ensureCatalogueSource } from "./config.mjs";
import { HttpError } from "./errors.mjs";

const NUTRIENTS = ["calories", "protein", "carbs", "fat", "fiber"];
const UNITS = new Set(["grams", "pieces", "bowls", "servings"]);

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function emptyNutrients() {
  return Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient, null]));
}

function resolvePortion(record, portion) {
  const amount = positiveNumber(portion?.amount);
  const unit = portion?.unit;
  if (!amount || !UNITS.has(unit)) {
    throw new HttpError(
      400,
      "invalid_portion",
      "Each portion needs a positive amount and a supported unit.",
    );
  }
  const option = portion.portionOptionId
    ? record.portions.find((candidate) => candidate.id === portion.portionOptionId)
    : null;
  if (portion.portionOptionId && (!option || option.unit !== unit)) {
    throw new HttpError(
      400,
      "invalid_portion_option",
      "The selected portion is not available for this catalogue record.",
    );
  }
  const manualGrams = positiveNumber(portion.gramEquivalent);
  if (record.recordType === "food") {
    if (
      unit !== "grams" &&
      !option &&
      !["pieces", "bowls"].includes(unit)
    ) {
      throw new HttpError(
        400,
        "unsupported_food_portion",
        "This food does not support the selected portion unit.",
      );
    }
    const grams =
      unit === "grams"
        ? amount
        : option?.gramsPerUnit
          ? amount * option.gramsPerUnit
          : ["pieces", "bowls"].includes(unit)
            ? manualGrams
            : null;
    return {
      amount,
      unit,
      portionOptionId: option?.id || null,
      gramEquivalent: grams || null,
      multiplier: grams ? grams / 100 : null,
    };
  }
  if (unit === "servings") {
    return {
      amount,
      unit,
      portionOptionId: option?.id || null,
      gramEquivalent: option?.gramsPerUnit
        ? amount * option.gramsPerUnit
        : null,
      multiplier: amount,
    };
  }
  const servingsPerUnit = option?.servingsPerUnit;
  return {
    amount,
    unit,
    portionOptionId: option?.id || null,
    gramEquivalent:
      option?.gramsPerUnit ? amount * option.gramsPerUnit : manualGrams,
    multiplier: servingsPerUnit ? amount * servingsPerUnit : null,
  };
}

function multiplyNutrients(nutrients, multiplier) {
  if (multiplier === null) return emptyNutrients();
  return Object.fromEntries(
    NUTRIENTS.map((nutrient) => [
      nutrient,
      nutrients[nutrient] === null || nutrients[nutrient] === undefined
        ? null
        : nutrients[nutrient] * multiplier,
    ]),
  );
}

export async function calculateNutrition(payload, provider) {
  if (!payload || !Array.isArray(payload.items) || payload.items.length > 30) {
    throw new HttpError(
      400,
      "invalid_nutrition_request",
      "A nutrition request must contain no more than 30 items.",
    );
  }
  const results = [];
  for (let index = 0; index < payload.items.length; index += 1) {
    const item = payload.items[index] || {};
    const clientItemId = String(item.clientItemId || "item-" + index);
    if (!item.recordId) {
      results.push({
        clientItemId,
        record: null,
        portion: null,
        nutrients: emptyNutrients(),
        calculated: false,
        reason: "unmatched",
      });
      continue;
    }
    ensureCatalogueSource(item.source, provider.source);
    if (!["food", "recipe"].includes(item.recordType)) {
      throw new HttpError(400, "invalid_record_type", "Record type is invalid.");
    }
    const record = await provider.get(item.recordType, String(item.recordId));
    if (!record) {
      throw new HttpError(
        400,
        "catalogue_record_not_found",
        "A selected catalogue record no longer exists.",
      );
    }
    const normalizedPortion = resolvePortion(record, item.portion);
    const nutrients = multiplyNutrients(record.nutrients, normalizedPortion.multiplier);
    results.push({
      clientItemId,
      record: {
        source: provider.source,
        recordType: record.recordType,
        recordId: record.id,
        name: record.name,
      },
      portion: {
        amount: normalizedPortion.amount,
        unit: normalizedPortion.unit,
        portionOptionId: normalizedPortion.portionOptionId,
        gramEquivalent: normalizedPortion.gramEquivalent,
      },
      nutrients,
      calculated: normalizedPortion.multiplier !== null,
      reason:
        normalizedPortion.multiplier === null
          ? "missing_trusted_conversion"
          : null,
    });
  }

  const totals = {};
  for (const nutrient of NUTRIENTS) {
    const known = results
      .map((result) => result.nutrients[nutrient])
      .filter((value) => value !== null);
    totals[nutrient] = {
      knownTotal: known.reduce((sum, value) => sum + value, 0),
      complete: known.length === results.length,
      missingItemCount: results.length - known.length,
    };
  }
  const calculatedItems = results.filter((result) => result.calculated).length;
  return {
    items: results,
    totals,
    coverage: {
      itemCount: results.length,
      calculatedItemCount: calculatedItems,
      uncalculatedItemCount: results.length - calculatedItems,
      ratio: results.length ? calculatedItems / results.length : 1,
    },
  };
}
