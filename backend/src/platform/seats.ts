import { createRoute, z } from "@hono/zod-openapi";
import { randomBytes, randomUUID } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { transaction, type Queryable } from "./db.ts";
import { SITE_IDS, isRegistryId } from "./directory.ts";
import { answer, body, jsonOnly, refusals, router, smallBody, type Env } from "./http.ts";
import { sha256 } from "./keys.ts";
import type { Limits } from "./limits.ts";
import { PASS_SECONDS, readPass, roleBehind, signPass } from "./passes.ts";
import { Problem } from "./problem.ts";
import { addressOf, limited, spend } from "./rate.ts";
import type { Site } from "./site.ts";
import { openWorld, type World } from "./worlds.ts";

export type Role = "family" | "coordinator" | "reviewer";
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

const takeSeat = async (tx: Queryable, seat: Seat): Promise<string> => {
  const token = randomBytes(32).toString("base64url");
  await tx.query(`INSERT INTO seats (token_hash, world_id, role) VALUES ($1, $2, $3)`, [sha256(token), seat.world.id, seat.role]);
  return token;
};

const samePage = (site: Site): MiddlewareHandler<Env> => async (c, next) => {
  if (c.req.header("origin") !== site.origin) throw new Problem("origin-not-allowed");
  await next();
};

/** Size, seat, limit, page: the same order everywhere, before the shape of the request is looked at. A reviewer of the blind review only reaches what is opened for reviewers. */
export const seated = (site: Site, limit: keyof Limits, { writes = false, reviewers = false } = {}): MiddlewareHandler<Env>[] => [
  smallBody,
  async (c, next) => {
    const seat = await seatOf(c, site);
    if (!seat) throw new Problem("no-seat");
    if (seat.role === "reviewer" && !reviewers) throw new Problem("not-found");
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

  /** Every pass that does not work gets the same answer, so trying tells nothing. */
  const seatFromPass = async (c: Context, token: string): Promise<{ seat: Seat; token: string }> => {
    const read = readPass(site, token), taken = read && await transaction(site.db, async tx => {
      const { pass: { id, exp, kind, world }, role } = read;
      if (kind === "visitor" && !(await tx.query("INSERT INTO used_passes (pass_id, expires_at) VALUES ($1, to_timestamp($2)) ON CONFLICT (pass_id) DO NOTHING", [id, exp])).rowCount) return;
      const here = await openWorld(tx, site, { id: world.id, kind, expiresAt: new Date(world.expires_at) });
      return here && { seat: { world: here, role }, token: await takeSeat(tx, { world: here, role }) };
    });
    if (!taken) { await spend(site, "refused", addressOf(c, site)); throw new Problem("pass-not-valid"); }
    return taken;
  };

  return app.openapi(createRoute({
    method: "post", path: "/seats", tags: ["Every site"], summary: "Take a seat: every page calls this when it loads",
    middleware: [smallBody, samePage(site), jsonOnly] as const,
    request: body(z.strictObject({ fresh: z.literal(true).optional(), pass: z.string().max(2000).optional() }).refine(({ fresh, pass }) => !fresh || pass === undefined, "ask for a new world or use a pass, not both")),
    responses: { 200: answer(SeatShape, "The seat this browser already has, or the one its pass leads to"), 201: answer(SeatShape, "A new, empty world"), ...refusals("pass-not-valid", "origin-not-allowed", "payload-too-large", "rate-limited") },
  }), async c => {
    const { fresh, pass } = c.req.valid("json");
    if (pass !== undefined) {
      const { seat, token } = await seatFromPass(c, pass);
      giveCookie(c, token, seat);
      return c.json(shown(seat), 200);
    }
    const current = fresh ? undefined : await seatOf(c, site);
    if (current) return c.json(shown(current), 200);
    await spend(site, "newWorlds", addressOf(c, site));
    const seat: Seat = { world: { id: randomUUID(), kind: "visitor", expiresAt: new Date(Date.now() + WORLD_HOURS * 3_600_000) }, role: site.kind === "home" ? "family" : "coordinator" };
    const token = await transaction(site.db, async tx => { await openWorld(tx, site, seat.world); return takeSeat(tx, seat); });
    giveCookie(c, token, seat);
    return c.json(shown(seat), 201);
  }).openapi(createRoute({
    method: "post", path: "/passes", tags: ["Every site"], summary: "A link that takes this browser to another site, into the same world",
    middleware: seated(site, "passes", { writes: true }), request: body(z.strictObject({ to: z.enum(SITE_IDS) })),
    responses: { 200: answer(z.object({ url: z.url(), expires_at: z.iso.datetime() }), "Works once, within five minutes"), ...refusals("no-seat", "origin-not-allowed", "payload-too-large", "pass-not-offered", "rate-limited") },
  }), async c => {
    const { to } = c.req.valid("json"), { world } = c.get("seat"), { directory, environment } = site.config, exp = Math.floor(Date.now() / 1000) + PASS_SECONDS;
    if (!roleBehind(site.id, to, "visitor")) throw new Problem("pass-not-offered");
    const token = signPass(site.keys, { id: randomUUID(), iss: site.id, aud: to, world: { id: world.id, expires_at: world.expiresAt.toISOString() }, kind: "visitor", exp });
    return c.json({ url: `${directory[environment][to].origin}/${isRegistryId(to) ? "desk/" : ""}#pass=${token}`, expires_at: new Date(exp * 1000).toISOString() }, 200);
  });
};
