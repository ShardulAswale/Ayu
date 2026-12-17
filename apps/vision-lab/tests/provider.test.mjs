import assert from "node:assert/strict";
import test from "node:test";
import { assertLoopbackUrl, loadConfig } from "../src/config.mjs";
import { BoundedSerialQueue } from "../src/queue.mjs";
import {
  OllamaQwenVisionProvider,
  QWEN_MODEL_ID,
} from "../src/providers/ollama-qwen.mjs";

test("Ollama provider retries invalid structured output once", async () => {
  const calls = [];
  const responses = [
    { message: { content: "not json" } },
    {
      message: {
        content: JSON.stringify({
          items: [
            {
              name: "dal",
              alternatives: ["lentil curry"],
              uncertainty: "medium",
              location: "top-left",
              visibleCountHint: null,
              injectedId: "must-be-discarded",
              calories: 999,
            },
          ],
        }),
      },
    },
  ];
  const provider = new OllamaQwenVisionProvider({
    url: "http://127.0.0.1:11434/api/chat",
    fetchImpl: async (_url, options) => {
      calls.push(JSON.parse(options.body));
      return {
        ok: true,
        async json() {
          return responses.shift();
        },
      };
    },
  });
  const observations = await provider.analyse({
    bytes: Buffer.from("image"),
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, QWEN_MODEL_ID);
  assert.equal(calls[0].think, false);
  assert.equal(calls[0].options.temperature, 0);
  assert.equal(calls[0].options.num_predict, 1600);
  assert.equal(calls[0].tools, undefined);
  assert.match(calls[0].messages[0].content, /each bowl, katori/i);
  assert.match(
    calls[0].messages[0].content,
    /Never use a count greater than one to combine visibly different curries/i,
  );
  assert.match(calls[0].messages[1].content, /one bowl or compartment at a time/i);
  assert.match(calls[1].messages[1].content, /different curry bowls as separate items/i);
  assert.notEqual(calls[0].messages[1].content, calls[1].messages[1].content);
  assert.deepEqual(observations, [
    {
      name: "dal",
      alternatives: ["lentil curry"],
      uncertainty: "medium",
      modelScore: null,
      location: "top-left",
      visibleCountHint: null,
    },
  ]);
});

test("serial queue permits one active and two waiting requests", async () => {
  const queue = new BoundedSerialQueue(2);
  let release;
  const blocker = new Promise((resolve) => {
    release = resolve;
  });
  const first = queue.run(() => blocker);
  const second = queue.run(async () => "second");
  const third = queue.run(async () => "third");
  assert.throws(
    () => queue.run(async () => "fourth"),
    (error) => error.status === 429 && error.code === "inference_queue_full",
  );
  release("first");
  assert.deepEqual(await Promise.all([first, second, third]), [
    "first",
    "second",
    "third",
  ]);
});

test("invalid model output fails closed after exactly one retry", async () => {
  let calls = 0;
  const provider = new OllamaQwenVisionProvider({
    url: "http://127.0.0.1:11434/api/chat",
    fetchImpl: async () => {
      calls += 1;
      return {
        ok: true,
        async json() {
          return { message: { content: "{\"items\":\"wrong\"}" } };
        },
      };
    },
  });
  await assert.rejects(
    () => provider.analyse({ bytes: Buffer.from("image") }),
    (error) =>
      error.status === 502 && error.code === "invalid_provider_response",
  );
  assert.equal(calls, 2);
});

test("configuration refuses public binds and non-loopback Ollama URLs", () => {
  assert.throws(
    () => loadConfig({ VISION_LAB_HOST: "0.0.0.0" }),
    /must be 127\.0\.0\.1/,
  );
  assert.throws(
    () => assertLoopbackUrl("https://example.com/api/chat"),
    /loopback/,
  );
  assert.equal(
    assertLoopbackUrl("http://localhost:11434/api/chat"),
    "http://localhost:11434/api/chat",
  );
});

test("optional model fields normalize to the canonical observation schema", async () => {
  const provider = new OllamaQwenVisionProvider({
    url: "http://127.0.0.1:11434/api/chat",
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {
          message: {
            content: JSON.stringify({
              items: [
                {
                  name: "rice",
                  alternatives: null,
                  uncertainty: "high confidence",
                  location: "center",
                  visibleCountHint: "2",
                  modelScore: "not-calibrated",
                  recordId: "fabricated",
                  calories: 999,
                },
              ],
            }),
          },
        };
      },
    }),
  });
  assert.deepEqual(await provider.analyse({ bytes: Buffer.from("image") }), [
    {
      name: "rice",
      alternatives: [],
      uncertainty: "low",
      modelScore: null,
      location: "centre",
      visibleCountHint: 2,
    },
  ]);
});

test("provider accepts JSON fenced by model formatting", async () => {
  const provider = new OllamaQwenVisionProvider({
    url: "http://127.0.0.1:11434/api/chat",
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {
          message: {
            content:
              "~~~json\n{\"items\":[{\"name\":\"dal\",\"alternatives\":[],\"uncertainty\":\"low\"}]}\n~~~",
          },
          done_reason: "stop",
        };
      },
    }),
  });
  const items = await provider.analyse({ bytes: Buffer.from("image") });
  assert.equal(items[0].name, "dal");
});

test("provider reports truncation without exposing response content", async () => {
  const provider = new OllamaQwenVisionProvider({
    url: "http://127.0.0.1:11434/api/chat",
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {
          message: { content: "{\"items\":[{\"name\":\"private food\"" },
          done_reason: "length",
        };
      },
    }),
  });
  await assert.rejects(
    () => provider.analyse({ bytes: Buffer.from("image") }),
    (error) =>
      error.code === "invalid_provider_response" &&
      error.message.includes("truncated") &&
      !error.message.includes("private food"),
  );
});
