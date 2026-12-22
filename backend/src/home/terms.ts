import { createRoute, z } from "@hono/zod-openapi";
import type { Queryable } from "../platform/db.ts";
import { answer, body, refusals, router } from "../platform/http.ts";
import { Problem } from "../platform/problem.ts";
import { seated } from "../platform/seats.ts";
import type { Site } from "../platform/site.ts";
import { TERM_COLUMNS, TERM_NAMES, TermListsShape, termsOf, type TermLists } from "../platform/terms.ts";
import { SampleId, sampleOf } from "./samples.ts";

/** What a family wishes for a first contact right now: what it changed in this visit, or what its story starts with. */
export const wishesOf = async (db: Queryable, site: Site, world: string, sample_id: string): Promise<{ terms: TermLists; changed_at: Date | null }> => {
  const first = sampleOf(site, sample_id)?.contact_terms;
  if (!first) throw new Problem("not-found");
  const { rows: [changed] } = await db.query<TermLists & { changed_at: Date }>(`SELECT ${TERM_COLUMNS}, changed_at FROM contact_terms WHERE world_id = $1 AND sample_id = $2`, [world, sample_id]);
  return changed ? { terms: termsOf(changed), changed_at: changed.changed_at } : { terms: first, changed_at: null };
};

const WishesShape = z.object({ sample_id: SampleId, terms: TermListsShape, changed_at: z.iso.datetime().nullable() }).openapi("ContactTerms");

export const termRoutes = (site: Site) => {
  const app = router(), route = { path: "/contact-terms/{sample_id}", tags: ["Homes"] }, params = z.strictObject({ sample_id: SampleId });
  const shown = async (world: string, sample_id: string) => {
    const { terms, changed_at } = await wishesOf(site.db, site, world, sample_id);
    return { sample_id, terms, changed_at: changed_at?.toISOString() ?? null };
  };
  return app.openapi(createRoute({
    ...route, method: "get", summary: "What this family accepts for a first contact, the most wanted first", middleware: seated(site, "seated"), request: { params },
    responses: { 200: answer(WishesShape, "changed_at is null as long as nothing was changed in this visit"), ...refusals("no-seat", "not-found", "rate-limited") },
  }), async c => c.json(await shown(c.get("seat").world.id, c.req.valid("param").sample_id), 200)).openapi(createRoute({
    ...route, method: "put", summary: "Change what this family accepts, from the next question at its door on", middleware: seated(site, "seated", { writes: true }),
    request: { params, ...body(z.strictObject({ terms: TermListsShape })) },
    responses: { 200: answer(WishesShape, "Kept for this visit"), ...refusals("no-seat", "origin-not-allowed", "not-found", "payload-too-large", "rate-limited") },
  }), async c => {
    const { world } = c.get("seat"), { sample_id } = c.req.valid("param"), { terms } = c.req.valid("json");
    await wishesOf(site.db, site, world.id, sample_id);
    await site.db.query(`INSERT INTO contact_terms (world_id, sample_id, ${TERM_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (world_id, sample_id) DO UPDATE SET ${TERM_NAMES.map(term => `${term} = EXCLUDED.${term}`).join(", ")}, changed_at = now()`, [world.id, sample_id, ...TERM_NAMES.map(term => terms[term])]);
    return c.json(await shown(world.id, sample_id), 200);
  });
};
