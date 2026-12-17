import assert from "node:assert/strict";
import test from "node:test";
import { FixtureCatalogueProvider } from "../src/catalogue/fixture-provider.mjs";
import {
  matchObservation,
  normalizeFoodName,
  searchCatalogue,
} from "../src/matching.mjs";

const provider = await FixtureCatalogueProvider.create();

test("normalisation applies controlled Indian food synonyms", () => {
  assert.equal(normalizeFoodName("  Roti! "), "chapati");
  assert.equal(normalizeFoodName("Sabzi"), "vegetable curry");
  assert.equal(normalizeFoodName("Daal"), "dal");
});

test("matching returns only provider-owned IDs and an exact recommendation", async () => {
  const matches = await matchObservation(
    {
      name: "roti",
      alternatives: ["Indian flatbread"],
    },
    provider,
  );
  assert.equal(matches[0].recordId, "fixture-food-chapati");
  assert.equal(matches[0].source, "fixture");
  assert.equal(matches[0].recordType, "food");
  assert.equal(matches[0].recommended, true);
  assert.ok(
    await provider.get(matches[0].recordType, matches[0].recordId),
    "returned ID exists in the catalogue provider",
  );
});

test("manual catalogue search returns real fixture records", async () => {
  const records = await searchCatalogue(provider, "paneer", 5);
  assert.equal(records[0].recordId, "fixture-recipe-paneer-curry");
});
