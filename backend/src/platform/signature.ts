import type { MiddlewareHandler } from "hono";
import { isSiteId, type SiteId } from "./directory.ts";
import { jsonOnly, smallBody, type Env } from "./http.ts";
import { sha256, verifyWith, type SiteKeys } from "./keys.ts";
import { Problem } from "./problem.ts";
import { addressOf, spend } from "./rate.ts";
import type { Site } from "./site.ts";

const CLOCK_SECONDS = 300;

/** One line per fact, so no value can slide into its neighbour. */
const signedText = (method: string, path: string, time: string, from: string, to: string, raw: string | Uint8Array): string =>
  ["nof2-v1", method, path, time, from, to, sha256(raw).toString("base64url")].join("\n");

export const signedHeaders = (keys: SiteKeys, from: SiteId, to: SiteId, method: string, path: string, raw: string): Record<string, string> => {
  const time = String(Math.floor(Date.now() / 1000));
  return { "X-Site": from, "X-Site-Time": time, "X-Site-Signature": keys.sign(signedText(method, path, time, from, to, raw)) };
};

const callerOf = async (site: Site, request: Request): Promise<SiteId | undefined> => {
  const from = request.headers.get("x-site") ?? undefined, time = request.headers.get("x-site-time") ?? "", { pathname, search } = new URL(request.url);
  if (!isSiteId(from) || !/^\d{1,12}$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > CLOCK_SECONDS) return;
  const text = signedText(request.method, pathname + search, time, from, site.id, new Uint8Array(await request.arrayBuffer()));
  return verifyWith(site.config.directory[site.config.environment][from].public_key, text, request.headers.get("x-site-signature") ?? "") ? from : undefined;
};

/** Size, signature, limit. A failed signature counts against the sender's address, never against the site it names. */
export const signedBy = (site: Site, allowed: (id: SiteId) => boolean): MiddlewareHandler<Env>[] => [
  smallBody,
  async (c, next) => {
    const caller = await callerOf(site, new Request(c.req.url, { method: c.req.method, headers: c.req.raw.headers, ...(c.req.method === "GET" || c.req.method === "HEAD" ? {} : { body: await c.req.arrayBuffer() }) }));
    if (!caller || !allowed(caller)) { await spend(site, "refused", addressOf(c, site)); throw new Problem("bad-signature"); }
    await spend(site, "signed", caller);
    c.set("caller", caller);
    await next();
  },
  jsonOnly,
];
