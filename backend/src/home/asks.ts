import { createRoute, z } from "@hono/zod-openapi";
import { callSite } from "../platform/call.ts";
import { isDuplicate, transaction } from "../platform/db.ts";
import { REGISTRY_IDS, type RegistryId } from "../platform/directory.ts";
import { answer, body, refusals, router } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem } from "../platform/problem.ts";
import { seated } from "../platform/seats.ts";
import { Id, PolicyVersion, Signs, Source } from "../platform/shapes.ts";
import type { Site } from "../platform/site.ts";
import { HeldShape } from "../registry/questions.ts";
import { shut } from "./doors.ts";
import { SampleId, sampleOf } from "./samples.ts";

const REFUSALS = ["policy-changed", "not-accepted"] as const;

/** Registries together with the version of the rules the family saw. */
const Chosen = z.array(z.strictObject({ id: z.enum(REGISTRY_IDS), policy_version: PolicyVersion })).min(1).max(REGISTRY_IDS.length)
  .refine(list => new Set(list.map(({ id }) => id)).size === list.length, "names the same registry twice");
const AskedShape = z.strictObject({ sample_id: SampleId, signs: Signs, registries: Chosen });
type Asked = z.infer<typeof AskedShape>;

/** What a family sees of its request. Nothing here may ever tell that a registry has found somebody. */
const AskShape = z.object({
  id: Id, sample_id: z.string(), source: Source, signs: z.array(z.string()), created_at: z.iso.datetime(), taken_back_at: z.iso.datetime().nullable(),
  envelopes: z.array(z.object({
    registry_id: z.enum(REGISTRY_IDS), state: z.enum(["waiting", "sealed", "refused", "taking_back", "taken_back"]), refusal: z.enum(REFUSALS).nullable(),
    policy_version: z.string(), changed_at: z.iso.datetime(),
  })),
}).openapi("Ask");
type Ask = z.infer<typeof AskShape>;

const SeenShape = z.object({
  seen: z.array(z.object({ registry_id: z.enum(REGISTRY_IDS), answer: z.enum(["holds", "holds_nothing", "no_answer"]), row: HeldShape.nullable() })),
}).openapi("Seen");

type Due = {
  question_id: string; registry_id: RegistryId; policy_version: string; state: "waiting" | "taking_back";
  sample_id: string; source: "fictional" | "published"; signs: string[]; world_id: string; expires_at: Date;
};

/** Brings one question to its registry, or asks for it back. Without a clear answer it stays as it is and is sent again later. */
const deliver = async (site: Site, due: Due, requestId: string, seconds: number): Promise<void> => {
  const { question_id: id, registry_id: to, state, source, signs, policy_version } = due, pmid = sampleOf(site, due.sample_id)?.pmid;
  const reply = await callSite(site, {
    to, route: "/questions/:id", id, requestId, seconds,
    ...(state === "taking_back" ? { method: "DELETE" } : { method: "PUT", body: { world: { id: due.world_id, expires_at: due.expires_at.toISOString() }, source, ...(pmid ? { pmid } : {}), signs, policy_version } }),
  });
  const refusal = reply?.status === 409 ? REFUSALS.find(kind => reply.body?.type === `/problems/${kind}`) : undefined;
  const next = state === "taking_back" ? reply?.status === 204 && "taken_back" : reply?.status === 202 ? "sealed" : refusal && "refused";
  // The family may have taken the question back meanwhile, so an answer only counts for the state it was asked in.
  if (next) await site.db.query("UPDATE envelopes SET state = $3, refusal = $4, changed_at = now() WHERE question_id = $1 AND state = $2", [id, state, next, refusal ?? null]);
};

/** Sends everything that is not settled yet, always under the same numbers. Two requests at once never pick the same envelope. */
export const sendOut = async (site: Site, requestId: string, { world, ask, quietFor = 0, most = REGISTRY_IDS.length, seconds = 8 }: { world?: string; ask?: string; quietFor?: number; most?: number; seconds?: number }): Promise<number> => {
  const { rows } = await site.db.query<Due>(
    `WITH due AS MATERIALIZED (
       SELECT e.question_id, a.sample_id, a.source, a.signs, w.id AS world_id, w.expires_at
       FROM envelopes e JOIN asks a ON a.id = e.ask_id JOIN worlds w ON w.id = a.world_id
       WHERE e.state IN ('waiting', 'taking_back') AND e.changed_at <= now() - $1 * interval '1 second'
         AND ($2::uuid IS NULL OR w.id = $2) AND ($3::uuid IS NULL OR a.id = $3)
       ORDER BY e.changed_at LIMIT $4 FOR UPDATE OF e SKIP LOCKED)
     UPDATE envelopes e SET attempts = attempts + 1, changed_at = now() FROM due WHERE e.question_id = due.question_id
     RETURNING e.question_id, e.registry_id, e.policy_version, e.state, due.sample_id, due.source, due.signs, due.world_id, due.expires_at`, [quietFor, world ?? null, ask ?? null, most]);
  await Promise.all(rows.map(due => deliver(site, due, requestId, seconds)));
  return rows.length;
};

