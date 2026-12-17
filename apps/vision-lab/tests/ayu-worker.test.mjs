import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkerConfig, runWorkerOnce } from "../src/ayu-worker.mjs";

const config = loadWorkerConfig({
  AYU_WORKER_API_BASE: "https://app.example.test/api/",
  AYU_WORKER_TOKEN: `rtx2060.${"a".repeat(32)}`,
});

test("worker configuration requires HTTPS except for loopback", () => {
  assert.throws(() => loadWorkerConfig({
    AYU_WORKER_API_BASE: "http://api.example.test/",
    AYU_WORKER_TOKEN: `worker.${"a".repeat(32)}`,
  }), /must be HTTPS/);
  assert.doesNotThrow(() => loadWorkerConfig({
    AYU_WORKER_API_BASE: "http://127.0.0.1:3000/",
    AYU_WORKER_TOKEN: `worker.${"a".repeat(32)}`,
  }));
});

test("worker pulls only image bytes and posts provider observations", async () => {
  const calls = [];
  const provider = {
    modelId: "qwen3-vl:4b-instruct-q4_K_M",
    async analyse(image) {
      assert.equal(image.mimeType, "image/webp");
      assert.deepEqual(image.bytes, Buffer.from("sanitised-webp"));
      return [{ name: "dal", alternatives: [], uncertainty: "medium", location: "top-left" }];
    },
  };
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/claim")) {
      return Response.json({ job: { id: "job-1", type: "meal-recognition", inputUrl: "/internal/ai-jobs/job-1/input" } });
    }
    if (String(url).endsWith("/input")) {
      return new Response(Buffer.from("sanitised-webp"), { headers: { "content-type": "image/webp" } });
    }
    return Response.json({ ok: true });
  };

  assert.deepEqual(await runWorkerOnce({ config, provider, fetchImpl }), { state: "completed" });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url.startsWith("https://app.example.test/api/internal/")));
  assert.ok(calls.every(call => call.init.headers.authorization.startsWith("Bearer rtx2060.")));
  const submitted = JSON.parse(calls[2].init.body);
  assert.equal(submitted.model, provider.modelId);
  assert.equal(submitted.observations[0].name, "dal");
  assert.equal(JSON.stringify(submitted).includes("sanitised-webp"), false);
});

test("idle worker does not request image data", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return Response.json({ job: null });
  };
  assert.deepEqual(await runWorkerOnce({ config, provider: {}, fetchImpl }), { state: "idle" });
  assert.equal(calls, 1);
});
