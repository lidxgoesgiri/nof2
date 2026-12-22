import { createApp } from "./app.ts";
import { loadConfig } from "./platform/config.ts";
import { createSite } from "./platform/site.ts";

// SITE_ID decides which of the eight sites this deployment is.
export default createApp(createSite(loadConfig(process.env)));
