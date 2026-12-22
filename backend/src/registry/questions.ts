import { createRoute, z } from "@hono/zod-openapi";
import { setTimeout as wait } from "node:timers/promises";
import { isHomeId } from "../platform/directory.ts";
import { transaction, type Queryable } from "../platform/db.ts";
import { answer, body, refusals, router } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem } from "../platform/problem.ts";
import { Id, PolicyVersion, Signs, Source, WorldRef } from "../platform/shapes.ts";
import { signedBy } from "../platform/signature.ts";
import type { Site } from "../platform/site.ts";
import { openWorld } from "../platform/worlds.ts";
import { REFERENCE } from "../reference/data.ts";
import { closeBehind, endTalks } from "./doors.ts";
import { OTHER_HOME } from "./first-questions.ts";
import { policyOf } from "./policy.ts";

const AskedShape = z.strictObject({ world: WorldRef, source: Source, pmid: z.string().regex(/^[0-9]{1,8}$/).optional(), signs: Signs, policy_version: PolicyVersion })
  .refine(({ source, pmid }) => (source === "published") === (pmid !== undefined), { path: ["pmid"], message: "belongs to a published case, and only there" }).openapi("Question");
type Asked = z.infer<typeof AskedShape>;

export const HeldShape = z.object({
  question_id: z.string(), world_id: z.string(), home_id: z.string(), source: Source, pmid: z.string().nullable(), signs: z.array(z.string()),
  policy_version: z.string(), received_at: z.iso.datetime(), expires_at: z.iso.datetime(),
}).openapi("HeldQuestion");

/** Sending and taking back the same question wait for each other, in whichever order they arrive. */
const oneAtATime = (tx: Queryable, id: string) => tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [id]);

/**
 * Keeps a question. It is never compared with the list here: the comparing happens when a coordinator opens the desk,
 * so neither the answer nor the time it takes can tell a home that somebody in the list looks alike.
 */
const receive = (site: Site, home: string, id: string, asked: Asked) => transaction(site.db, async tx => {
  await oneAtATime(tx, id);
  if ((await tx.query("SELECT 1 FROM taken_back_questions WHERE question_id = $1", [id])).rowCount) throw new Problem("taken-back");
  const hash = sha256(JSON.stringify([asked.world.id, asked.source, asked.pmid ?? null, [...asked.signs].sort()]));
  const { rows: [known] } = await tx.query<{ home_id: string; body_hash: Buffer }>("SELECT home_id, body_hash FROM questions WHERE id = $1", [id]);
  if (known) {
    if (known.home_id !== home) throw new Problem("not-found");
    if (!known.body_hash.equals(hash)) throw new Problem("same-id-different-body");
    return;
  }
  const policy = policyOf(site), unknown = asked.signs.flatMap((sign, n) => REFERENCE.has(sign) ? [] : [{ field: `signs.${n}`, problem: "is not in the ontology this registry uses" }]);
  if (asked.policy_version !== policy.version) throw new Problem("policy-changed");
  if (unknown.length) throw new Problem("invalid-request", { errors: unknown });
  if (asked.signs.length < policy.min_signs) throw new Problem("not-accepted");
  const world = await openWorld(tx, site, { id: asked.world.id, kind: "visitor", expiresAt: new Date(asked.world.expires_at) });
  if (!world) throw new Problem("invalid-request", { errors: [{ field: "world.id", problem: "is not open for questions" }] });
  // The same paper must not lie on the desk twice.
  if (asked.pmid) await tx.query("DELETE FROM questions WHERE world_id = $1 AND home_id = $2 AND pmid = $3", [asked.world.id, OTHER_HOME, asked.pmid]);
  await tx.query(`INSERT INTO questions (id, world_id, home_id, source, pmid, signs, policy_version, body_hash, expires_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, least($9::timestamptz, now() + $10 * interval '1 day'))`,
    [id, asked.world.id, home, asked.source, asked.pmid ?? null, asked.signs, asked.policy_version, hash, world.expiresAt, policy.facts.keeps_question_days]);
});

const heldFor = async (site: Site, home: string, id: string) => {
  const { rows: [row] } = await site.db.query<{ id: string; world_id: string; home_id: string; source: "fictional" | "published"; pmid: string | null; signs: string[]; policy_version: string; received_at: Date; expires_at: Date }>(
    `SELECT q.* FROM questions q JOIN worlds w ON w.id = q.world_id WHERE q.id = $1 AND q.home_id = $2 AND q.expires_at > now() AND w.expires_at > now()`, [id, home]);
  if (!row) throw new Problem("not-found");
  const { id: question_id, world_id, home_id, source, pmid, signs, policy_version, received_at, expires_at } = row;
  return { question_id, world_id, home_id, source, pmid, signs, policy_version, received_at: received_at.toISOString(), expires_at: expires_at.toISOString() };
};

/** Deletes a question and remembers its number, so that a copy still on its way is refused. Returns the doors that are now to be closed. */
const forget = (site: Site, home: string, id: string): Promise<string[]> => transaction(site.db, async tx => {
  await oneAtATime(tx, id);
  // A contact that is just being written for this question comes first or never.
  const { rows: [known] } = await tx.query<{ home_id: string }>("SELECT home_id FROM questions WHERE id = $1 FOR UPDATE", [id]);
  if (known && known.home_id !== home) return [];
  await tx.query("INSERT INTO taken_back_questions (question_id, expires_at) VALUES ($1, now() + interval '73 hours') ON CONFLICT (question_id) DO NOTHING", [id]);
  const doors = await endTalks(tx, id);
  await tx.query("DELETE FROM questions WHERE id = $1", [id]);
  return doors;
});

/**
 * A question goes back after this time, whatever there was to do. An open contact is a little more work, and an asking home could read that from the clock.
 * shortcut: it hides that work only while the database needs less than this for all of it; raise it when `npm run leak` finds a difference.
 */
export const EVEN_MS = 100;

export const questionRoutes = (site: Site) => {
  const app = router(), route = { path: "/questions/{question_id}", tags: ["Registries, for homes"], middleware: signedBy(site, isHomeId) }, params = z.strictObject({ question_id: Id });
  return app.openapi(createRoute({
    ...route, method: "put", summary: "Leave a question. The answer is the same for every question that is kept",
    request: { params, ...body(AskedShape) },
    responses: { 202: answer(z.object({ status: z.literal("received") }), "Kept, or already here"), ...refusals("bad-signature", "not-found", "same-id-different-body", "policy-changed", "not-accepted", "taken-back", "payload-too-large", "rate-limited") },
  }), async c => {
    await receive(site, c.get("caller"), c.req.valid("param").question_id, c.req.valid("json"));
    return c.json({ status: "received" as const }, 202);
  }).openapi(createRoute({
    ...route, method: "get", summary: "Read back exactly what is held", request: { params },
    responses: { 200: answer(HeldShape, "The stored row, and nothing about pairs, verdicts or contacts"), ...refusals("bad-signature", "not-found", "rate-limited") },
  }), async c => c.json(await heldFor(site, c.get("caller"), c.req.valid("param").question_id), 200))
    .openapi(createRoute({
      ...route, method: "delete", summary: "Take a question back", request: { params },
      responses: { 204: { description: "Not here, whether or not it ever was" }, ...refusals("bad-signature", "rate-limited") },
    }), async c => {
      // The doors are never waited for either: the other family's home may be slow.
      await Promise.all([wait(EVEN_MS), forget(site, c.get("caller"), c.req.valid("param").question_id).then(doors => closeBehind(site, c.get("requestId"), doors))]);
      return c.body(null, 204);
    });
};
