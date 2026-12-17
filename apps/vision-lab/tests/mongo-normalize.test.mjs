import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMongoRecord } from "../src/catalogue/normalize.mjs";

test("Mongo mapper reuses nutrient aliases and only explicit portion weights", () => {
  const record = normalizeMongoRecord(
    {
      _id: { toString: () => "actual-mongo-id" },
      name: "Rice",
      nutritionPer100g: {
        energyKcal: 130,
        proteinG: 2.7,
        carbohydrate: 28,
        totalFat: 0.3,
        fibre: 0.4,
      },
      portions: [
        { name: "2 bowls", unit: "bowls", amount: 2, gramWeight: 300 },
        { name: "handful", unit: "handful" },
      ],
    },
    "food",
  );
  assert.equal(record.id, "actual-mongo-id");
  assert.deepEqual(record.nutrients, {
    calories: 130,
    protein: 2.7,
    carbs: 28,
    fat: 0.3,
    fiber: 0.4,
  });
  assert.equal(record.portions.length, 1);
  assert.equal(record.portions[0].gramsPerUnit, 150);
});
