import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { loadConfig, type Config } from "../src/platform/config.ts";
import { DIRECTORY, isRegistryId, isSiteId, type SiteId } from "../src/platform/directory.ts";
import { createSite, type Site } from "../src/platform/site.ts";
import { signedHeaders } from "../src/platform/signature.ts";
import { migrate } from "../scripts/lib/migrate.ts";
import { seedChildren } from "../scripts/lib/seed.ts";
import pg from "pg";

const DATABASE = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:55432/postgres";

// Opening a connection is the slow part, so every site in the tests borrows from one small pool and looks at its own schema.
const connections = new pg.Pool({ connectionString: DATABASE, max: 6, allowExitOnIdle: true });
const poolFor = (schema: string): pg.Pool => {
  const connect = async () => { const client = await connections.connect(); await client.query(`SET search_path TO ${schema}`); return client; };
  const query = async (text: string, values?: unknown[]) => { const client = await connect(); try { return await client.query(text, values); } finally { client.release(); } };
  return { connect, query, end: async () => {} } as unknown as pg.Pool;
};

type Json = any;
export type Answer = { status: number; headers: Headers; body: Json; text: string };
const read = async (response: Response): Promise<Answer> => {
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined };
};

/**
 * Runs the given sites in this process, each with its own tables in a real Postgres, as after `npm run reset`.
 * Requests between sites are signed and checked as they are online; only the wires are missing.
 */
export const startSites = async <Id extends SiteId>(ids: readonly Id[], change: (id: Id) => Partial<Config> = () => ({})) => {
  const run = `t_${randomBytes(5).toString("hex")}`, sites = {} as Record<Id, { site: Site; app: ReturnType<typeof createApp> }>;
  const down = new Set<SiteId>(), log: string[] = [], wire = { before: async (_to: SiteId, _request: Request): Promise<void> => {}, after: async (_to: SiteId, _request: Request): Promise<void> => {} };

  // Nothing else holds on to a request that hangs in here. Collected as garbage, it would never reach its time limit.
  const underway = new Set<Request>();
  const network: typeof fetch = async (input, init) => {
    const request = new Request(input as string, init), origin = new URL(request.url).origin;
    const to = Object.entries(DIRECTORY.local).find(([, site]) => site.origin === origin)?.[0];
    if (!isSiteId(to) || !(to in sites) || down.has(to)) throw new TypeError("fetch failed");
    request.signal.throwIfAborted();
    const gaveUp = new Promise<never>((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true }));
    gaveUp.catch(() => {});
    underway.add(request);
    try {
      await Promise.race([wire.before(to, request.clone()), gaveUp]);
      const response = await sites[to as Id].app.fetch(request.clone());
      await Promise.race([wire.after(to, request), gaveUp]);
      if (request.redirect === "error" && response.status >= 300 && response.status < 400) throw new TypeError("unexpected redirect");
      return response;
    } finally { underway.delete(request); }
  };

  await Promise.all(ids.map(async id => {
    const schema = `${run}_${id.replace("-", "_")}`;
    await connections.query(`CREATE SCHEMA ${schema}`);
    const config: Config = { ...loadConfig({ SITE_ID: id, DATABASE_URL: DATABASE, LLM_API_KEY: "local" }), fetch: network, log: line => { log.push(line); }, ...change(id) };
    const site = createSite(config, poolFor(schema));
    await migrate(site.db, site.kind);
    if (isRegistryId(id)) await seedChildren(site.db, id);
    sites[id] = { site, app: createApp(site) };
  }));

  const origin = (id: SiteId) => DIRECTORY.local[id].origin;
  const send = async (id: Id, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    read(await sites[id].app.request(origin(id) + (path.startsWith("/api/") ? path : `/api/v1${path}`), { method, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }));

  return {
    sites, log, wire, down, send, origin,
    db: (id: Id) => sites[id].site.db,
    /** A browser at one site: keeps its cookie and sends the page's Origin, as a real page does. */
    visitor: (id: Id) => {
      let cookie = "";
      const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
        const answer = await send(id, method, path, body, { ...(cookie ? { Cookie: cookie } : {}), ...(method === "GET" ? {} : { Origin: origin(id) }), ...headers });
        const set = answer.headers.get("set-cookie"); if (set) cookie = set.split(";")[0]!;
        return answer;
      };
      return { call, get: (path: string) => call("GET", path), put: (path: string, body: unknown) => call("PUT", path, body), post: (path: string, body: unknown = {}) => call("POST", path, body), cookie: () => cookie };
    },
    /** One site talking to another, with a real signature. */
    signed: async (from: SiteId, to: Id, method: string, path: string, body?: unknown, change: Record<string, string> = {}) => {
      const raw = body === undefined ? "" : JSON.stringify(body), sender = (sites as Record<string, { site: Site }>)[from]?.site ?? createSite(loadConfig({ SITE_ID: from, DATABASE_URL: DATABASE }));
      return send(to, method, path, body === undefined ? undefined : raw, { ...signedHeaders(sender.keys, from, to, method, `/api/v1${path}`, raw), ...change });
    },
    stop: async () => { await connections.query(`DROP SCHEMA ${ids.map(id => `${run}_${id.replace("-", "_")}`).join(", ")} CASCADE`); },
  };
};
export type Sites<Id extends SiteId = SiteId> = Awaited<ReturnType<typeof startSites<Id>>>;
