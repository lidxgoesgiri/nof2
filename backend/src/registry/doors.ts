import { waitUntil } from "@vercel/functions";
import { callSite, type Reply } from "../platform/call.ts";
import { transaction, type Queryable } from "../platform/db.ts";
import type { HomeId } from "../platform/directory.ts";
import { sha256 } from "../platform/keys.ts";
import { Problem, type FieldProblem } from "../platform/problem.ts";
import type { Site } from "../platform/site.ts";
import { TERM_NAMES, termsOf, type TermName, type Terms } from "../platform/terms.ts";
import type { World } from "../platform/worlds.ts";
import { REFERENCE } from "../reference/data.ts";
import { sideBySide } from "../reference/match.ts";
import type { CLOSE_REASONS, CONTACT_STATES } from "./pairs.ts";

// The registry's side of the doors: opening two of them, sending one letter through both, and closing them.
// Two homes can't change in one step, so every step may be repeated, and whatever is over is closed again at the end.

export const SIDES = ["asker", "listed"] as const;
type Side = (typeof SIDES)[number];
type State = (typeof CONTACT_STATES)[number];
type Reason = (typeof CLOSE_REASONS)[number];
type Doors = { asker_home: HomeId; asker_door_id: string; listed_home: HomeId; listed_door_id: string };
export type Contact = Doors & { [Term in TermName]: Terms[Term] | null } & {
  id: string; question_id: string; child_id: string; state: State; close_reason: Reason | null; changed_at: Date;
  world_id: string; world_ends: Date; asked_signs: string[]; listed_signs: string[]; listed_sample: string;
};

/** A contact with all that its two homes have to be told. One whose question is over is not there, and no question outlives its visit. */
export const contactOf = async (db: Queryable, id: string, world?: World): Promise<Contact | undefined> => (await db.query<Contact>(
  `SELECT k.*, q.world_id, w.expires_at AS world_ends, q.home_id AS asker_home, q.signs AS asked_signs, c.home_id AS listed_home, c.home_sample_id AS listed_sample, c.signs AS listed_signs
   FROM contacts k JOIN questions q ON q.id = k.question_id JOIN worlds w ON w.id = q.world_id JOIN children c ON c.id = k.child_id
   WHERE k.id = $1 AND ($2::uuid IS NULL OR w.id = $2) AND q.expires_at > now()`, [id, world?.id ?? null])).rows[0];

/** Longer than the work can take: three steps of eight seconds. Only a run that died leaves a contact busy that long. */
export const LEASE = "now() + interval '40 seconds'";

/** Both doors have to be closed. This is remembered until both homes have confirmed it. The count only ever goes up, so an answer to an earlier try never passes for an answer to this one. */
const oweClosing = (tx: Queryable, { asker_door_id, asker_home, listed_door_id, listed_home }: Doors) => tx.query(
  "INSERT INTO door_closings (door_id, home_id) VALUES ($1, $2), ($3, $4) ON CONFLICT (door_id) DO UPDATE SET attempts = door_closings.attempts + 1", [asker_door_id, asker_home, listed_door_id, listed_home]);

/** Tells homes to close doors, the oldest first. A door that somebody else is closing right now is left to them, so that two rounds never wait for each other. */
export const closeDoors = async (site: Site, requestId: string, { doors, most = 10, signal }: { doors?: string[]; most?: number; signal?: AbortSignal } = {}): Promise<number> => {
  const { rows } = await site.db.query<{ door_id: string; home_id: HomeId; attempts: number }>(
    `WITH due AS MATERIALIZED (SELECT door_id FROM door_closings WHERE $1::uuid[] IS NULL OR door_id = ANY($1) ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED)
     UPDATE door_closings c SET attempts = attempts + 1 FROM due WHERE c.door_id = due.door_id RETURNING c.door_id, home_id, attempts`, [doors ?? null, most]);
  await Promise.all(rows.map(async ({ door_id, home_id, attempts }) => {
    const reply = await callSite(site, { to: home_id, method: "POST", route: "/doors/:id/close", id: door_id, body: {}, requestId, ...(signal ? { signal } : {}) });
    // Another number of attempts means that this door had to be closed once more while the home was answering.
    if (reply?.status === 204) await site.db.query("DELETE FROM door_closings WHERE door_id = $1 AND attempts = $2", [door_id, attempts]);
  }));
  return rows.length;
};

