import { createRoute, z } from "@hono/zod-openapi";
import policies from "../../../sites/policies.js";
import type { RegistryId } from "../platform/directory.ts";
import { answer, refusals, router } from "../platform/http.ts";
import { sha256 } from "../platform/keys.ts";
import { PolicyVersion } from "../platform/shapes.ts";
import type { Site } from "../platform/site.ts";
import { TermListsShape, type TermLists } from "../platform/terms.ts";

/** The rules in a form that can be compared side by side. */
export const RulesShape = z.object({
  version: PolicyVersion, language: z.string(), min_signs: z.number(),
  facts: z.object({ keeps_question_days: z.number(), readers: z.array(z.enum(["coordinators", "researchers"])), research_use: z.enum(["never", "asks_first", "included"]), shares_outside: z.enum(["never", "companies"]) }),
}).openapi("Rules");
const PolicyShape = RulesShape.extend({
  registry_id: z.string(), name: z.string(), demo: z.literal(true), demo_note: z.string(), contact_options: TermListsShape,
  sections: z.array(z.object({ id: z.string(), title: z.string(), text: z.string(), title_en: z.string(), text_en: z.string() })),
}).openapi("Policy");

type PolicyFile = Omit<z.infer<typeof RulesShape>, "version"> & { contact_options: TermLists; sections: { id: string; title: string; text: string; title_en?: string; text_en?: string }[] };

/** A new version is a new text: a family agreed to the one it saw, so a question under another version is refused. */
const POLICIES = Object.fromEntries(Object.entries(policies as Record<RegistryId, PolicyFile>).map(([id, file]) => [id, {
  ...file, version: sha256(JSON.stringify(file)).toString("hex").slice(0, 8),
  sections: file.sections.map(part => ({ ...part, title_en: part.title_en ?? part.title, text_en: part.text_en ?? part.text })),
}]));
export const policyOf = (site: Site) => POLICIES[site.id]!;

const DEMO_NOTE = "Demo registry. Every question sent here can no longer be read after 72 hours and is deleted within a day after that.";

export const policyRoutes = (site: Site) => router().openapi(createRoute({
  method: "get", path: "/policy", tags: ["Registries"], summary: "What this registry does with a question",
  responses: { 200: answer(PolicyShape, "The rules, in the registry's own language and in English"), ...refusals() },
}), c => c.json({ registry_id: site.id, name: site.name, demo: true as const, demo_note: DEMO_NOTE, ...policyOf(site) }, 200));
