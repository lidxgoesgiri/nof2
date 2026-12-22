import { upkeepRoutes } from "./cron/upkeep.ts";
import { modelProxy } from "./llm/proxy.ts";
import { healthRoutes } from "./platform/health.ts";
import { envelope, install, router } from "./platform/http.ts";
import { seatRoutes } from "./platform/seats.ts";
import type { Site } from "./platform/site.ts";

/** Puts one site together. The same code serves a home or a registry, depending on the site. */
export const createApp = (site: Site) => {
  const app = router();
  install(app);
  app.use(envelope(site));
  for (const routes of [healthRoutes(site), seatRoutes(site), upkeepRoutes(site)]) app.route("/api/v1", routes);
  app.route("/api/llm/v1", modelProxy(site));
  return app;
};
