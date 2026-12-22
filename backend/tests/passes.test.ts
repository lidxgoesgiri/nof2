import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { SITE_IDS, type SiteId } from "../src/platform/directory.ts";
import { signPass, type Pass } from "../src/platform/passes.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";

let sites: Sites;
before(async () => { sites = await startSites(SITE_IDS); });
after(() => sites.stop());

const HOUR = 3_600_000;
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
const seat = async (id: SiteId) => { const visitor = sites.visitor(id); await visitor.post("/seats"); return visitor; };
const tokenIn = (url: string) => url.split("#pass=")[1]!;
const soon = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const inside = (iss: SiteId, change: Partial<Pass> = {}): Pass => ({ id: randomUUID(), iss, aud: "reg-4", world: { id: randomUUID(), expires_at: soon(72) }, kind: "visitor", exp: Math.floor(Date.now() / 1000) + 300, ...change });
/** A pass signed by a real site, with anything in it. */
const forged = (by: SiteId, change?: Partial<Pass>) => signPass(sites.sites[by].site.keys, inside(by, change));
const held = async (site: "reg-1" | "reg-4", world: string) => (await sites.db(site).query("SELECT home_id FROM questions WHERE world_id = $1", [world])).rows.map(row => row.home_id).sort();

test("a pass brings the visitor to the desk of a registry, into the same world (T8)", async () => {
  const family = await seat("home-a"), coordinator = sites.visitor("reg-4"), { policy } = (await family.get("/registries")).body.registries[3];
  const { status, body } = await family.post("/passes", { to: "reg-4" });
  assert.equal(status, 200);
  assert.match(body.url, /^http:\/\/localhost:4106\/desk\/#pass=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.ok(Date.parse(body.expires_at) - Date.now() <= 300_000 && Date.parse(body.expires_at) - Date.now() > 290_000);
  const taken = await coordinator.post("/seats", { pass: tokenIn(body.url) });
  assert.equal(taken.status, 200);
  assert.deepEqual({ ...taken.body, expires_at: null }, { site_id: "reg-4", kind: "visitor", role: "coordinator", expires_at: null });
  assert.equal(taken.body.expires_at, (await family.post("/seats")).body.expires_at);
  assert.match(taken.headers.get("set-cookie")!, /^seat-reg-4=.+HttpOnly.*SameSite=Strict/);
  assert.equal((await coordinator.post("/seats")).status, 200, "the seat stays without the pass");
  const world = (await sites.db("reg-4").query("SELECT world_id FROM seats WHERE role = 'coordinator' ORDER BY created_at DESC LIMIT 1")).rows[0].world_id;
  assert.deepEqual(await held("reg-4", world), ["home-z", "home-z", "home-z"], "the desk is not empty even before the family asks");
  await family.put(`/asks/${randomUUID()}`, { sample_id: "f1", signs: samples.f1.signs, registries: [{ id: "reg-4", policy_version: policy.version }] });
  assert.deepEqual(await held("reg-4", world), ["home-a", "home-z", "home-z", "home-z"]);
});

test("a question that arrives first makes the world the pass leads to", async () => {
  const family = await seat("home-a"), { policy } = (await family.get("/registries")).body.registries[3];
  await family.put(`/asks/${randomUUID()}`, { sample_id: "f1", signs: samples.f1.signs, registries: [{ id: "reg-4", policy_version: policy.version }] });
  const { body } = await family.post("/passes", { to: "reg-4" }), coordinator = sites.visitor("reg-4");
  assert.equal((await coordinator.post("/seats", { pass: tokenIn(body.url) })).status, 200);
  const world = (await sites.db("reg-4").query("SELECT world_id FROM questions WHERE home_id = 'home-a' ORDER BY received_at DESC LIMIT 1")).rows[0].world_id;
  assert.equal((await sites.db("reg-4").query("SELECT 1 FROM seats WHERE world_id = $1", [world])).rowCount, 1);
});

test("a registry leads on to the home of a listed family", async () => {
  const { status, body } = await (await seat("reg-5")).post("/passes", { to: "home-b" });
  assert.equal(status, 200);
  assert.match(body.url, /^http:\/\/localhost:4102\/#pass=/);
  const taken = await sites.visitor("home-b").post("/seats", { pass: tokenIn(body.url) });
  assert.deepEqual([taken.status, taken.body.site_id, taken.body.role], [200, "home-b", "family"]);
});

test("no pass is given for any other way", async () => {
  for (const [from, to] of [["home-a", "home-b"], ["home-a", "home-a"], ["home-b", "reg-4"], ["reg-4", "home-a"], ["reg-4", "reg-5"], ["reg-1", "reg-1"]] as const)
    assert.deepEqual(problem(await (await seat(from)).post("/passes", { to })), [422, "pass-not-offered"], `${from} to ${to}`);
  assert.deepEqual(problem(await (await seat("home-a")).post("/passes", { to: "reg-9" })), [400, "invalid-request"]);
  assert.deepEqual(problem(await sites.send("home-a", "POST", "/passes", { to: "reg-4" }, { Origin: sites.origin("home-a") })), [401, "no-seat"]);
  assert.deepEqual(problem(await (await seat("home-a")).call("POST", "/passes", { to: "reg-4" }, { Origin: "https://elsewhere.test" })), [403, "origin-not-allowed"]);
});

test("a pass works once, and every pass that does not work gets the same answer", async () => {
  const good = forged("home-a"), other = forged("home-a"), take = (pass: unknown, at: SiteId = "reg-4") => sites.visitor(at).post("/seats", { pass });
  assert.equal((await take(good)).status, 200);
  const bad: Record<string, Answer> = {
    "used before": await take(good),
    "for another site": await take(forged("home-a", { aud: "reg-5" })),
    "too late": await take(forged("home-a", { exp: Math.floor(Date.now() / 1000) - 1 })),
    "signed by another site than it says": await take(signPass(sites.sites["home-b"].site.keys, inside("home-a"))),
    "one letter of the content changed": await take(other.replace(/^./, letter => letter === "e" ? "f" : "e")),
    "the content of one with the signature of another": await take(`${forged("home-a").split(".")[0]}.${other.split(".")[1]}`),
    "a world that lasts too long": await take(forged("home-a", { world: { id: randomUUID(), expires_at: soon(74) } })),
    "a world that is over": await take(forged("home-a", { world: { id: randomUUID(), expires_at: soon(-1) } })),
    "a way that does not exist": await take(forged("home-b")),
    "from a registry to a registry": await take(forged("reg-5")),
    "more in it than a pass has": await take(forged("home-a", { role: "reviewer" } as object)),
    "no pass at all": await take("hello"),
    "three parts": await take(`${other}.x`),
    "nothing": await take(""),
  };
  for (const [why, answer] of Object.entries(bad)) {
    assert.deepEqual(problem(answer), [401, "pass-not-valid"], why);
    assert.deepEqual({ ...answer.body, request_id: null }, { ...bad["used before"]!.body, request_id: null }, why);
    assert.equal(answer.headers.get("set-cookie"), null, why);
  }
  assert.equal((await take(other)).status, 200, "a pass is only used up by itself");
  assert.deepEqual(problem(await take(5)), [400, "invalid-request"]);
  assert.deepEqual(problem(await sites.visitor("reg-4").post("/seats", { pass: forged("home-a"), fresh: true })), [400, "invalid-request"]);
});

test("the same pass twice at the same moment gives one seat", async () => {
  const pass = forged("home-a"), answers = await Promise.all([1, 2, 3].map(() => sites.visitor("reg-4").post("/seats", { pass })));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 401, 401]);
});

