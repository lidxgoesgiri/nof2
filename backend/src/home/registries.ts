import { createRoute, z } from "@hono/zod-openapi";
import { callSite } from "../platform/call.ts";
import { REGISTRY_IDS, type RegistryId } from "../platform/directory.ts";
import { answer, refusals, router } from "../platform/http.ts";
import { seated } from "../platform/seats.ts";
import type { Site } from "../platform/site.ts";
import { RulesShape } from "../registry/policy.ts";

type Rules = z.infer<typeof RulesShape>;
const RegistryShape = z.object({
  id: z.enum(REGISTRY_IDS), name: z.string(), origin: z.url(), agent: z.url(), demo: z.literal(true),
  reachable: z.boolean(), policy: RulesShape.nullable(),
}).openapi("Registry");

export const registryRoutes = (site: Site) => {
  const read = new Map<RegistryId, { rules: Rules; until: number }>();
  /** An answer is remembered for a minute. A failure is not, so a registry that comes back is seen at once. */
  const rulesOf = async (id: RegistryId, fresh: boolean, requestId: string): Promise<Rules | null> => {
    const kept = read.get(id);
    if (!fresh && kept && kept.until > Date.now()) return kept.rules;
    const reply = await callSite(site, { to: id, method: "GET", route: "/policy", requestId });
    const { data: rules } = RulesShape.safeParse(reply?.status === 200 ? reply.body : undefined);
    if (rules) read.set(id, { rules, until: Date.now() + site.config.registryCacheSeconds * 1000 });
    return rules ?? null;
  };

  return router().openapi(createRoute({
    method: "get", path: "/registries", tags: ["Homes"], summary: "The six registries and what each does with a question",
    middleware: seated(site, "askReads"), request: { query: z.strictObject({ fresh: z.literal("1").optional() }) },
    responses: { 200: answer(z.object({ registries: z.array(RegistryShape) }), "A registry that did not answer has no policy and can't be chosen"), ...refusals("no-seat", "rate-limited") },
  }), async c => {
    const fresh = c.req.valid("query").fresh === "1", { sites, [site.config.environment]: places } = site.config.directory;
    return c.json({
      registries: await Promise.all(REGISTRY_IDS.map(async id => {
        const policy = await rulesOf(id, fresh, c.get("requestId")), { name, slug } = sites[id], { origin } = places[id];
        return { id, name, origin, agent: `${origin}/${slug}_front`, demo: true as const, reachable: policy !== null, policy };
      })),
    }, 200);
  });
};