/** Closes doors after the answer has gone out. What fails here is still in the table, for the desk and the nightly round. */
export const closeBehind = (site: Site, requestId: string, doors: string[]): void => {
  if (doors.length) waitUntil(closeDoors(site, requestId, { doors }).catch(() => {}));
};
export const doorsOf = ({ asker_door_id, listed_door_id }: Doors): string[] => [asker_door_id, listed_door_id];

/** Ends a contact that is in one of these states. False when it is not. */
export const endContact = async (tx: Queryable, contact: Contact, reason: Reason, from: State[]): Promise<boolean> => {
  const { rowCount } = await tx.query("UPDATE contacts SET state = 'closed', close_reason = $2, busy_until = NULL, changed_at = now() WHERE id = $1 AND state = ANY($3)", [contact.id, reason, from]);
  if (rowCount) await oweClosing(tx, contact);
  return rowCount === 1;
};

/**
 * For a question that is about to go, together with its contacts. A letter that both families have stays with them.
 * One statement, whether or not there is anything to close: a second one would take longer, and an asking home could read that from the clock.
 */
export const endTalks = async (tx: Queryable, question_id: string): Promise<string[]> => (await tx.query<{ door_id: string }>(
  `WITH talks AS (SELECT k.asker_door_id, k.listed_door_id, q.home_id AS asker_home, c.home_id AS listed_home FROM contacts k JOIN questions q ON q.id = k.question_id JOIN children c ON c.id = k.child_id
     WHERE q.id = $1 AND k.state NOT IN ('sent', 'closed') FOR UPDATE OF k)
   INSERT INTO door_closings (door_id, home_id) SELECT asker_door_id, asker_home FROM talks UNION ALL SELECT listed_door_id, listed_home FROM talks
   ON CONFLICT (door_id) DO UPDATE SET attempts = door_closings.attempts + 1 RETURNING door_id`, [question_id])).rows.map(({ door_id }) => door_id);

const problemIn = (reply: Reply | undefined): string | undefined => (reply && reply.status >= 400 ? reply.body?.type?.replace("/problems/", "") : undefined);
export const isGone = (reply: Reply | undefined): boolean => reply?.status === 410;
const refuses = (reply: Reply | undefined) => ["terms-not-accepted", "too-many-proposals"].includes(problemIn(reply) ?? "");

type Outcome = "done" | "gone" | "refused" | "unclear";
/** What the answers to one step mean. A door that is closed outweighs a refusal, and a refusal outweighs no answer. */
const outcomeOf = (replies: (Reply | undefined)[]): Outcome =>
  replies.some(isGone) ? "gone" : replies.some(refuses) ? "refused" : replies.every(reply => reply && reply.status < 300) ? "done" : "unclear";

/** Writes down how the work ended and lets go of the contact, all in one step. Returns its new state, or nothing when it was over before the work was. */
const settle = (site: Site, contact: Contact, outcome: Outcome, first: boolean): Promise<State | undefined> => transaction(site.db, async tx => {
  const { rows: [now] } = await tx.query<{ state: State }>("SELECT state FROM contacts WHERE id = $1 FOR UPDATE", [contact.id]);
  if (now?.state !== contact.state) {
    // The coordinator has stopped, or the family took its question back. A door that this work opened a moment ago must not stay open.
    if (!now || now.state === "closed") await oweClosing(tx, contact);
    return;
  }
  // Going back to talking is only safe on the first try. On a later one the first home may already have opened its letter.
  if (outcome === "gone" || (outcome === "refused" && !first)) {
    await endContact(tx, contact, outcome === "gone" ? "taken_back" : "no_common_terms", [now.state]);
    return "closed";
  }
  const next = outcome === "refused" || (outcome === "done" && now.state === "opening") ? "talking" : outcome === "done" ? "sent" : now.state;
  await tx.query(`UPDATE contacts SET state = $2, busy_until = NULL, changed_at = now()${next === "talking" ? TERM_NAMES.map(term => `, ${term} = NULL`).join("") : ""} WHERE id = $1`, [contact.id, next]);
  return next;
});

