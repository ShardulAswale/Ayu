import { pathToFileURL } from "node:url";
import { assertLoopbackUrl } from "./config.mjs";
import {
  OllamaQwenVisionProvider,
  QWEN_MODEL_ID,
} from "./providers/ollama-qwen.mjs";

const LOCAL_API_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function boundedInteger(value, fallback, minimum, maximum, name) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

export function loadWorkerConfig(env = process.env) {
  const apiBase = new URL(env.AYU_WORKER_API_BASE || "http://127.0.0.1:3000/");
  if (
    (apiBase.protocol !== "https:" &&
      !(apiBase.protocol === "http:" && LOCAL_API_HOSTS.has(apiBase.hostname))) ||
    apiBase.username ||
    apiBase.password ||
    apiBase.search ||
    apiBase.hash
  ) {
    throw new Error("AYU_WORKER_API_BASE must be HTTPS, except for loopback development.");
  }
  const token = env.AYU_WORKER_TOKEN || "";
  if (!/^[a-zA-Z0-9_-]{1,64}\.[a-zA-Z0-9_-]{32,256}$/.test(token)) {
    throw new Error("AYU_WORKER_TOKEN must use workerId.secret format.");
  }
  return {
    apiBase,
    token,
    ollamaUrl: assertLoopbackUrl(
      env.VISION_LAB_OLLAMA_URL || "http://127.0.0.1:11434/api/chat",
    ),
    timeoutMs: boundedInteger(
      env.VISION_LAB_OLLAMA_TIMEOUT_MS,
      60000,
      1000,
      60000,
      "VISION_LAB_OLLAMA_TIMEOUT_MS",
    ),
    pollMs: boundedInteger(env.AYU_WORKER_POLL_MS, 5000, 1000, 60000, "AYU_WORKER_POLL_MS"),
  };
}

async function request(fetchImpl, config, path, init = {}) {
  const target = new URL(config.apiBase);
  target.pathname = `${target.pathname.replace(/\/$/, "")}/${String(path).replace(/^\//, "")}`;
  const response = await fetchImpl(target, {
    ...init,
    redirect: "error",
    headers: {
      authorization: `Bearer ${config.token}`,
      ...(init.headers || {}),
    },
  });
  if (!response.ok) {
    throw new Error(`Ayu worker API returned HTTP ${response.status}.`);
  }
  return response;
}

export async function runWorkerOnce({ config, provider, fetchImpl = globalThis.fetch }) {
  const claimResponse = await request(fetchImpl, config, "/internal/ai-jobs/claim", {
    method: "POST",
  });
  const claim = await claimResponse.json();
  if (!claim?.job) return { state: "idle" };
  if (claim.job.type !== "meal-recognition" || typeof claim.job.id !== "string") {
    throw new Error("Ayu returned an unsupported worker job.");
  }

  const inputResponse = await request(fetchImpl, config, claim.job.inputUrl, {
    method: "GET",
  });
  const contentType = inputResponse.headers.get("content-type")?.split(";", 1)[0];
  if (contentType !== "image/webp") throw new Error("Ayu returned an invalid worker image type.");
  const bytes = Buffer.from(await inputResponse.arrayBuffer());
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) {
    throw new Error("Ayu returned an invalid worker image size.");
  }

  const observations = await provider.analyse({ bytes, mimeType: "image/webp" });
  await request(fetchImpl, config, `/internal/ai-jobs/${claim.job.id}/result`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: provider.modelId, observations }),
  });
  return { state: "completed" };
}

export async function runWorker({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const config = loadWorkerConfig(env);
  const provider = new OllamaQwenVisionProvider({
    url: config.ollamaUrl,
    timeoutMs: config.timeoutMs,
    fetchImpl,
  });
  process.stdout.write(`Ayu local vision worker ready (${QWEN_MODEL_ID}).\n`);
  for (;;) {
    try {
      const result = await runWorkerOnce({ config, provider, fetchImpl });
      if (result.state === "completed") process.stdout.write("Completed one recognition job.\n");
    } catch (error) {
      // Do not print images, model output, credentials, job IDs, or patient data.
      process.stderr.write(`Worker cycle failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    }
    await new Promise(resolve => setTimeout(resolve, config.pollMs));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  await runWorker();
}
