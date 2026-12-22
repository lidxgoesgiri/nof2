import { createRoute, z } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import { transaction, type Queryable } from "../platform/db.ts";
import { isRegistryId, type SiteId } from "../platform/directory.ts";
import { answer, body, refusals, router, type Env } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem } from "../platform/problem.ts";
import { addressOf, spend } from "../platform/rate.ts";
import { Id, listOf, SignCode, WorldRef } from "../platform/shapes.ts";
import { signedBy } from "../platform/signature.ts";
import type { Site } from "../platform/site.ts";
import { AnswersShape, notAmong, sameTerms, TERM_COLUMNS, TERM_NAMES, TermsShape, type Terms } from "../platform/terms.ts";
import { openWorld } from "../platform/worlds.ts";
import { REFERENCE } from "../reference/data.ts";
import { SampleId, sampleOf } from "./samples.ts";
import { wishesOf } from "./terms.ts";

const TokenHash = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "must be a SHA-256 in base64url");
const DoorShape = z.discriminatedUnion("side", [
  z.strictObject({ world: WorldRef, side: z.literal("asker"), question_id: Id, token_hash: TokenHash }),
  z.strictObject({ world: WorldRef, side: z.literal("listed"), sample_id: SampleId, token_hash: TokenHash }),
]).openapi("Door");
const STATES = ["talking", "held", "opened", "closed"] as const;
type Door = { world_id: string; side: "asker" | "listed"; sample_id: string; question_id: string | null; token_hash: Buffer; state: (typeof STATES)[number]; taken_back: boolean };

/** What the two families tell each other in the first letter, besides the signs their children share. */
const TOLD = { shared_signs: [], first_names: ["first_name"], first_names_and_country: ["first_name", "country"] } as const satisfies Record<Terms["first_share"], readonly ("first_name" | "country")[]>;
export const ShareShape = z.strictObject({ first_name: z.string().min(1).max(40).optional(), country: z.string().min(1).max(60).optional() }).openapi("Share");
type Share = z.infer<typeof ShareShape>;

/** Settling never takes more than five packages, so this leaves room for one mistake. It is no protection: whoever asks cleverly knows all that a family accepts after five (docs/limits.md). */
const MOST_PACKAGES = 6;

/** Everything that happens to a door waits here for its turn. A door of another registry, or of a visit that is over, is not there. */
const lock = async (tx: Queryable, id: string, registry: SiteId | null): Promise<Door> => {
  const { rows: [door] } = await tx.query<Door>(
    `SELECT d.*, a.taken_back_at IS NOT NULL AS taken_back FROM doors d JOIN worlds w ON w.id = d.world_id LEFT JOIN envelopes e ON e.question_id = d.question_id LEFT JOIN asks a ON a.id = e.ask_id
     WHERE d.id = $1 AND ($2::text IS NULL OR d.registry_id = $2) AND w.expires_at > now() FOR UPDATE OF d`, [id, registry]);
  if (!door) throw new Problem("not-found");
  return door;
};
const lockOpen = async (tx: Queryable, id: string, registry: SiteId): Promise<Door> => {
  const door = await lock(tx, id, registry);
  if (door.state === "closed") throw new Problem(door.taken_back ? "taken-back" : "door-closed");
  return door;
};

/** Closes doors for good. A closed door keeps no letter: once a talk is over, what two children share is nobody's business. */
export const shut = async (tx: Queryable, which: string, values: unknown[]): Promise<void> => {
  const { rows } = await tx.query<{ id: string }>(`UPDATE doors SET state = 'closed', changed_at = now() WHERE state <> 'closed' AND ${which} RETURNING id`, values);
  await tx.query("DELETE FROM letters WHERE door_id = ANY($1)", [rows.map(({ id }) => id)]);
};

/** Whom this door may lead to: the family that asked this registry, or a family on its own list. */
const familyBehind = async (tx: Queryable, site: Site, registry: SiteId, asked: z.infer<typeof DoorShape>): Promise<string> => {
  if (asked.side === "listed") {
    if (sampleOf(site, asked.sample_id)?.listed_at !== registry || !(await openWorld(tx, site, { id: asked.world.id, kind: "visitor", expiresAt: new Date(asked.world.expires_at) }))) throw new Problem("not-found");
    return asked.sample_id;
  }
  // The lock makes a family that is taking its question back right now come first or wait, so no door is left open behind it.
  const { rows: [envelope] } = await tx.query<{ state: string; sample_id: string }>(
    `SELECT e.state, a.sample_id FROM envelopes e JOIN asks a ON a.id = e.ask_id JOIN worlds w ON w.id = a.world_id
     WHERE e.question_id = $1 AND e.registry_id = $2 AND w.id = $3 AND w.expires_at > now() FOR SHARE OF e`, [asked.question_id, registry, asked.world.id]);
  if (!envelope || envelope.state === "refused" || !sampleOf(site, envelope.sample_id)?.family) throw new Problem("not-found");
  if (envelope.state === "taking_back" || envelope.state === "taken_back") throw new Problem("taken-back");
  return envelope.sample_id;
};

