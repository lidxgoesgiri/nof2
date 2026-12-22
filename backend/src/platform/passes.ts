import { z } from "@hono/zod-openapi";
import { isRegistryId, SITE_IDS, type SiteId } from "./directory.ts";
import { verifyWith, type SiteKeys } from "./keys.ts";
import type { Role } from "./seats.ts";
import { Id } from "./shapes.ts";
import type { Site } from "./site.ts";

/** Lets a browser that has a seat at one site take one at another site, in the same world. It travels behind the # of a link. */
const PassShape = z.strictObject({
  id: Id, iss: z.enum(SITE_IDS), aud: z.enum(SITE_IDS), world: z.strictObject({ id: Id, expires_at: z.iso.datetime() }),
  kind: z.enum(["visitor", "review"]), exp: z.int(),
});
export type Pass = z.infer<typeof PassShape>;

const HOUR = 3_600_000, LONGEST = { visitor: 73 * HOUR, review: 22 * 24 * HOUR };
export const PASS_SECONDS = 300;

/** Who a pass makes you follows from where it leads. The pass itself does not say it. */
export const roleBehind = (from: SiteId, to: SiteId, kind: Pass["kind"]): Role | undefined => {
  if (kind === "review") return from === "reg-1" && to === "reg-1" ? "reviewer" : undefined;
  if (from === "home-a" && isRegistryId(to)) return "coordinator";
  return isRegistryId(from) && to === "home-b" ? "family" : undefined;
};

const signedText = (payload: string) => `nof2-pass-v1\n${payload}`;
export const signPass = (keys: SiteKeys, pass: Pass): string => {
  const payload = Buffer.from(JSON.stringify(pass)).toString("base64url");
  return `${payload}.${keys.sign(signedText(payload))}`;
};

const parsed = (payload: string): unknown => { try { return JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { return undefined; } };

/** The pass behind a token, when a site of the directory signed it for this one and it still holds. */
export const readPass = (site: Site, token: string): { pass: Pass; role: Role } | undefined => {
  const [payload = "", signature = "", ...rest] = token.split("."), { data: pass } = PassShape.safeParse(parsed(payload));
  if (rest.length || !pass || !verifyWith(site.config.directory[site.config.environment][pass.iss].public_key, signedText(payload), signature)) return;
  const role = pass.aud === site.id ? roleBehind(pass.iss, pass.aud, pass.kind) : undefined, now = Date.now(), end = Date.parse(pass.world.expires_at);
  return role && pass.exp * 1000 > now && end > now && end <= now + LONGEST[pass.kind] ? { pass, role } : undefined;
};
