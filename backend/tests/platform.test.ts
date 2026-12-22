import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { makePool } from "../src/platform/db.ts";
import { SITE_IDS } from "../src/platform/directory.ts";
import { LIMITS } from "../src/platform/limits.ts";
import { startSites, type Sites } from "./harness.ts";

let sites: Sites;
before(async () => { sites = await startSites(SITE_IDS); });
after(() => sites.stop());

test("all eight sites run in one process and answer with their own name", async () => {
  for (const id of SITE_IDS) {
    const { status, body } = await sites.send(id, "GET", "/health");
    assert.equal(status, 200);
    assert.deepEqual(body, { status: "ok", site_id: id, kind: id.startsWith("home") ? "home" : "registry", commit: "dev", site_pays: true });
  }
  assert.equal((await sites.send("home-a", "GET", "/health?deep=1")).body.database, "ok");
});

test("an unknown address and a wrong method are both 404 with the shared error shape", async () => {
  for (const [method, path] of [["GET", "/nope"], ["DELETE", "/health"], ["GET", "/questions"]] as const) {
    const { status, headers, body } = await sites.send("home-a", method, path);
    assert.equal(status, 404);
    assert.equal(headers.get("content-type"), "application/problem+json");
    assert.equal(body.type, "/problems/not-found");
    assert.equal(body.status, 404);
    assert.equal(body.request_id, headers.get("x-request-id"));
  }
});

test("a request number is kept when it is well formed and replaced when it is not", async () => {
  const numberFor = async (given: Record<string, string>) => (await sites.send("home-a", "GET", "/health", undefined, given)).headers.get("x-request-id");
  assert.equal(await numberFor({ "X-Request-Id": "abc_123-X" }), "abc_123-X");
  assert.match((await numberFor({}))!, /^req_[0-9a-f]{8}$/);
  assert.match((await numberFor({ "X-Request-Id": "not allowed!" }))!, /^req_[0-9a-f]{8}$/);
  assert.match((await numberFor({ "X-Request-Id": "x".repeat(33) }))!, /^req_[0-9a-f]{8}$/);
});

test("every answer carries the protective headers and none allows other origins", async () => {
  for (const path of ["/health", "/nope"]) {
    const { headers } = await sites.send("reg-1", "GET", path);
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("access-control-allow-origin"), null);
  }
});

test("a first visit makes a world, the same visitor stays in it, and asking for a fresh one makes another", async () => {
  const visitor = sites.visitor("home-a");
  const first = await visitor.post("/seats");
  assert.equal(first.status, 201);
  assert.deepEqual({ ...first.body, expires_at: null }, { site_id: "home-a", kind: "visitor", role: "family", expires_at: null });
  const hours = (Date.parse(first.body.expires_at) - Date.now()) / 3_600_000;
  assert.ok(hours > 71.9 && hours <= 72, `${hours} hours`);
  const again = await visitor.post("/seats");
  assert.equal(again.status, 200);
  assert.equal(again.body.expires_at, first.body.expires_at);
  const fresh = await visitor.post("/seats", { fresh: true });
  assert.equal(fresh.status, 201);
  assert.notEqual(fresh.body.expires_at, first.body.expires_at);
  assert.equal((await sites.visitor("reg-4").post("/seats")).body.role, "coordinator");
});

test("the seat cookie cannot be read by scripts or sent from other sites, and only its hash is stored", async () => {
  const { headers } = await sites.visitor("reg-2").post("/seats"), cookie = headers.get("set-cookie")!;
  assert.match(cookie, /^seat-reg-2=[A-Za-z0-9_-]{43}; Max-Age=2\d{5}; Path=\/api; HttpOnly; SameSite=Strict$/);
  const token = cookie.slice("seat-reg-2=".length, cookie.indexOf(";"));
  const { rows } = await sites.db("reg-2").query("SELECT encode(token_hash, 'escape') AS h FROM seats");
  assert.ok(rows.every(row => !row.h.includes(token)));
});

test("a seat ends with its world", async () => {
  const visitor = sites.visitor("home-b");
  await visitor.post("/seats");
  await sites.db("home-b").query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() - interval '1 second'");
  assert.equal((await visitor.post("/seats")).status, 201);
});

test("only the site's own page may take a seat", async () => {
  for (const Origin of ["https://evil.example", "http://localhost:4102", "null"]) {
    const { status, body } = await sites.send("home-a", "POST", "/seats", {}, { Origin });
    assert.equal(status, 403);
    assert.equal(body.type, "/problems/origin-not-allowed");
  }
  assert.equal((await sites.send("home-a", "POST", "/seats", {})).status, 403);
});

test("a malformed request is always 400 with the place of the mistake, and a large one 413", async () => {
  const visitor = sites.visitor("home-a");
  for (const body of ["{", "", "[]", "null"]) assert.equal((await visitor.call("POST", "/seats", body)).status, 400, JSON.stringify(body));
  assert.equal((await visitor.call("POST", "/seats", "{}", { "Content-Type": "text/plain" })).status, 400);
  assert.equal((await visitor.call("POST", "/seats")).status, 400);
  const extra = await visitor.post("/seats", { frsh: true });
  assert.equal(extra.status, 400);
  assert.equal(extra.body.type, "/problems/invalid-request");
  assert.ok(extra.body.errors[0].problem.includes("frsh"), extra.text);
  const wrong = await visitor.post("/seats", { fresh: "yes" });
  assert.equal(wrong.body.errors[0].field, "fresh");
  assert.equal((await visitor.post("/seats", { pass: "x".repeat(17_000) })).status, 413);
});

