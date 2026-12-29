// Runs all eight sites on this computer, each at its own address with its own pages and its own database.
import { serve } from "@hono/node-server";
import { fileURLToPath } from "node:url";
import { build } from "../../agents/build.mjs";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/platform/config.ts";
import { DIRECTORY, SITE_IDS } from "../src/platform/directory.ts";
import { createSite } from "../src/platform/site.ts";
import { localDatabase } from "./lib/local.ts";
import { pagesIn } from "./lib/pages.ts";

const { LLM_API_KEY, LLM_BASE_URL, LLM_MODEL } = process.env;
if (!LLM_API_KEY) console.log("No LLM_API_KEY in .env: a script answers instead of a model.");

const folder = (id: string) => fileURLToPath(new URL(`../../frontend/dist/${id}`, import.meta.url));
const configs = SITE_IDS.map(id => loadConfig({ SITE_ID: id, DATABASE_URL: localDatabase(id).url, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL }));
await Promise.all(configs.map(({ siteId, model }) => build(siteId, "local", folder(siteId), model.apiKey && new URL(model.baseUrl).hostname)));
for (const config of configs) {
  const id = config.siteId, site = createSite(config), { hostname, port } = new URL(site.origin), app = createApp(site), pages = pagesIn(folder(id));
  serve({ fetch: (request, env) => new URL(request.url).pathname.startsWith("/api/") ? app.fetch(request, env) : pages(request), hostname, port: Number(port) }, () => console.log(`${DIRECTORY.sites[id].name.padEnd(20)} ${site.origin}`));
}
