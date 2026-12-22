import { createRoute, z } from "@hono/zod-openapi";
import { callSite } from "../platform/call.ts";
import { transaction } from "../platform/db.ts";
import { HOME_IDS } from "../platform/directory.ts";
import { answer, body, refusals, router } from "../platform/http.ts";
import { Problem } from "../platform/problem.ts";
import { seated } from "../platform/seats.ts";
import { Id } from "../platform/shapes.ts";
import type { Site } from "../platform/site.ts";
import { AnswersShape, notAmong, sameTerms, TERM_NAMES, TermListsShape, TermsShape, termsOf, type Terms } from "../platform/terms.ts";
import type { World } from "../platform/worlds.ts";
import { carryOn, catchUp, closeBehind, contactOf, doorsOf, endContact, isGone, LEASE, SIDES, workOn, type Contact } from "./doors.ts";
import { ChildId, CLOSE_REASONS, CONTACT_STATES, findPair, lookAt } from "./pairs.ts";
import { policyOf } from "./policy.ts";

const SideShape = z.object({ home_id: z.enum(HOME_IDS), agent: z.url(), door: z.string().nullable() }).openapi("ContactSide");
const ContactShape = z.object({
  id: Id, question_id: Id, child_id: ChildId, state: z.enum(CONTACT_STATES), close_reason: z.enum(CLOSE_REASONS).nullable(), options: TermListsShape, terms: TermsShape.nullable(),
  asker: SideShape, listed: SideShape, changed_at: z.iso.datetime(),
}).openapi("Contact");
const HomeAnswerShape = z.object({ answers: AnswersShape, all_ok: z.boolean(), proposals_left: z.number() }).openapi("HomeAnswer");

const mine = async (site: Site, world: World, id: string): Promise<Contact> => {
  const contact = await contactOf(site.db, id, world);
  if (!contact) throw new Problem("not-found");
  return contact;
};

/** The keys to both doors are only given out while there is something to talk about. They are worked out again each time and kept nowhere. */
const shown = (site: Site, contact: Contact): z.infer<typeof ContactShape> => {
  const side = (home_id: Contact["asker_home"], door: string) => ({ home_id, agent: `${site.config.directory[site.config.environment][home_id].origin}/door/family_door`, door: contact.state === "talking" ? `${door}.${site.keys.doorSecret(door)}` : null });
  const { id, question_id, child_id, state, close_reason, changed_at } = contact;
  return {
    id, question_id, child_id, state, close_reason, options: policyOf(site).contact_options, terms: contact.language === null ? null : termsOf(contact) as Terms,
    asker: side(contact.asker_home, contact.asker_door_id), listed: side(contact.listed_home, contact.listed_door_id), changed_at: changed_at.toISOString(),
  };
};

/** False when this contact was already here. */
const write = (site: Site, world: World, id: string, question_id: string, child_id: string): Promise<boolean> => transaction(site.db, async tx => {
  // A verdict on this question, another contact for it, and a family that takes it back all wait here for each other.
  await tx.query("SELECT 1 FROM questions WHERE id = $1 AND world_id = $2 FOR UPDATE", [question_id, world.id]);
  const { rows: [known] } = await tx.query<{ question_id: string; child_id: string; world_id: string }>("SELECT k.question_id, k.child_id, q.world_id FROM contacts k JOIN questions q ON q.id = k.question_id WHERE k.id = $1", [id]);
  if (known && known.world_id !== world.id) throw new Problem("not-found");
  if (known && (known.question_id !== question_id || known.child_id !== child_id)) throw new Problem("same-id-different-body");
  if (known) return false;
  const { question, child, decided } = findPair(await lookAt(tx, world), question_id, child_id);
  if (question.source === "published" || child.source === "published") throw new Problem("published-child");
  if (decided?.verdict !== "look_closer") throw new Problem("verdict-needed");
  if (decided.contact) throw new Problem("contact-exists");
  const { rowCount } = await tx.query(`INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id, busy_until) VALUES ($1, $2, $3, gen_random_uuid(), gen_random_uuid(), ${LEASE}) ON CONFLICT (id) DO NOTHING`, [id, question_id, child_id]);
  if (!rowCount) throw new Problem("same-id-different-body");
  return true;
});

const opened = async (site: Site, world: World, id: string, requestId: string): Promise<Contact> => {
  let contact = await mine(site, world, id);
  if (contact.state === "opening") { await carryOn(site, requestId, { id }); contact = await mine(site, world, id); }
  if (contact.state === "opening") throw new Problem("unavailable", { detail: "One of the two homes does not answer yet." });
  return contact;
};

const mustBeOffered = (site: Site, terms: Terms) => {
  const not = notAmong(policyOf(site).contact_options, terms);
  if (not.length) throw new Problem("terms-not-accepted", { errors: not.map(field => ({ field, problem: "is not offered by this registry" })) });
};

/** Puts one package to both families, for a coordinator who works without a model. */
const askHomes = async (site: Site, world: World, id: string, terms: Terms, requestId: string) => {
  const contact = await opened(site, world, id, requestId);
  if (contact.state !== "talking") throw new Problem("contact-closed");
  mustBeOffered(site, terms);
  const replies = await Promise.all(SIDES.map(side => {
    const door = contact[`${side}_door_id`];
    return callSite(site, { to: contact[`${side}_home`], method: "GET", route: "/doors/:id/check", id: door, query: `?${new URLSearchParams(terms)}`, headers: { "X-Door-Token": site.keys.doorSecret(door) }, requestId });
  }));
  if (replies.some(isGone)) {
    // Only while they still talk: a door is also closed to questions once its letter is open.
    if (await transaction(site.db, tx => endContact(tx, contact, "taken_back", ["talking"]))) closeBehind(site, requestId, doorsOf(contact));
    throw new Problem("contact-closed");
  }
  if (replies.some(reply => reply?.body?.type === "/problems/too-many-proposals")) throw new Problem("too-many-proposals");
  const [asker, listed] = replies.map(reply => { const { data } = HomeAnswerShape.safeParse(reply?.status === 200 ? reply.body : undefined); return data ?? null; });
  return { proposal: terms, asker: asker!, listed: listed! };
};

