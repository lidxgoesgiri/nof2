import { createRoute, z } from "@hono/zod-openapi";
import { REGISTRY_IDS, type RegistryId } from "../platform/directory.ts";
import { answer, refusals, router } from "../platform/http.ts";
import { seated } from "../platform/seats.ts";
import { Id, SignShape } from "../platform/shapes.ts";
import type { Site } from "../platform/site.ts";
import { TermsShape, termsOf, type Terms } from "../platform/terms.ts";
import { REFERENCE } from "../reference/data.ts";
import { SampleId } from "./samples.ts";

const LetterShape = z.object({
  id: Id, registry_id: z.enum(REGISTRY_IDS), registry_name: z.string(), side: z.enum(["asker", "listed"]), sample_id: SampleId, terms: TermsShape, shared_signs: z.array(SignShape),
  other: z.object({ first_name: z.string().nullable(), country: z.string().nullable() }), opened_at: z.iso.datetime(),
}).openapi("Letter");
type Row = Terms & { id: string; registry_id: RegistryId; side: "asker" | "listed"; sample_id: string; shared_signs: string[]; other_first_name: string | null; other_country: string | null; opened_at: Date };

export const letterRoutes = (site: Site) => router().openapi(createRoute({
  method: "get", path: "/letters", tags: ["Homes"], summary: "The letters this family may read, newest first", middleware: seated(site, "seated"),
  responses: { 200: answer(z.object({ letters: z.array(LetterShape) }), "Only letters that are open. One that is still waiting is not mentioned"), ...refusals("no-seat", "rate-limited") },
}), async c => {
  const { rows } = await site.db.query<Row>("SELECT d.id, d.registry_id, d.side, d.sample_id, l.* FROM doors d JOIN letters l ON l.door_id = d.id WHERE d.world_id = $1 AND d.state = 'opened' ORDER BY l.opened_at DESC, d.id", [c.get("seat").world.id]);
  return c.json({ letters: rows.map(row => ({
    id: row.id, registry_id: row.registry_id, registry_name: site.config.directory.sites[row.registry_id].name, side: row.side, sample_id: row.sample_id, terms: termsOf(row),
    shared_signs: row.shared_signs.map(REFERENCE.sign), other: { first_name: row.other_first_name, country: row.other_country }, opened_at: row.opened_at.toISOString(),
  })) }, 200);
});