/**
 * Does what a contact is waiting for. Whoever calls this holds its lease, so nobody else does the same.
 * Both homes hold the letter before either opens it. The asking family's opens first: if that family has just taken its question back,
 * the other family never receives anything.
 */
export const workOn = async (site: Site, id: string, requestId: string, { first = false, signal }: { first?: boolean; signal?: AbortSignal } = {}): Promise<Problem | undefined> => {
  const contact = await contactOf(site.db, id);
  if (contact?.state !== "opening" && contact?.state !== "sending") return;
  let replies: (Reply | undefined)[] = [], outcome = "done" as Outcome;
  const tell = (side: Side, method: "PUT" | "POST", route: string, body: object) => callSite(site, { to: contact[`${side}_home`], method, route, id: contact[`${side}_door_id`], body, requestId, ...(signal ? { signal } : {}) });
  const step = async (...calls: (() => Promise<Reply | undefined>)[]) => { if (outcome === "done") outcome = outcomeOf(replies = await Promise.all(calls.map(call => call()))); };

  if (contact.state === "opening") {
    const world = { id: contact.world_id, expires_at: contact.world_ends.toISOString() }, lock = (side: Side) => sha256(site.keys.doorSecret(contact[`${side}_door_id`])).toString("base64url");
    await step(() => tell("asker", "PUT", "/doors/:id", { world, side: "asker", question_id: contact.question_id, token_hash: lock("asker") }));
    await step(() => tell("listed", "PUT", "/doors/:id", { world, side: "listed", sample_id: contact.listed_sample, token_hash: lock("listed") }));
  } else {
    const terms = termsOf(contact), { shared_signs } = sideBySide(REFERENCE, contact.asked_signs, contact.listed_signs);
    await step(...SIDES.map(side => () => tell(side, "PUT", "/doors/:id/letter", { terms, shared_signs })));
    const [askers, listeds] = replies.map(reply => reply?.body?.share);
    await step(() => tell("asker", "POST", "/doors/:id/open", { terms, other: listeds }));
    await step(() => tell("listed", "POST", "/doors/:id/open", { terms, other: askers }));
  }

  const state = await settle(site, contact, outcome, first);
  if (state === undefined || state === "closed") closeBehind(site, requestId, doorsOf(contact));
  if (outcome !== "refused" || state !== "talking") return;
  const errors = SIDES.flatMap((side, n) => problemIn(replies[n]) === "terms-not-accepted" ? (replies[n]!.body.errors as FieldProblem[]).map(({ field, problem }) => ({ field: `${side}.${field}`, problem })) : []);
  return errors.length ? new Problem("terms-not-accepted", { errors }) : new Problem("too-many-proposals");
};

/** Goes on with contacts that stopped halfway and that nobody is working on. */
export const carryOn = async (site: Site, requestId: string, { world, id, most = 10, signal }: { world?: string; id?: string; most?: number; signal?: AbortSignal } = {}): Promise<number> => {
  const { rows } = await site.db.query<{ id: string }>(
    `WITH idle AS MATERIALIZED (
       SELECT k.id FROM contacts k JOIN questions q ON q.id = k.question_id
       WHERE k.state IN ('opening', 'sending') AND (k.busy_until IS NULL OR k.busy_until < now()) AND ($1::uuid IS NULL OR q.world_id = $1) AND ($2::uuid IS NULL OR k.id = $2)
       ORDER BY k.changed_at LIMIT $3 FOR UPDATE OF k SKIP LOCKED)
     UPDATE contacts SET busy_until = ${LEASE} FROM idle WHERE contacts.id = idle.id RETURNING contacts.id`, [world ?? null, id ?? null, most]);
  await Promise.all(rows.map(({ id }) => workOn(site, id, requestId, signal ? { signal } : {})));
  return rows.length;
};

const LOOK_SECONDS = 4;
/** What was left undone is tried again whenever a coordinator looks, but nobody waits longer than a few seconds for it. */
export const catchUp = async (site: Site, world: World, requestId: string): Promise<void> => {
  const signal = AbortSignal.timeout(LOOK_SECONDS * 1000);
  await Promise.all([carryOn(site, requestId, { world: world.id, signal }), closeDoors(site, requestId, { signal })]);
};