const asksOf = async (site: Site, world: string, id?: string): Promise<Ask[]> => {
  const { rows } = await site.db.query<Omit<Ask, "created_at" | "taken_back_at"> & { created_at: Date; taken_back_at: Date | null }>(
    `SELECT id, sample_id, source, signs, created_at, taken_back_at, (
       SELECT json_agg(json_build_object('registry_id', registry_id, 'state', state, 'refusal', refusal, 'policy_version', policy_version, 'changed_at', changed_at) ORDER BY registry_id)
       FROM envelopes WHERE ask_id = asks.id) AS envelopes
     FROM asks WHERE world_id = $1 AND ($2::uuid IS NULL OR id = $2) ORDER BY created_at DESC, id`, [world, id ?? null]);
  return rows.map(ask => ({
    ...ask, created_at: ask.created_at.toISOString(), taken_back_at: ask.taken_back_at?.toISOString() ?? null,
    envelopes: ask.envelopes.map(envelope => ({ ...envelope, changed_at: new Date(envelope.changed_at).toISOString() })),
  }));
};
const askOf = async (site: Site, world: string, id: string): Promise<Ask> => {
  const [ask] = await asksOf(site, world, id);
  if (!ask) throw new Problem("not-found");
  return ask;
};

/** Writes the request and its envelopes down before anything leaves the house. False when this very request was already here. */
const writeDown = async (site: Site, world: string, id: string, { sample_id, signs, registries }: Asked): Promise<boolean> => {
  const hash = sha256(JSON.stringify([sample_id, [...signs].sort(), registries.map(({ id: to, policy_version }) => `${to} ${policy_version}`).sort()]));
  const alreadyHere = async () => {
    const { rows: [known] } = await site.db.query<{ world_id: string; body_hash: Buffer }>("SELECT world_id, body_hash FROM asks WHERE id = $1", [id]);
    if (known && known.world_id !== world) throw new Problem("not-found");
    if (known && !known.body_hash.equals(hash)) throw new Problem("same-id-different-body");
    return known !== undefined;
  };
  if (await alreadyHere()) return false;
  const sample = sampleOf(site, sample_id);
  if (!sample?.can_ask) throw new Problem("sample-cannot-ask");
  const offered = new Set([...sample.signs, ...sample.also_ok]), strange = signs.flatMap((sign, n) => offered.has(sign) ? [] : [{ field: `signs.${n}`, problem: "is not a sign of this sample" }]);
  if (strange.length) throw new Problem("sign-not-in-sample", { errors: strange });
  try {
    await transaction(site.db, async tx => {
      await tx.query("INSERT INTO asks (id, world_id, sample_id, source, signs, body_hash) VALUES ($1, $2, $3, $4, $5, $6)", [id, world, sample_id, sample.source, signs, hash]);
      await tx.query("INSERT INTO envelopes (question_id, ask_id, registry_id, policy_version) SELECT gen_random_uuid(), $1, id, policy_version FROM jsonb_to_recordset($2) AS chosen (id text, policy_version text)", [id, JSON.stringify(registries)]);
    });
    return true;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    if (await alreadyHere()) return false;
    throw new Problem("already-asked");
  }
};

/**
 * Marks a request as taken back, once. What was already refused is asked back too: nobody should have to trust a refusal.
 * Every talk about it ends here at the same moment. A letter that is already open stays: only its registry knows whether both homes have it.
 */
const takeBack = (site: Site, world: string, id: string) => transaction(site.db, async tx => {
  const { rowCount } = await tx.query("UPDATE asks SET taken_back_at = now() WHERE id = $1 AND world_id = $2 AND taken_back_at IS NULL", [id, world]);
  if (!rowCount) return false;
  await tx.query("UPDATE envelopes SET state = 'taking_back', refusal = NULL, changed_at = now() WHERE ask_id = $1", [id]);
  await shut(tx, "state <> 'opened' AND question_id IN (SELECT question_id FROM envelopes WHERE ask_id = $1)", [id]);
  return true;
});