const makeDoor = (site: Site, registry: SiteId, id: string, asked: z.infer<typeof DoorShape>) => transaction(site.db, async tx => {
  const sample_id = await familyBehind(tx, site, registry, asked), question_id = asked.side === "asker" ? asked.question_id : null, hash = Buffer.from(asked.token_hash, "base64url");
  const { rowCount } = await tx.query("INSERT INTO doors (id, world_id, registry_id, side, sample_id, question_id, token_hash) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING",
    [id, asked.world.id, registry, asked.side, sample_id, question_id, hash]);
  const door = await lock(tx, id, registry);
  if (door.world_id !== asked.world.id || door.side !== asked.side || door.sample_id !== sample_id || door.question_id !== question_id || !door.token_hash.equals(hash)) throw new Problem("same-id-different-body");
  if (door.state === "closed") throw new Problem("door-closed");
  return { isNew: rowCount === 1, state: door.state };
});

/** Notes that the family was asked about this package, and tells how many more it will answer. */
const countPackage = async (tx: Queryable, id: string, terms: Terms): Promise<number> => {
  await tx.query("INSERT INTO door_checks (door_id, proposal) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, TERM_NAMES.map(term => terms[term]).join("|")]);
  const { rows: [asked] } = await tx.query<{ packages: number }>("SELECT count(*)::int AS packages FROM door_checks WHERE door_id = $1", [id]);
  if (asked!.packages > MOST_PACKAGES) throw new Problem("too-many-proposals");
  return MOST_PACKAGES - asked!.packages;
};

const askFamily = (site: Site, id: string, proposal: Terms) => transaction(site.db, async tx => {
  const { state, world_id, sample_id } = await lock(tx, id, null);
  if (state === "opened" || state === "closed") throw new Problem("door-closed");
  const proposals_left = await countPackage(tx, id, proposal), { terms: wishes } = await wishesOf(tx, site, world_id, sample_id), no = notAmong(wishes, proposal);
  const answers = Object.fromEntries(TERM_NAMES.map(term => [term, no.includes(term) ? { ok: false, rather: wishes[term][0] } : { ok: true }])) as z.infer<typeof AnswersShape>;
  return { proposal, answers, all_ok: no.length === 0, proposals_left };
});

const termsHeld = async (tx: Queryable, id: string): Promise<Terms | undefined> => (await tx.query<Terms>(`SELECT ${TERM_COLUMNS} FROM letters WHERE door_id = $1`, [id])).rows[0];

/** Lays a letter ready behind the door, once the family's own wishes allow it, and brings back what this family tells the other. */
const holdLetter = async (site: Site, registry: SiteId, id: string, terms: Terms, shared_signs: string[]): Promise<Share> => {
  const { sample_id, no } = await transaction(site.db, async tx => {
    const { state, world_id, sample_id } = await lockOpen(tx, id, registry), held = await termsHeld(tx, id);
    if (held && sameTerms(held, terms)) return { sample_id, no: [] };
    if (state === "opened") throw new Problem("already-sent");
    await countPackage(tx, id, terms);
    const { terms: wishes } = await wishesOf(tx, site, world_id, sample_id), no = notAmong(wishes, terms).map(term => ({ field: term, problem: `rather ${wishes[term][0]}` }));
    if (!no.length) {
      await tx.query(`INSERT INTO letters (door_id, shared_signs, ${TERM_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (door_id) DO UPDATE SET shared_signs = EXCLUDED.shared_signs, ${TERM_NAMES.map(term => `${term} = EXCLUDED.${term}`).join(", ")}, held_at = now()`, [id, shared_signs, ...TERM_NAMES.map(term => terms[term])]);
      await tx.query("UPDATE doors SET state = 'held', changed_at = now() WHERE id = $1", [id]);
    }
    return { sample_id, no };
  });
  // Thrown only here, so that the package stays counted.
  if (no.length) throw new Problem("terms-not-accepted", { errors: no });
  return Object.fromEntries(TOLD[terms.first_share].map(part => [part, sampleOf(site, sample_id)!.family![part]]));
};

const openLetter = async (site: Site, registry: SiteId, id: string, terms: Terms, other: Share): Promise<void> => {
  const agreed: readonly string[] = TOLD[terms.first_share], more = Object.keys(other).filter(part => !agreed.includes(part)), less = agreed.filter(part => !(part in other));
  if (more.length) throw new Problem("more-than-agreed", { errors: more.map(part => ({ field: `other.${part}`, problem: "was not agreed" })) });
  if (less.length) throw new Problem("invalid-request", { errors: less.map(part => ({ field: `other.${part}`, problem: "is missing" })) });
  await transaction(site.db, async tx => {
    const { state } = await lockOpen(tx, id, registry), held = await termsHeld(tx, id);
    // Without this, a letter that arrives late could make two homes open different ones.
    if (!held || !sameTerms(held, terms)) throw new Problem("letter-changed");
    if (state === "opened") return;
    await tx.query("UPDATE letters SET other_first_name = $2, other_country = $3, opened_at = now() WHERE door_id = $1", [id, other.first_name ?? null, other.country ?? null]);
    await tx.query("UPDATE doors SET state = 'opened', changed_at = now() WHERE id = $1", [id]);
  });
};

/** The secret in the header is the key to one door. Whatever is wrong with it, the answer is that there is no such door. */
const withKey = (site: Site): MiddlewareHandler<Env> => async (c, next) => {
  const id = c.req.param("door_id") ?? "", key = c.req.header("x-door-token") ?? "";
  if (!Id.safeParse(id).success || !(await site.db.query("SELECT 1 FROM doors d JOIN worlds w ON w.id = d.world_id WHERE d.id = $1 AND d.token_hash = $2 AND w.expires_at > now()", [id, sha256(key)])).rowCount) {
    await spend(site, "refused", addressOf(c, site));
    throw new Problem("not-found");
  }
  await spend(site, "doorChecks", id);
  await next();
};

export const doorRoutes = (site: Site) => {
  const app = router(), params = z.strictObject({ door_id: Id }), signed = { tags: ["Homes, for registries"], middleware: signedBy(site, isRegistryId) };
  return app.openapi(createRoute({
    method: "get", path: "/doors/{door_id}/check", tags: ["Homes, for registries"], summary: "Ask one family whether six terms suit it. It answers at most six different packages", middleware: withKey(site),
    request: { params, query: TermsShape, headers: z.object({ "x-door-token": z.string().openapi({ description: "The secret of this door" }) }) },
    responses: { 200: answer(z.object({ proposal: TermsShape, answers: AnswersShape, all_ok: z.boolean(), proposals_left: z.number() }).openapi("DoorAnswer"), "Term by term; for a no, only what the family would like most"), ...refusals("not-found", "door-closed", "rate-limited", "too-many-proposals") },
  }), async c => c.json(await askFamily(site, c.req.valid("param").door_id, c.req.valid("query")), 200)).openapi(createRoute({
    ...signed, method: "put", path: "/doors/{door_id}", summary: "Open a door to a family", request: { params, ...body(DoorShape) },
    responses: { 200: answer(z.object({ state: z.enum(STATES) }), "This door was already here"), 201: answer(z.object({ state: z.enum(STATES) }), "A new door"), ...refusals("bad-signature", "not-found", "same-id-different-body", "door-closed", "taken-back", "payload-too-large", "rate-limited") },
  }), async c => {
    const { isNew, state } = await makeDoor(site, c.get("caller"), c.req.valid("param").door_id, c.req.valid("json"));
    return c.json({ state }, isNew ? 201 : 200);
  }).openapi(createRoute({
    ...signed, method: "put", path: "/doors/{door_id}/letter", summary: "Lay a letter ready; the family does not see it yet",
    request: { params, ...body(z.strictObject({ terms: TermsShape, shared_signs: listOf(SignCode.refine(REFERENCE.has, "is not in the ontology this home uses"), 1, 12) })) },
    responses: { 200: answer(z.object({ share: ShareShape }), "Held. What this family tells the other one, as far as the terms allow"), ...refusals("bad-signature", "not-found", "terms-not-accepted", "already-sent", "door-closed", "taken-back", "payload-too-large", "rate-limited", "too-many-proposals") },
  }), async c => {
    const { terms, shared_signs } = c.req.valid("json");
    return c.json({ share: await holdLetter(site, c.get("caller"), c.req.valid("param").door_id, terms, shared_signs) }, 200);
  }).openapi(createRoute({
    ...signed, method: "post", path: "/doors/{door_id}/open", summary: "Open the letter that is held under exactly these terms",
    request: { params, ...body(z.strictObject({ terms: TermsShape, other: ShareShape })) },
    responses: { 200: answer(z.object({ state: z.literal("opened") }), "The family can read it"), ...refusals("bad-signature", "not-found", "letter-changed", "door-closed", "taken-back", "payload-too-large", "more-than-agreed", "rate-limited") },
  }), async c => {
    const { terms, other } = c.req.valid("json");
    await openLetter(site, c.get("caller"), c.req.valid("param").door_id, terms, other);
    return c.json({ state: "opened" as const }, 200);
  }).openapi(createRoute({
    ...signed, method: "post", path: "/doors/{door_id}/close", summary: "Close a door for good", request: { params, ...body(z.strictObject({})) },
    responses: { 204: { description: "Closed, whether or not it ever was here" }, ...refusals("bad-signature", "payload-too-large", "rate-limited") },
  }), async c => {
    await transaction(site.db, tx => shut(tx, "id = $1 AND registry_id = $2", [c.req.valid("param").door_id, c.get("caller")]));
    return c.body(null, 204);
  });
};
