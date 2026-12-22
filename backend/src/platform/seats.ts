import { createRoute, z } from "@hono/zod-openapi";
import { randomBytes, randomUUID } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { transaction, type Queryable } from "./db.ts";
import { answer, body, jsonOnly, refusals, router, smallBody, type Env } from "./http.ts";
import { sha256 } from "./keys.ts";
import type { Limits } from "./limits.ts";
import { Problem } from "./problem.ts";
import { addressOf, limited, spend } from "./rate.ts";
import type { Site } from "./site.ts";

export type Role = "family" | "coordinator" | "reviewer";
export type World = { id: string; kind: "visitor" | "review"; expiresAt: Date };
/** What a visitor may touch here: one world, in one role. */
export type Seat = { world: World; role: Role };

const WORLD_HOURS = 72;
const cookieName = (site: Site) => `seat-${site.id}`;

/** The seat of the browser that asks, as long as its world lasts. */
export const seatOf = async (c: Context, site: Site): Promise<Seat | undefined> => {
  const token = getCookie(c, cookieName(site));
  if (!token) return;
  const { rows: [row] } = await site.db.query<{ id: string; kind: World["kind"]; role: Role; expires_at: Date }>(
    `SELECT w.id, w.kind, s.role, w.expires_at FROM seats s JOIN worlds w ON w.id = s.world_id WHERE s.token_hash = $1 AND w.expires_at > now()`, [sha256(token)]);
  return row && { world: { id: row.id, kind: row.kind, expiresAt: row.expires_at }, role: row.role };
};

/** Makes a world. A world that another site already made here is left as it is. */
export const createWorld = async (tx: Queryable, _site: Site, { id, kind, expiresAt }: World): Promise<void> => {
  await tx.query(`INSERT INTO worlds (id, kind, expires_at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`, [id, kind, expiresAt]);
};

const takeSeat = async (tx: Queryable, seat: Seat): Promise<string> => {
  const token = randomBytes(32).toString("base64url");
  await tx.query(`INSERT INTO seats (token_hash, world_id, role) VALUES ($1, $2, $3)`, [sha256(token), seat.world.id, seat.role]);
  return token;
};

const samePage = (site: Site): MiddlewareHandler<Env> => async (c, next) => {
  if (c.req.header("origin") !== site.origin) throw new Problem("origin-not-allowed");
  await next();
};

/** Size, seat, limit, page: the same order everywhere, before the shape of the request is looked at. */
export const seated = (site: Site, limit: keyof Limits, { writes = false } = {}): MiddlewareHandler<Env>[] => [
  smallBody,
  async (c, next) => {
    const seat = await seatOf(c, site);
    if (!seat) throw new Problem("no-seat");
    c.set("seat", seat);
    await next();
  },
  limited(site, limit),
  ...(writes ? [samePage(site), jsonOnly] : []),
];

const SeatShape = z.object({
  site_id: z.string(), kind: z.enum(["visitor", "review"]), role: z.enum(["family", "coordinator", "reviewer"]), expires_at: z.iso.datetime(),
}).openapi("Seat");

export const seatRoutes = (site: Site) => {
  const app = router();
  const shown = ({ world, role }: Seat) => ({ site_id: site.id, kind: world.kind, role, expires_at: world.expiresAt.toISOString() });
  const giveCookie = (c: Context, token: string, { world }: Seat) => setCookie(c, cookieName(site), token, {
    httpOnly: true, sameSite: "Strict", path: "/api", secure: site.config.environment === "production", maxAge: Math.floor((world.expiresAt.getTime() - Date.now()) / 1000),
  });

  return app.openapi(createRoute({
    method: "post", path: "/seats", tags: ["Every site"], summary: "Take a seat: every page calls this when it loads",
    middleware: [smallBody, samePage(site), jsonOnly] as const,
    request: body(z.strictObject({ fresh: z.literal(true).optional() })),
    responses: { 200: answer(SeatShape, "The seat this browser already has"), 201: answer(SeatShape, "A new, empty world"), ...refusals("origin-not-allowed", "payload-too-large", "rate-limited") },
  }), async c => {
    const { fresh } = c.req.valid("json");
    const current = fresh ? undefined : await seatOf(c, site);
    if (current) return c.json(shown(current), 200);
    await spend(site, "newWorlds", addressOf(c, site));
    const seat: Seat = { world: { id: randomUUID(), kind: "visitor", expiresAt: new Date(Date.now() + WORLD_HOURS * 3_600_000) }, role: site.kind === "home" ? "family" : "coordinator" };
    const token = await transaction(site.db, async tx => { await createWorld(tx, site, seat.world); return takeSeat(tx, seat); });
    giveCookie(c, token, seat);
    return c.json(shown(seat), 201);
  });
};