test("a pass that is refused leaves the old seat as it was", async () => {
  const visitor = await seat("reg-4"), before = visitor.cookie();
  assert.equal((await visitor.post("/seats", { pass: "hello" })).status, 401);
  assert.equal(visitor.cookie(), before);
  assert.equal((await visitor.post("/seats")).status, 200);
});

test("trying passes over and over is stopped", async () => {
  const { site } = sites.sites["reg-6"], { limits } = site.config;
  site.config.limits = { ...limits, refused: { max: 2, seconds: 3600 } };
  const tries = [];
  for (let n = 0; n < 3; n++) tries.push(problem(await sites.visitor("reg-6").post("/seats", { pass: "hello" })));
  site.config.limits = limits;
  assert.deepEqual(tries, [[401, "pass-not-valid"], [401, "pass-not-valid"], [429, "rate-limited"]]);
});

test("a world that ended here can not be entered again", async () => {
  const world = { id: randomUUID(), expires_at: soon(72) };
  assert.equal((await sites.visitor("reg-4").post("/seats", { pass: forged("home-a", { world }) })).status, 200);
  await sites.db("reg-4").query("UPDATE worlds SET created_at = now() - interval '80 hours', expires_at = now() - interval '1 second' WHERE id = $1", [world.id]);
  assert.deepEqual(problem(await sites.visitor("reg-4").post("/seats", { pass: forged("home-a", { world }) })), [401, "pass-not-valid"]);
});

test("Aster signs the pass of a reviewer itself; it lasts as long as the review and opens a desk of twenty", async () => {
  const world = { id: randomUUID(), expires_at: soon(21 * 24) }, review: Partial<Pass> = { aud: "reg-1", kind: "review", world, exp: Math.floor(Date.now() / 1000) + 21 * 86_400 };
  const pass = forged("reg-1", review), first = await sites.visitor("reg-1").post("/seats", { pass });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { site_id: "reg-1", kind: "review", role: "reviewer", expires_at: world.expires_at });
  assert.equal((await sites.visitor("reg-1").post("/seats", { pass })).status, 200, "a reviewer may come back, also on another computer");
  assert.equal((await held("reg-1", world.id)).length, 20);
  const refused = [
    await sites.visitor("reg-1").post("/seats", { pass: forged("home-a", { ...review, world: { ...world, id: randomUUID() } }) }),
    await sites.visitor("reg-4").post("/seats", { pass: forged("reg-4", { ...review, aud: "reg-4" }) }),
    await sites.visitor("reg-1").post("/seats", { pass: forged("reg-1", { ...review, world: { id: randomUUID(), expires_at: soon(23 * 24) } }) }),
    await sites.visitor("reg-1").post("/seats", { pass: forged("reg-1", { ...review, kind: "visitor" }) }),
    await sites.visitor("reg-1").post("/seats", { pass: forged("home-a", { aud: "reg-1", world: { ...world, expires_at: soon(72) } }) }),
  ];
  for (const [n, answer] of refused.entries()) assert.deepEqual(problem(answer), [401, "pass-not-valid"], String(n));
});

test("a reviewer gets no pass to a home", async () => {
  const reviewer = sites.visitor("reg-1"), exp = Math.floor(Date.now() / 1000) + 86_400;
  await reviewer.post("/seats", { pass: forged("reg-1", { aud: "reg-1", kind: "review", world: { id: randomUUID(), expires_at: soon(24) }, exp }) });
  assert.deepEqual(problem(await reviewer.post("/passes", { to: "home-b" })), [422, "pass-not-offered"]);
});
