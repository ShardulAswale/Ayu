import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import sharp from "sharp";
import { createVisionLabApp } from "../src/app.mjs";
import { FixtureCatalogueProvider } from "../src/catalogue/fixture-provider.mjs";

async function startTestServer() {
  const catalogueProvider = await FixtureCatalogueProvider.create();
  const visionProvider = {
    providerId: "mock-local",
    modelId: "mock-multi-food",
    async analyse() {
      return [
        {
          name: "rice",
          alternatives: ["steamed rice"],
          uncertainty: "low",
          modelScore: null,
          location: "left",
          visibleCountHint: null,
          modelRecordId: "fabricated",
          calories: 999,
        },
        {
          name: "dal",
          alternatives: ["lentil curry"],
          uncertainty: "medium",
          modelScore: null,
          location: "right",
          visibleCountHint: null,
        },
      ];
    },
  };
  const server = createServer(
    createVisionLabApp({ visionProvider, catalogueProvider }),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    baseUrl: "http://127.0.0.1:" + address.port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("v2 recognition returns separate items with catalogue-owned IDs", async (context) => {
  const testServer = await startTestServer();
  context.after(testServer.close);
  const image = await sharp({
    create: {
      width: 80,
      height: 80,
      channels: 3,
      background: "#d8b468",
    },
  })
    .webp()
    .toBuffer();
  const response = await fetch(testServer.baseUrl + "/api/v2/recognise", {
    method: "POST",
    headers: { "content-type": "image/webp" },
    body: image,
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.version, "2.0");
  assert.equal(payload.items.length, 2);
  assert.notEqual(payload.items[0].observationId, payload.items[1].observationId);
  assert.equal(payload.items[0].modelRecordId, undefined);
  assert.equal(payload.items[0].calories, undefined);
  assert.equal(
    payload.items[0].catalogueMatches[0].recordId,
    "fixture-food-cooked-rice",
  );
  assert.equal(
    payload.items[1].catalogueMatches[0].recordId,
    "fixture-recipe-yellow-dal",
  );
});

test("nutrition API reloads records and preserves unknown coverage", async (context) => {
  const testServer = await startTestServer();
  context.after(testServer.close);
  const response = await fetch(
    testServer.baseUrl + "/api/v1/nutrition/calculate",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        items: [
          {
            clientItemId: "rice",
            source: "fixture",
            recordType: "food",
            recordId: "fixture-food-cooked-rice",
            portion: { unit: "grams", amount: 200 },
            nutrients: { calories: 9999 },
          },
          { clientItemId: "unknown" },
        ],
      }),
    },
  );
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.items[0].nutrients.calories, 260);
  assert.equal(payload.totals.calories.knownTotal, 260);
  assert.equal(payload.totals.calories.complete, false);
  assert.equal(payload.coverage.uncalculatedItemCount, 1);
});

test("recognition rejects non-WebP content and oversized media types", async (context) => {
  const testServer = await startTestServer();
  context.after(testServer.close);
  const response = await fetch(testServer.baseUrl + "/api/v2/recognise", {
    method: "POST",
    headers: { "content-type": "image/png" },
    body: Buffer.from("not an image"),
  });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error.code, "unsupported_media_type");
});
