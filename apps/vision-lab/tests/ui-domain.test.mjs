import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAlternative,
  buildNutritionRequest,
  exportTrialJson,
  removeItem,
} from "../public/ui-domain.mjs";

const original = {
  observationId: "obs-1",
  name: "dal?",
  alternatives: ["yellow dal"],
  selectedMatch: null,
  portion: { unit: "servings", amount: 1 },
};

test("correction and removal are pure UI-domain operations", () => {
  const corrected = applyAlternative([original], "obs-1", "yellow dal");
  assert.equal(corrected[0].name, "yellow dal");
  assert.equal(original.name, "dal?");
  assert.deepEqual(removeItem(corrected, "obs-1"), []);
});

test("nutrition request contains IDs and portions but no client nutrients", () => {
  const request = buildNutritionRequest(
    [
      {
        ...original,
        selectedMatch: {
          recordType: "recipe",
          recordId: "fixture-recipe-yellow-dal",
        },
        portion: {
          unit: "servings",
          amount: 2,
          portionOptionId: null,
          gramEquivalent: null,
        },
      },
      { ...original, observationId: "unknown", selectedMatch: null },
    ],
    "fixture",
  );
  assert.equal(request.items[0].recordId, "fixture-recipe-yellow-dal");
  assert.equal(request.items[0].nutrients, undefined);
  assert.deepEqual(request.items[1], { clientItemId: "unknown" });
});

test("evaluation export never includes image bytes", () => {
  const exported = exportTrialJson({
    recognition: {
      version: "2.0",
      provider: { id: "mock", model: "mock" },
      durationMs: 1,
      warnings: [],
      image: "secret-base64",
    },
    items: [original],
    nutrition: null,
    imageBlob: Buffer.from("secret"),
  });
  assert.equal(JSON.stringify(exported).includes("secret"), false);
});
