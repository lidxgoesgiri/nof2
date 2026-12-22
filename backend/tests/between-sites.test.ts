import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { callSite } from "../src/platform/call.ts";
import { isHomeId } from "../src/platform/directory.ts";
import { LIMITS } from "../src/platform/limits.ts";
import { signedBy, signedHeaders } from "../src/platform/signature.ts";
import { startSites, type Sites } from "./harness.ts";

let sites: Sites<"home-a" | "home-b" | "reg-4">;
before(async () => {
  sites = await startSites(["home-a", "home-b", "reg-4"], () => ({ limits: LIMITS }));
  const { app, site } = sites.sites["reg-4"];
  app.use("/api/v1/echo/*", ...signedBy(site, isHomeId));
  app.put("/api/v1/echo/:id", async c => c.json({ caller: c.get("caller"), body: await c.req.json() }));
  app.get("/api/v1/echo/:id", c => c.json({ caller: c.get("caller") }));
  app.get("/api/v1/large", () => new Response("x".repeat(70_000)));
  app.get("/api/v1/moved", c => c.redirect("https://evil.example/"));
  app.get("/api/v1/broken", () => { throw new Error("no"); });
});
after(() => sites.stop());

test("a signed request arrives with the name of its sender", async () => {
  const { status, body } = await sites.signed("home-a", "reg-4", "PUT", "/echo/1?x=2", { hello: "there" });
  assert.equal(status, 200);
  assert.deepEqual(body, { caller: "home-a", body: { hello: "there" } });
  assert.equal((await sites.signed("home-b", "reg-4", "GET", "/echo/1")).body.caller, "home-b");
});

test("a forged, old, altered or misdirected signature gets the same 401", async () => {
  const old = String(Math.floor(Date.now() / 1000) - 301), { keys } = sites.sites["home-a"].site;
  const answers = await Promise.all([
    sites.signed("home-a", "reg-4", "PUT", "/echo/1", { a: 1 }, { "X-Site-Signature": "A".repeat(86) }),
    sites.signed("home-a", "reg-4", "PUT", "/echo/1", { a: 1 }, { "X-Site": "home-b" }),
    sites.signed("home-a", "reg-4", "PUT", "/echo/1", { a: 1 }, { "X-Site-Time": old }),
    sites.signed("home-a", "reg-4", "PUT", "/echo/1", { a: 1 }, { "X-Site": "nobody" }),
    sites.send("reg-4", "PUT", "/echo/1", { a: 2 }, signedHeaders(keys, "home-a", "reg-4", "PUT", "/api/v1/echo/1", JSON.stringify({ a: 1 }))),
    sites.send("reg-4", "PUT", "/echo/2", { a: 1 }, signedHeaders(keys, "home-a", "reg-4", "PUT", "/api/v1/echo/1", JSON.stringify({ a: 1 }))),
    sites.send("reg-4", "PUT", "/echo/1", { a: 1 }, signedHeaders(keys, "home-a", "home-b", "PUT", "/api/v1/echo/1", JSON.stringify({ a: 1 }))),
    sites.send("reg-4", "PUT", "/echo/1", { a: 1 }),
    sites.signed("reg-4", "reg-4", "PUT", "/echo/1", { a: 1 }),
  ]);
  for (const { status, body } of answers) assert.deepEqual({ status, ...body, request_id: "" }, { status: 401, type: "/problems/bad-signature", title: "The signature was not accepted", request_id: "" });
});

test("seven hundred forged requests in the name of a site do not use up that site's own allowance", async () => {
  const forged = [];
  for (let i = 0; i < 14; i++) forged.push(...await Promise.all(Array.from({ length: 50 }, () => sites.signed("home-a", "reg-4", "GET", "/echo/1", undefined, { "X-Site-Signature": "A".repeat(86) }))));
  assert.deepEqual([...new Set(forged.map(a => a.status))].sort(), [401, 429]);
  assert.equal((await sites.signed("home-a", "reg-4", "GET", "/echo/1")).status, 200);
});

test("calling another site: an answer comes back, and everything unclear counts as no answer", async () => {
  const { site } = sites.sites["home-a"], call = (route: string, more = {}) => callSite(site, { to: "reg-4", method: "GET", route, requestId: "req_1", ...more });
  assert.deepEqual(await call("/echo/:id", { id: "7" }), { status: 200, body: { caller: "home-a" } });
  assert.deepEqual((await callSite(site, { to: "reg-4", method: "PUT", route: "/echo/:id", id: "7", body: { a: 1 }, requestId: "req_1" }))?.body, { caller: "home-a", body: { a: 1 } });
  assert.equal((await call("/nope"))?.status, 404);
  assert.equal(await call("/broken"), undefined);
  assert.equal(await call("/large"), undefined);
  assert.equal(await call("/moved"), undefined);
  sites.down.add("reg-4");
  assert.equal(await call("/echo/:id", { id: "7" }), undefined);
  sites.down.clear();
});

test("a site that does not answer in time counts as no answer, and the log says so without the address", async () => {
  sites.wire.before = () => new Promise(() => {});
  sites.log.length = 0;
  const started = Date.now();
  assert.equal(await callSite(sites.sites["home-a"].site, { to: "reg-4", method: "GET", route: "/echo/:id", id: "SECRET", requestId: "req_9", seconds: 0.2 }), undefined);
  assert.ok(Date.now() - started < 1500);
  const stopped = new AbortController(); stopped.abort();
  assert.equal(await callSite(sites.sites["home-a"].site, { to: "reg-4", method: "GET", route: "/echo/:id", id: "SECRET", requestId: "req_9", signal: stopped.signal }), undefined);
  sites.wire.before = async () => {};
  const lines = sites.log.map(line => JSON.parse(line));
  assert.deepEqual(lines.map(({ to, route, status, request_id }) => ({ to, route, status, request_id })), [{ to: "reg-4", route: "/echo/:id", status: "timeout", request_id: "req_9" }, { to: "reg-4", route: "/echo/:id", status: "timeout", request_id: "req_9" }]);
  assert.doesNotMatch(sites.log.join(""), /SECRET/);
});
