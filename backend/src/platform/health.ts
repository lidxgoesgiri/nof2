import { createRoute, z } from "@hono/zod-openapi";
import { answer, refusals, router } from "./http.ts";
import { addressOf, spend } from "./rate.ts";
import type { Site } from "./site.ts";

const HealthShape = z.object({
  status: z.literal("ok"), site_id: z.string(), kind: z.enum(["home", "registry"]), commit: z.string(), site_pays: z.boolean(),
  database: z.literal("ok").optional(),
}).openapi("Health");

export const healthRoutes = (site: Site) => router().openapi(createRoute({
  method: "get", path: "/health", tags: ["Every site"], summary: "Is this site running, and which version",
  request: { query: z.strictObject({ deep: z.literal("1").optional() }) },
  responses: { 200: answer(HealthShape, "Running"), ...refusals("rate-limited", "unavailable") },
}), async c => {
  const shallow = { status: "ok" as const, site_id: site.id, kind: site.kind, commit: site.config.commit, site_pays: site.config.model.apiKey !== "" };
  if (!c.req.valid("query").deep) return c.json(shallow, 200);
  await spend(site, "deepHealth", addressOf(c, site));
  return c.json({ ...shallow, database: "ok" as const }, 200);
});
