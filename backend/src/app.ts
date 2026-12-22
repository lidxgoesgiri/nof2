import { upkeepRoutes } from "./cron/upkeep.ts";
import { askRoutes } from "./home/asks.ts";
import { doorRoutes } from "./home/doors.ts";
import { letterRoutes } from "./home/letters.ts";
import { registryRoutes } from "./home/registries.ts";
import { termRoutes } from "./home/terms.ts";
import { modelProxy } from "./llm/proxy.ts";
import { healthRoutes } from "./platform/health.ts";
import { envelope, install, router } from "./platform/http.ts";
import { seatRoutes } from "./platform/seats.ts";
import type { Site } from "./platform/site.ts";
import { contactRoutes } from "./registry/contacts.ts";
import { deskRoutes } from "./registry/desk.ts";
import { policyRoutes } from "./registry/policy.ts";
import { questionRoutes } from "./registry/questions.ts";

/** Puts one site together. The same code serves a home or a registry, depending on the site. */
export const createApp = (site: Site) => {
  const app = router();
  install(app);
  app.use(envelope(site));
  const own = site.kind === "registry" ? [policyRoutes, questionRoutes, deskRoutes, contactRoutes] : [registryRoutes, askRoutes, termRoutes, doorRoutes, letterRoutes];
  for (const routes of [healthRoutes, seatRoutes, upkeepRoutes, ...own]) app.route("/api/v1", routes(site));
  app.route("/api/llm/v1", modelProxy(site));
  return app;
};
