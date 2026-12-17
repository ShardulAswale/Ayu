import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { errorResponse, HttpError } from "./errors.mjs";
import { sanitiseWebp, MAX_INPUT_BYTES } from "./image.mjs";
import { matchObservation, searchCatalogue } from "./matching.mjs";
import { calculateNutrition } from "./nutrition.mjs";
import { parseJsonBody, validateProviderPayload } from "./schema.mjs";

const PUBLIC_ROOT = new URL("../public/", import.meta.url);
const STATIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app.js", "app.js"],
  ["/styles.css", "styles.css"],
  ["/ui-domain.mjs", "ui-domain.mjs"],
]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

async function readBody(request, maximumBytes) {
  const contentLength = Number(request.headers["content-length"] || 0);
  if (contentLength > maximumBytes) {
    throw new HttpError(413, "request_too_large", "The request body is too large.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maximumBytes) {
      throw new HttpError(413, "request_too_large", "The request body is too large.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function securityHeaders(contentType) {
  return {
    "content-type": contentType,
    "cache-control": "no-store",
    "content-security-policy":
      "default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  };
}

function sendJson(response, status, body) {
  const bytes = Buffer.from(JSON.stringify(body));
  response.writeHead(status, {
    ...securityHeaders("application/json; charset=utf-8"),
    "content-length": bytes.length,
  });
  response.end(bytes);
}

async function sendStatic(response, pathname) {
  const filename = STATIC_FILES.get(pathname);
  if (!filename) return false;
  const bytes = await readFile(new URL(filename, PUBLIC_ROOT));
  const type = MIME_TYPES[extname(filename)] || "application/octet-stream";
  response.writeHead(200, {
    ...securityHeaders(type),
    "content-length": bytes.length,
  });
  response.end(bytes);
  return true;
}

export function createVisionLabApp({ visionProvider, catalogueProvider, logger }) {
  if (!visionProvider || !catalogueProvider) {
    throw new Error("Vision and catalogue providers are required.");
  }
  return async function handle(request, response) {
    const startedAt = performance.now();
    let status = 500;
    let pathname = "/";
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      pathname = url.pathname;
      if (request.method === "GET" && pathname === "/health") {
        status = 200;
        sendJson(response, status, {
          ok: true,
          provider: {
            id: visionProvider.providerId,
            model: visionProvider.modelId,
          },
          catalogue: catalogueProvider.source,
        });
        return;
      }
      if (request.method === "POST" && pathname === "/api/v2/recognise") {
        if (
          String(request.headers["content-type"] || "")
            .split(";")[0]
            .trim()
            .toLowerCase() !== "image/webp"
        ) {
          throw new HttpError(
            415,
            "unsupported_media_type",
            "Use Content-Type: image/webp.",
          );
        }
        const image = await sanitiseWebp(
          await readBody(request, MAX_INPUT_BYTES),
        );
        const inferenceStartedAt = performance.now();
        const observations = validateProviderPayload({
          items: await visionProvider.analyse(image),
        });
        const items = await Promise.all(
          observations.map(async (observation) => ({
            observationId: randomUUID(),
            ...observation,
            catalogueMatches: await matchObservation(
              observation,
              catalogueProvider,
            ),
          })),
        );
        status = 200;
        sendJson(response, status, {
          version: "2.0",
          provider: {
            id: visionProvider.providerId,
            model: visionProvider.modelId,
          },
          durationMs: Math.round(performance.now() - inferenceStartedAt),
          items,
          warnings: [],
        });
        return;
      }
      if (
        request.method === "GET" &&
        pathname === "/api/v1/catalogue/search"
      ) {
        const query = url.searchParams.get("q") || "";
        const limit = Number.parseInt(url.searchParams.get("limit") || "10", 10);
        status = 200;
        sendJson(response, status, {
          source: catalogueProvider.source,
          records: await searchCatalogue(
            catalogueProvider,
            query,
            Number.isFinite(limit) ? limit : 10,
          ),
        });
        return;
      }
      if (
        request.method === "POST" &&
        pathname === "/api/v1/nutrition/calculate"
      ) {
        const contentType = String(request.headers["content-type"] || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (contentType !== "application/json") {
          throw new HttpError(
            415,
            "unsupported_media_type",
            "Use Content-Type: application/json.",
          );
        }
        const payload = parseJsonBody(await readBody(request, 128 * 1024));
        status = 200;
        sendJson(
          response,
          status,
          await calculateNutrition(payload, catalogueProvider),
        );
        return;
      }
      if (request.method === "GET" && (await sendStatic(response, pathname))) {
        status = 200;
        return;
      }
      throw new HttpError(404, "not_found", "The requested resource was not found.");
    } catch (error) {
      const result = errorResponse(error);
      status = result.status;
      sendJson(response, status, result.body);
    } finally {
      logger?.({
        method: request.method,
        pathname,
        status,
        durationMs: Math.round(performance.now() - startedAt),
      });
    }
  };
}

export const publicDirectory = fileURLToPath(PUBLIC_ROOT);
