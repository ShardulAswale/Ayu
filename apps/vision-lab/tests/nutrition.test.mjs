import assert from "node:assert/strict";
import test from "node:test";
import { FixtureCatalogueProvider } from "../src/catalogue/fixture-provider.mjs";
import { calculateNutrition } from "../src/nutrition.mjs";

const provider = await FixtureCatalogueProvider.create();

test("nutrition uses reloaded food and recipe records at full precision", async () => {
  const result = await calculateNutrition(
    {
      items: [
        {
          clientItemId: "rice",
          source: "fixture",
          recordType: "food",
          recordId: "fixture-food-cooked-rice",
          portion: { unit: "grams", amount: 150 },
        },
        {
          clientItemId: "chapati",
          source: "fixture",
          recordType: "food",
          recordId: "fixture-food-chapati",
          portion: {
            unit: "pieces",
            amount: 2,
            portionOptionId: "chapati-piece-40g",
          },
        },
        {
          clientItemId: "dal",
          source: "fixture",
          recordType: "recipe",
          recordId: "fixture-recipe-yellow-dal",
          portion: { unit: "servings", amount: 1.5 },
        },
      ],
    },
    provider,
  );
  assert.equal(result.items[0].nutrients.calories, 195);
  assert.equal(result.items[1].portion.gramEquivalent, 80);
  assert.equal(result.items[1].nutrients.protein, 7.68);
  assert.equal(result.items[2].nutrients.calories, 270);
  assert.equal(result.totals.calories.knownTotal, 702.6);
  assert.equal(result.totals.calories.complete, true);
  assert.equal(result.coverage.ratio, 1);
});

test("unknown and missing nutrients reduce coverage instead of becoming zero", async () => {
  const result = await calculateNutrition(
    {
      items: [
        { clientItemId: "unknown" },
        {
          clientItemId: "sweet",
          source: "fixture",
          recordType: "food",
          recordId: "fixture-food-unknown-sweet",
          portion: { unit: "grams", amount: 50 },
        },
      ],
    },
    provider,
  );
  assert.equal(result.items[0].calculated, false);
  assert.equal(result.items[0].nutrients.calories, null);
  assert.equal(result.items[1].nutrients.protein, null);
  assert.equal(result.totals.calories.knownTotal, 175);
  assert.equal(result.totals.calories.missingItemCount, 1);
  assert.equal(result.totals.protein.missingItemCount, 2);
  assert.equal(result.coverage.ratio, 0.5);
});

test("client-supplied nutrients are ignored", async () => {
  const result = await calculateNutrition(
    {
      items: [
        {
          clientItemId: "rice",
          source: "fixture",
          recordType: "food",
          recordId: "fixture-food-cooked-rice",
          portion: { unit: "grams", amount: 100 },
          nutrients: { calories: 99999 },
        },
      ],
    },
    provider,
  );
  assert.equal(result.items[0].nutrients.calories, 130);
});

test("recipe grams require an explicit trusted servings conversion", async () => {
  const result = await calculateNutrition(
    {
      items: [
        {
          clientItemId: "dal-grams",
          source: "fixture",
          recordType: "recipe",
          recordId: "fixture-recipe-yellow-dal",
          portion: {
            unit: "grams",
            amount: 100,
            portionOptionId: "yellow-dal-grams",
          },
        },
      ],
    },
    provider,
  );
  assert.equal(result.items[0].nutrients.calories, 90);
  assert.equal(result.items[0].portion.gramEquivalent, 100);
});
