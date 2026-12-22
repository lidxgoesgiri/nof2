import type { Context, MiddlewareHandler } from "hono";
import type { Env } from "./http.ts";
import type { Limit, Limits } from "./limits.ts";
import { Problem } from "./problem.ts";
import type { Site } from "./site.ts";

/** Counts one use. Returns the seconds to wait when the limit is passed. */
export const countUse = async (site: Site, bucket: string, { max, seconds }: Limit): Promise<number | undefined> => {
  const { rows: [row] } = await site.db.query<{ hits: number; wait: number }>(
    `INSERT INTO rate_counters (bucket, window_start) VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2::int) * $2::int))
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_counters.hits + 1
     RETURNING hits, ceil(extract(epoch FROM window_start) + $2::int - extract(epoch FROM now()))::int AS wait`, [bucket, seconds]);
  return row!.hits > max ? Math.max(1, row!.wait) : undefined;
};

/** The visitor's address, masked. Only Vercel's own header is trusted; on this computer everyone is one visitor. */
export const addressOf = (c: Context, site: Site): string =>
  site.keys.maskAddress((site.config.environment === "production" && c.req.header("x-vercel-forwarded-for")?.split(",")[0]?.trim()) || "local");

export const spend = async (site: Site, name: keyof Limits, who: string): Promise<void> => {
  const wait = await countUse(site, `${name}:${who}`, site.config.limits[name]);
  if (wait !== undefined) throw new Problem("rate-limited", { retryAfter: wait });
};

export const limited = (site: Site, name: keyof Limits): MiddlewareHandler<Env> => async (c, next) => { await spend(site, name, addressOf(c, site)); await next(); };