const seenBy = async (site: Site, id: string, requestId: string) => {
  const { rows } = await site.db.query<{ question_id: string; registry_id: RegistryId }>("SELECT question_id, registry_id FROM envelopes WHERE ask_id = $1 ORDER BY registry_id", [id]);
  return Promise.all(rows.map(async ({ question_id, registry_id }) => {
    const reply = await callSite(site, { to: registry_id, method: "GET", route: "/questions/:id", id: question_id, requestId });
    // The row is passed on exactly as the registry sent it, so the family sees what is really held.
    if (reply?.status === 200 && HeldShape.safeParse(reply.body).success) return { registry_id, answer: "holds" as const, row: reply.body as z.infer<typeof HeldShape> };
    return { registry_id, answer: reply?.status === 404 ? "holds_nothing" as const : "no_answer" as const, row: null };
  }));
};

export const askRoutes = (site: Site) => {
  const app = router(), tags = ["Homes"], params = z.strictObject({ ask_id: Id }), write = seated(site, "askWrites", { writes: true }), read = seated(site, "askReads");
  return app.openapi(createRoute({
    method: "put", path: "/asks/{ask_id}", tags, summary: "Ask the chosen registries: one approval, one envelope each", middleware: write,
    request: { params, ...body(AskedShape) },
    responses: {
      200: answer(AskShape, "This very request was already here"), 201: answer(AskShape, "Written down and sent; an envelope whose registry did not answer is still waiting"),
      ...refusals("no-seat", "origin-not-allowed", "not-found", "already-asked", "same-id-different-body", "payload-too-large", "sample-cannot-ask", "sign-not-in-sample", "rate-limited"),
    },
  }), async c => {
    const { world } = c.get("seat"), id = c.req.valid("param").ask_id, isNew = await writeDown(site, world.id, id, c.req.valid("json"));
    if (isNew) await sendOut(site, c.get("requestId"), { ask: id });
    return c.json(await askOf(site, world.id, id), isNew ? 201 : 200);
  }).openapi(createRoute({
    method: "get", path: "/asks", tags, summary: "All requests of this visit, newest first; what did not arrive is sent again first", middleware: read,
    responses: { 200: answer(z.object({ asks: z.array(AskShape) }), "Every request with its envelopes"), ...refusals("no-seat", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat");
    await sendOut(site, c.get("requestId"), { world: world.id, quietFor: site.config.retryAfterSeconds, most: 12, seconds: 4 });
    return c.json({ asks: await asksOf(site, world.id) }, 200);
  }).openapi(createRoute({
    method: "post", path: "/asks/{ask_id}/retry", tags, summary: "Send again what is waiting, and agree to rules that have changed", middleware: write,
    request: { params, ...body(z.strictObject({ confirm: Chosen.optional() })) },
    responses: { 200: answer(AskShape, "The request after sending again"), ...refusals("no-seat", "origin-not-allowed", "not-found", "taken-back", "payload-too-large", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat"), id = c.req.valid("param").ask_id;
    if ((await askOf(site, world.id, id)).taken_back_at) throw new Problem("taken-back");
    await site.db.query(`UPDATE envelopes e SET policy_version = agreed.policy_version, state = 'waiting', refusal = NULL, changed_at = now()
      FROM jsonb_to_recordset($2) AS agreed (id text, policy_version text) WHERE e.ask_id = $1 AND e.registry_id = agreed.id AND e.refusal = 'policy-changed'`, [id, JSON.stringify(c.req.valid("json").confirm ?? [])]);
    await sendOut(site, c.get("requestId"), { ask: id });
    return c.json(await askOf(site, world.id, id), 200);
  }).openapi(createRoute({
    method: "post", path: "/asks/{ask_id}/take-back", tags, summary: "Take the question back from every registry", middleware: write,
    request: { params, ...body(z.strictObject({})) },
    responses: { 200: answer(AskShape, "Taken back; an envelope whose registry did not answer is asked again later"), ...refusals("no-seat", "origin-not-allowed", "not-found", "payload-too-large", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat"), id = c.req.valid("param").ask_id;
    if (await takeBack(site, world.id, id)) await sendOut(site, c.get("requestId"), { ask: id });
    return c.json(await askOf(site, world.id, id), 200);
  }).openapi(createRoute({
    method: "get", path: "/asks/{ask_id}/seen", tags, summary: "What each registry holds right now, read back from the registry itself", middleware: read, request: { params },
    responses: { 200: answer(SeenShape, "One answer per envelope"), ...refusals("no-seat", "not-found", "rate-limited") },
  }), async c => {
    const { id } = await askOf(site, c.get("seat").world.id, c.req.valid("param").ask_id);
    return c.json({ seen: await seenBy(site, id, c.get("requestId")) }, 200);
  });
};
