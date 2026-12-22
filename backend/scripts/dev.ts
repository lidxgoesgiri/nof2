// Runs all eight sites on this computer, each at its own address with its own database.
import { serve } from "@hono/node-server";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/platform/config.ts";
import { DIRECTORY, SITE_IDS } from "../src/platform/directory.ts";
import { createSite } from "../src/platform/site.ts";
import { localDatabase } from "./lib/local.ts";

for (const id of SITE_IDS) {
  const site = createSite(loadConfig({ SITE_ID: id, DATABASE_URL: localDatabase(id).url })), { hostname, port } = new URL(site.origin);
  serve({ fetch: createApp(site).fetch, hostname, port: Number(port) }, () => console.log(`${DIRECTORY.sites[id].name.padEnd(20)} ${site.origin}`));
}
