import { createRoute, z } from "@hono/zod-openapi";
import { timingSafeEqual } from "node:crypto";
import { answer, refusals, router } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem } from "../platform/problem.ts";
import type { Site } from "../platform/site.ts";

const UpkeepShape = z.object({ deleted: z.record(z.string(), z.number()) }).openapi("Upkeep");

/** What may go, per table. Everything that hangs on a world goes with the world. */
const ENDED: Record<string, string> = {
  worlds: "expires_at <= now()",
  used_passes: "expires_at <= now()",
  rate_counters: "window_start < now() - interval '2 days'",
};

export const upkeepRoutes = (site: Site) => router().openapi(createRoute({
  method: "get", path: "/cron/upkeep", tags: ["Every site"], summary: "Nightly clean-up; answers in numbers only",
  responses: { 200: answer(UpkeepShape, "How much was removed"), ...refusals("not-found") },
}), async c => {
  if (!timingSafeEqual(sha256(c.req.header("authorization") ?? ""), sha256(`Bearer ${site.config.cronSecret}`))) throw new Problem("not-found");
  const deleted: Record<string, number> = {};
  for (const [table, ended] of Object.entries(ENDED)) deleted[table] = (await site.db.query(`DELETE FROM ${table} WHERE ${ended}`)).rowCount ?? 0;
  return c.json({ deleted }, 200);
});
