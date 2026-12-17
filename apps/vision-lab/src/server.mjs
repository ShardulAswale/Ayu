import { createServer } from "node:http";
import { FixtureCatalogueProvider } from "./catalogue/fixture-provider.mjs";
import { MongoCatalogueProvider } from "./catalogue/mongo-provider.mjs";
import { createVisionLabApp } from "./app.mjs";
import { loadConfig } from "./config.mjs";
import { OllamaQwenVisionProvider } from "./providers/ollama-qwen.mjs";

const config = loadConfig();
const visionProvider = new OllamaQwenVisionProvider({
  url: config.ollamaUrl,
  timeoutMs: config.ollamaTimeoutMs,
});
const catalogueProvider =
  config.catalogueMode === "mongodb"
    ? new MongoCatalogueProvider({
        uri: config.mongoUri,
        database: config.mongoDatabase,
      })
    : await FixtureCatalogueProvider.create();

const logger = ({ method, pathname, status, durationMs }) => {
  process.stdout.write(
    method + " " + pathname + " " + status + " " + durationMs + "ms\n",
  );
};
const app = createVisionLabApp({
  visionProvider,
  catalogueProvider,
  logger,
});
const server = createServer(app);
server.requestTimeout = 65_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

server.listen(config.port, config.host, () => {
  process.stdout.write(
    "Ayu Vision Lab is available at http://" +
      config.host +
      ":" +
      config.port +
      "\n",
  );
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
