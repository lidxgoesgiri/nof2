import { createRoute, z } from "@hono/zod-openapi";
import measured from "../../data/measure.json" with { type: "json" };
import knownPapers from "../../data/papers.json" with { type: "json" };
import { transaction } from "../platform/db.ts";
import { answer, body, refusals, router } from "../platform/http.ts";
import { Problem } from "../platform/problem.ts";
import { seated } from "../platform/seats.ts";
import { Id, Source } from "../platform/shapes.ts";
import type { Site } from "../platform/site.ts";
import type { World } from "../platform/worlds.ts";
import { REFERENCE } from "../reference/data.ts";
import { sideBySide } from "../reference/match.ts";
import { CLOSE_REASONS, CONTACT_STATES, lookAt, VERDICTS, type Pair } from "./pairs.ts";

const ChildId = z.string().regex(/^[a-z0-9-]{3,40}$/);
const SignShape = z.object({ id: z.string(), name: z.string(), plain: z.string().nullable() }).openapi("Sign");
const VerdictShape = z.object({ verdict: z.enum(VERDICTS), comment: z.string().nullable(), decided_at: z.iso.datetime() }).openapi("Verdict");
const ContactStateShape = z.object({ id: Id, state: z.enum(CONTACT_STATES), close_reason: z.enum(CLOSE_REASONS).nullable() }).openapi("ContactState");
const PaperShape = z.object({ pmid: z.string(), title: z.string(), diagnosis: z.string() }).openapi("Paper");

const DeskShape = z.object({
  registry: z.object({ id: z.string(), name: z.string() }), children: z.number(), reference_version: z.string(),
  rule: z.object({ true_pairs_flagged: z.array(z.number()), wrong_per_question: z.number(), wrong_per_right: z.number() }),
  sealed: z.number(),
  pairs: z.array(z.object({
    question_id: Id, child_id: ChildId, source: Source, received_at: z.iso.datetime(), same: z.number(), close: z.number(), asked: z.number(),
    verdict: VerdictShape.nullable(), contact: ContactStateShape.nullable(),
  })),
  arrivals: z.array(z.object({ child_id: ChildId, label: z.string(), arrived_at: z.iso.datetime().nullable() })),
  review: z.object({ decided: z.number(), total: z.number() }).nullable(),
}).openapi("Desk");

const PairShape = z.object({
  question_id: Id, child_id: ChildId, question: z.object({ source: Source, received_at: z.iso.datetime() }), child: z.object({ source: Source, label: z.string() }),
  signs: z.array(z.object({ ref: z.string(), asked: SignShape, relation: z.enum(["same", "close", "loose"]), listed: SignShape, common: SignShape.nullable(), seen_in: z.number() })),
  only_listed: z.array(SignShape), seen_out_of: z.number(), verdict: VerdictShape.nullable(),
  papers: z.object({ question: PaperShape.nullable(), child: PaperShape.nullable(), same_diagnosis: z.boolean().nullable() }).nullable(),
  contact: ContactStateShape.nullable(),
}).openapi("Pair");

const verdictOf = ({ decided }: Pair) => decided && { verdict: decided.verdict, comment: decided.comment, decided_at: new Date(decided.decided_at).toISOString() };

/** A diagnosis is written as "OMIM:616914 Marfan lipodystrophy syndrome"; papers may name the same disease differently. */
const codeOf = (diagnosis: string) => diagnosis.split(" ")[0];
/** Where the two published cases come from. A made-up child has no paper. */
const papersOf = ({ question, child }: Pair) => {
  const known = question.pmid ? (knownPapers as Record<string, { title: string; diagnosis: string }>)[question.pmid] : undefined;
  const asked = known ? { pmid: question.pmid!, ...known } : null;
  const listed = child.pmid ? { pmid: child.pmid, title: child.paper_title!, diagnosis: child.published_diagnosis! } : null;
  return { question: asked, child: listed, same_diagnosis: asked && listed && codeOf(asked.diagnosis) === codeOf(listed.diagnosis) };
};

const pairOf = async (site: Site, world: World, questionId: string, childId: string) => {
  const { questions, pairs } = await lookAt(site.db, world), pair = pairs.find(({ question, child }) => question.id === questionId && child.id === childId);
  if (!pair) throw new Problem("not-found");
  const { question, child, decided } = pair, { signs, only_listed } = sideBySide(REFERENCE, question.signs, child.signs), { sign } = REFERENCE;
  // A blind review stays blind until its last pair: one opened paper would teach the reviewer something about the next.
  const mayRead = world.kind === "review" ? questions.every(one => one.decided.length) : decided !== null;
  return {
    question_id: question.id, child_id: child.id, question: { source: question.source, received_at: question.received_at.toISOString() }, child: { source: child.source, label: child.label },
    signs: signs.map(row => ({ ...row, asked: sign(row.asked), listed: sign(row.listed), common: row.common === null ? null : sign(row.common) })),
    only_listed: only_listed.map(sign), seen_out_of: REFERENCE.children,
    verdict: verdictOf(pair), papers: mayRead ? papersOf(pair) : null, contact: decided?.contact ?? null,
  };
};