const send = async (site: Site, world: World, id: string, terms: Terms, requestId: string): Promise<void> => {
  const contact = await opened(site, world, id, requestId);
  if (contact.state === "talking") {
    mustBeOffered(site, terms);
    // One statement: were the lease taken a moment later, a desk that looks in between would take this for a second try.
    const { rowCount } = await site.db.query(`UPDATE contacts SET state = 'sending', ${TERM_NAMES.map((term, n) => `${term} = $${n + 2}`).join(", ")}, busy_until = ${LEASE}, changed_at = now() WHERE id = $1 AND state = 'talking'`, [id, ...TERM_NAMES.map(term => terms[term])]);
    if (!rowCount) return send(site, world, id, terms, requestId);
    const refusal = await workOn(site, id, requestId, { first: true });
    if (refusal) throw refusal;
    return;
  }
  if (contact.state === "closed") throw new Problem("contact-closed");
  if (!sameTerms(termsOf(contact) as Terms, terms)) throw new Problem("already-sent");
  if (contact.state === "sending") await carryOn(site, requestId, { id });
};

export const contactRoutes = (site: Site) => {
  const app = router(), route = { tags: ["Registries, for coordinators"] }, params = z.strictObject({ contact_id: Id }), look = seated(site, "seated"), act = seated(site, "seated", { writes: true });
  const terms = body(z.strictObject({ terms: TermsShape }));
  return app.openapi(createRoute({
    ...route, method: "put", path: "/desk/contacts/{contact_id}", summary: "Open a talk between the two homes of a pair", middleware: act,
    request: { params, ...body(z.strictObject({ question_id: Id, child_id: ChildId })) },
    responses: {
      200: answer(ContactShape, "This contact was already here"), 201: answer(ContactShape, "Written down. It is talking, or still opening when a home did not answer"),
      ...refusals("no-seat", "origin-not-allowed", "not-found", "published-child", "verdict-needed", "contact-exists", "same-id-different-body", "payload-too-large", "rate-limited"),
    },
  }), async c => {
    const { world } = c.get("seat"), id = c.req.valid("param").contact_id, { question_id, child_id } = c.req.valid("json"), isNew = await write(site, world, id, question_id, child_id);
    await (isNew ? workOn(site, id, c.get("requestId")) : carryOn(site, c.get("requestId"), { id }));
    return c.json(shown(site, await mine(site, world, id)), isNew ? 201 : 200);
  }).openapi(createRoute({
    ...route, method: "get", path: "/desk/contacts/{contact_id}", summary: "One contact, after trying again what was left undone", middleware: look, request: { params },
    responses: { 200: answer(ContactShape, "The contact. A contact that is not found any more belonged to a question that was taken back"), ...refusals("no-seat", "not-found", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat");
    await catchUp(site, world, c.get("requestId"));
    return c.json(shown(site, await mine(site, world, c.req.valid("param").contact_id)), 200);
  }).openapi(createRoute({
    ...route, method: "post", path: "/desk/contacts/{contact_id}/ask-homes", summary: "Ask both families about one package, without a model", middleware: act, request: { params, ...terms },
    responses: {
      200: answer(z.object({ proposal: TermsShape, asker: HomeAnswerShape.nullable(), listed: HomeAnswerShape.nullable() }), "What each home says; null when it did not answer"),
      ...refusals("no-seat", "origin-not-allowed", "not-found", "terms-not-accepted", "contact-closed", "payload-too-large", "rate-limited", "too-many-proposals", "unavailable"),
    },
  }), async c => c.json(await askHomes(site, c.get("seat").world, c.req.valid("param").contact_id, c.req.valid("json").terms, c.get("requestId")), 200)).openapi(createRoute({
    ...route, method: "post", path: "/desk/contacts/{contact_id}/send", summary: "Send the letter under terms both families accept", middleware: act, request: { params, ...terms },
    responses: { 200: answer(ContactShape, "sent, or sending when a home did not answer yet"), ...refusals("no-seat", "origin-not-allowed", "not-found", "terms-not-accepted", "already-sent", "contact-closed", "payload-too-large", "rate-limited", "too-many-proposals", "unavailable") },
  }), async c => {
    const { world } = c.get("seat"), id = c.req.valid("param").contact_id;
    await send(site, world, id, c.req.valid("json").terms, c.get("requestId"));
    return c.json(shown(site, await mine(site, world, id)), 200);
  }).openapi(createRoute({
    ...route, method: "post", path: "/desk/contacts/{contact_id}/close", summary: "End the talk without a letter", middleware: act, request: { params, ...body(z.strictObject({ reason: z.enum(["no_common_terms", "coordinator"]) })) },
    responses: { 200: answer(ContactShape, "Closed"), ...refusals("no-seat", "origin-not-allowed", "not-found", "already-sent", "payload-too-large", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat"), contact = await mine(site, world, c.req.valid("param").contact_id);
    if (await transaction(site.db, tx => endContact(tx, contact, c.req.valid("json").reason, ["opening", "talking", "sending"]))) closeBehind(site, c.get("requestId"), doorsOf(contact));
    const now = await mine(site, world, contact.id);
    if (now.state === "sent") throw new Problem("already-sent");
    return c.json(shown(site, now), 200);
  });
};