test("the nightly clean-up needs its secret, and removes only what has ended", async () => {
  assert.equal((await sites.send("home-a", "GET", "/cron/upkeep")).status, 404);
  assert.equal((await sites.send("home-a", "GET", "/cron/upkeep", undefined, { Authorization: "Bearer wrong" })).status, 404);
  const visitor = sites.visitor("home-a"), db = sites.db("home-a");
  await visitor.post("/seats", { fresh: true });
  await db.query("INSERT INTO worlds (id, kind, created_at, expires_at) VALUES (gen_random_uuid(), 'visitor', now() - interval '80 hours', now() - interval '8 hours')");
  await db.query("INSERT INTO used_passes VALUES (gen_random_uuid(), now() - interval '1 minute'), (gen_random_uuid(), now() + interval '1 minute')");
  await db.query("INSERT INTO rate_counters VALUES ('old', now() - interval '3 days', 5)");
  const { status, body } = await sites.send("home-a", "GET", "/cron/upkeep", undefined, { Authorization: "Bearer local cron secret" });
  assert.equal(status, 200);
  assert.equal(body.deleted.worlds, 1);
  assert.equal(body.deleted.used_passes, 1);
  assert.equal(body.deleted.rate_counters, 1);
  assert.equal((await visitor.post("/seats")).status, 200);
});

test("one line per request, with the route and never the address asked for", async () => {
  sites.log.length = 0;
  await sites.send("reg-3", "GET", "/questions/0190f3a2-7c1e-4b52-9a55-0b9a3e1f2c44?x=HP:0000001", undefined, { "X-Request-Id": "seen" });
  assert.equal(sites.log.length, 1);
  const line = JSON.parse(sites.log[0]!);
  assert.equal(line.request_id, "seen");
  assert.equal(line.site, "reg-3");
  assert.equal(line.route, "/api/v1/questions/:question_id");
  assert.equal(line.status, 401);
  assert.equal(typeof line.ms, "number");
  assert.doesNotMatch(sites.log[0]!, /0190f3a2|HP:/);
});

test("with the real limits, the sixty-first new world in an hour is refused and a seat that exists is not", async () => {
  const strict = await startSites(["home-a"], () => ({ limits: LIMITS }));
  try {
    const visitor = strict.visitor("home-a");
    await visitor.post("/seats");
    const answers = await Promise.all(Array.from({ length: 60 }, () => strict.visitor("home-a").post("/seats")));
    assert.deepEqual(answers.map(a => a.status).sort().slice(-2), [201, 429]);
    const refused = answers.find(a => a.status === 429)!;
    assert.equal(refused.body.type, "/problems/rate-limited");
    assert.ok(Number(refused.headers.get("retry-after")) > 0 && Number(refused.headers.get("retry-after")) <= 3600);
    assert.equal((await visitor.post("/seats")).status, 200);
  } finally { await strict.stop(); }
});

test("a mistake in our own code answers 500, and the log keeps where it happened but not its message, which can hold what a family wrote", async () => {
  const broken = await startSites(["home-a"]);
  try {
    broken.sites["home-a"].app.get("/api/v1/broken", () => { throw Object.assign(new Error("cannot read 'secret detail'\nand its second line"), { code: "XX000" }); });
    const { status, text, body } = await broken.send("home-a", "GET", "/broken");
    assert.equal(status, 500);
    assert.equal(body.type, "/problems/internal");
    assert.doesNotMatch(text, /secret detail/);
    const line = broken.log.at(-1)!, { error } = JSON.parse(line);
    assert.equal(error.code, "XX000");
    assert.match(error.stack, /^ {4}at .*platform\.test\.ts/);
    assert.doesNotMatch(line, /secret detail|second line/);
  } finally { await broken.stop(); }
});

test("a connection asks for nothing that the pooler before the online databases refuses", async () => {
  // PgBouncer turns a connection away that brings along any other setting: https://neon.com/docs/connect/connection-errors
  const lets = ["user", "database", "client_encoding", "datestyle", "timezone", "standard_conforming_strings", "application_name"], asked = Promise.withResolvers<string[]>();
  const pooler = createServer(socket => socket.once("data", first => { asked.resolve(first.subarray(8).toString().split("\0").filter((name, n) => name && n % 2 === 0)); socket.destroy(); })).listen(0, "127.0.0.1");
  await once(pooler, "listening");
  const pool = makePool({ databaseUrl: `postgres://somebody:secret@127.0.0.1:${(pooler.address() as AddressInfo).port}/site`, environment: "local" });
  await assert.rejects(pool.query("SELECT 1"));
  assert.deepEqual((await asked.promise).filter(name => !lets.includes(name)), []);
  await pool.end();
  pooler.close();
});

test("a database that is not there answers 503", async () => {
  const lost = await startSites(["home-a"]);
  const working = lost.sites["home-a"].site.config;
  const { createSite } = await import("../src/platform/site.ts"), { createApp } = await import("../src/app.ts");
  const site = createSite({ ...working, databaseUrl: "postgres://nobody:x@127.0.0.1:1/none" }), app = createApp(site);
  try {
    assert.equal((await app.request("http://localhost:4101/api/v1/health")).status, 200);
    const deep = await app.request("http://localhost:4101/api/v1/health?deep=1");
    assert.equal(deep.status, 503);
    assert.equal((await deep.json()).type, "/problems/unavailable");
  } finally { await site.db.end(); await lost.stop(); }
});