const decide = (site: Site, world: World, questionId: string, childId: string, verdict: string, comment: string | null) => transaction(site.db, async tx => {
  // Another verdict on this question, and the opening of a contact, wait here for each other.
  await tx.query("SELECT 1 FROM questions WHERE id = $1 AND world_id = $2 FOR UPDATE", [questionId, world.id]);
  const pair = (await lookAt(tx, world)).pairs.find(({ question, child }) => question.id === questionId && child.id === childId);
  if (!pair) throw new Problem("not-found");
  if (pair.decided?.verdict === verdict && pair.decided.comment === comment) return;
  if (pair.decided && world.kind === "review") throw new Problem("already-decided");
  if (pair.decided?.contact) throw new Problem("contact-exists");
  await tx.query(`INSERT INTO verdicts (question_id, child_id, verdict, comment) VALUES ($1, $2, $3, $4)
    ON CONFLICT (question_id, child_id) DO UPDATE SET verdict = EXCLUDED.verdict, comment = EXCLUDED.comment, decided_at = now()`, [questionId, childId, verdict, comment]);
});

/** Lets a child of the demo join the list, in this visit only. */
const arrive = async (site: Site, world: World, childId: string) => {
  await site.db.query("INSERT INTO arrivals (world_id, child_id) SELECT $1, id FROM children WHERE id = $2 AND arrives_later ON CONFLICT (world_id, child_id) DO NOTHING", [world.id, childId]);
  const { rows: [arrival] } = await site.db.query<{ arrived_at: Date }>("SELECT arrived_at FROM arrivals WHERE world_id = $1 AND child_id = $2", [world.id, childId]);
  if (!arrival) throw new Problem("not-found");
  return { child_id: childId, arrived_at: arrival.arrived_at.toISOString() };
};

export const deskRoutes = (site: Site) => {
  const app = router(), tags = ["Registries, for coordinators"], ofPair = z.strictObject({ question_id: Id, child_id: ChildId });
  return app.openapi(createRoute({
    method: "get", path: "/desk", tags, summary: "The pairs that need a look, and how many questions stay sealed", middleware: seated(site, "seated", { reviewers: true }),
    responses: { 200: answer(DeskShape, "The desk of this visit"), ...refusals("no-seat", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat"), { children, later, questions, pairs } = await lookAt(site.db, world);
    return c.json({
      registry: { id: site.id, name: site.name }, children: children.length, reference_version: REFERENCE.version, rule: measured.rule,
      sealed: questions.length - new Set(pairs.map(({ question }) => question.id)).size,
      pairs: pairs.map(pair => {
        const { question, child, decided } = pair, { same, close, asked } = sideBySide(REFERENCE, question.signs, child.signs);
        return { question_id: question.id, child_id: child.id, source: question.source, received_at: question.received_at.toISOString(), same, close, asked, verdict: verdictOf(pair), contact: decided?.contact ?? null };
      }),
      arrivals: later.map(({ id, label, arrived_at }) => ({ child_id: id, label, arrived_at: arrived_at?.toISOString() ?? null })),
      review: world.kind === "review" ? { decided: questions.filter(({ decided }) => decided.length).length, total: questions.length } : null,
    }, 200);
  }).openapi(createRoute({
    method: "get", path: "/desk/pairs/{question_id}/{child_id}", tags, summary: "One pair, sign by sign. Its papers open after the verdict", middleware: seated(site, "seated", { reviewers: true }), request: { params: ofPair },
    responses: { 200: answer(PairShape, "The pair"), ...refusals("no-seat", "not-found", "rate-limited") },
  }), async c => {
    const { question_id, child_id } = c.req.valid("param");
    return c.json(await pairOf(site, c.get("seat").world, question_id, child_id), 200);
  }).openapi(createRoute({
    method: "put", path: "/desk/pairs/{question_id}/{child_id}/verdict", tags, summary: "Decide on a pair", middleware: seated(site, "seated", { writes: true, reviewers: true }),
    request: { params: ofPair, ...body(z.strictObject({ verdict: z.enum(VERDICTS), comment: z.string().trim().min(1).max(500).refine(text => !text.includes("\u0000"), "holds a character that can't be kept").optional() })) },
    responses: { 200: answer(PairShape, "The pair with its verdict"), ...refusals("no-seat", "origin-not-allowed", "not-found", "already-decided", "contact-exists", "payload-too-large", "rate-limited") },
  }), async c => {
    const { question_id, child_id } = c.req.valid("param"), { verdict, comment = null } = c.req.valid("json"), { world } = c.get("seat");
    await decide(site, world, question_id, child_id, verdict, comment);
    return c.json(await pairOf(site, world, question_id, child_id), 200);
  }).openapi(createRoute({
    method: "put", path: "/desk/arrivals/{child_id}", tags, summary: "Let a child that joins later in the demo join now", middleware: seated(site, "seated", { writes: true }),
    request: { params: z.strictObject({ child_id: ChildId }), ...body(z.strictObject({})) },
    responses: { 200: answer(z.object({ child_id: ChildId, arrived_at: z.iso.datetime() }), "On the list, in this visit"), ...refusals("no-seat", "origin-not-allowed", "not-found", "payload-too-large", "rate-limited") },
  }), async c => c.json(await arrive(site, c.get("seat").world, c.req.valid("param").child_id), 200));
};
