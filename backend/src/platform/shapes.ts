import { z } from "@hono/zod-openapi";

// The shapes that more than one endpoint speaks. contract/ is generated from these.

export const Id = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "must be a UUID v4 in small letters");
export const PolicyVersion = z.string().regex(/^[0-9a-f]{8}$/, "must be 8 hexadecimal characters");

export const listOf = <Item extends z.ZodType>(item: Item, min: number, max: number) =>
  z.array(item).min(min).max(max).refine(list => new Set(list).size === list.length, "holds the same value twice");

/** A code of the Human Phenotype Ontology. */
export const SignCode = z.string().regex(/^HP:[0-9]{7}$/, "must look like HP:0000966");
/** What one question may hold. */
export const Signs = listOf(SignCode, 4, 12);
export const SignShape = z.object({ id: z.string(), name: z.string(), plain: z.string().nullable() }).openapi("Sign");
export const Source = z.enum(["fictional", "published"]);

const VISIT_HOURS = 73;
/** A visitor's private copy of the demo, as another site names it. It can't outlive a visit. */
export const WorldRef = z.strictObject({
  id: Id,
  expires_at: z.iso.datetime().refine(at => Date.parse(at) > Date.now() && Date.parse(at) <= Date.now() + VISIT_HOURS * 3_600_000, `must be within the next ${VISIT_HOURS} hours`),
}).openapi("World");
