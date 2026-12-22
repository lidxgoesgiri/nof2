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
import { scriptedModel } from "./lib/scripted-model.ts";

const { LLM_API_KEY, LLM_BASE_URL } = process.env, SCRIPTED = 4100;
if (!LLM_API_KEY) serve({ fetch: scriptedModel, hostname: "localhost", port: SCRIPTED }, () => console.log("No LLM_API_KEY in .env: a script answers instead of a model."));
const model = LLM_API_KEY ? { LLM_API_KEY, LLM_BASE_URL } : { LLM_API_KEY: "local", LLM_BASE_URL: `http://localhost:${SCRIPTED}/v1` };

const folder = (id: string) => fileURLToPath(new URL(`../../frontend/dist/${id}`, import.meta.url));
await Promise.all(SITE_IDS.map(id => build(id, "local", folder(id))));
for (const id of SITE_IDS) {
  const site = createSite(loadConfig({ SITE_ID: id, DATABASE_URL: localDatabase(id).url, ...model })), { hostname, port } = new URL(site.origin), app = createApp(site), pages = pagesIn(folder(id));
  serve({ fetch: (request, env) => new URL(request.url).pathname.startsWith("/api/") ? app.fetch(request, env) : pages(request), hostname, port: Number(port) }, () => console.log(`${DIRECTORY.sites[id].name.padEnd(20)} ${site.origin}`));
}
