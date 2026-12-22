import { createRoute, z } from "@hono/zod-openapi";
import { timingSafeEqual } from "node:crypto";
import { sendOut } from "../home/asks.ts";
import { answer, refusals, router } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem } from "../platform/problem.ts";
import type { Site } from "../platform/site.ts";
import { carryOn, closeDoors } from "../registry/doors.ts";

const UpkeepShape = z.object({ deleted: z.record(z.string(), z.number()), retried: z.record(z.string(), z.number()) }).openapi("Upkeep");

/** What may go, per table. Everything that hangs on a world goes with the world. */
const ENDED = {
  everywhere: { worlds: "expires_at <= now()", used_passes: "expires_at <= now()", rate_counters: "window_start < now() - interval '2 days'" },
  home: {},
  registry: { questions: "expires_at <= now()", taken_back_questions: "expires_at <= now()", door_closings: "created_at < now() - interval '7 days'" },
};
/** At most this many of each kind are sent again in one night. */
const MOST = 50;

export const upkeepRoutes = (site: Site) => router().openapi(createRoute({
  method: "get", path: "/cron/upkeep", tags: ["Every site"], summary: "Nightly round: deletes what is over and sends again what is left; answers in numbers only",
  responses: { 200: answer(UpkeepShape, "How much was deleted and sent again"), ...refusals("not-found") },
}), async c => {
  if (!timingSafeEqual(sha256(c.req.header("authorization") ?? ""), sha256(`Bearer ${site.config.cronSecret}`))) throw new Problem("not-found");
  const deleted: Record<string, number> = {};
  for (const [table, ended] of Object.entries({ ...ENDED.everywhere, ...ENDED[site.kind] })) deleted[table] = (await site.db.query(`DELETE FROM ${table} WHERE ${ended}`)).rowCount ?? 0;
  const requestId = c.get("requestId"), retried: Record<string, number> = site.kind === "home"
    ? { envelopes: await sendOut(site, requestId, { quietFor: site.config.retryAfterSeconds, most: MOST }) }
    : { contacts: await carryOn(site, requestId, { most: MOST }), closings: await closeDoors(site, requestId, { most: MOST }) };
  return c.json({ deleted, retried }, 200);
});
