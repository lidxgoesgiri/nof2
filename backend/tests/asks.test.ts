import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { REGISTRY_IDS, SITE_IDS } from "../src/platform/directory.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";

let sites: Sites, versions: Record<string, string>;
before(async () => {
  sites = await startSites(SITE_IDS, () => ({ retryAfterSeconds: 0 }));
  versions = Object.fromEntries((await (await family()).get("/registries")).body.registries.map((r: any) => [r.id, r.policy.version]));
});
afterEach(() => { sites.down.clear(); sites.wire.before = sites.wire.after = async () => {}; });
after(() => sites.stop());

const F1 = samples.f1.signs;
const family = async (home: "home-a" | "home-b" = "home-a") => { const visitor = sites.visitor(home); await visitor.post("/seats"); return visitor; };
const to = (...ids: string[]) => ids.map(id => ({ id, policy_version: versions[id] }));
const ask = (more: object = {}) => ({ sample_id: "f1", signs: F1, registries: to("reg-2", "reg-4"), ...more });
const states = ({ body }: Answer) => Object.fromEntries((body.envelopes ?? []).map((e: any) => [e.registry_id, e.refusal ? `${e.state}: ${e.refusal}` : e.state]));
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
/** What a registry really holds from a home, straight from its database. */
const kept = async (id: (typeof REGISTRY_IDS)[number]) => (await sites.db(id).query("SELECT signs FROM questions WHERE home_id <> 'home-z'")).rows.length;

test("a home shows the rules of all six registries, and one that does not answer can not be chosen", async () => {
  const visitor = await family();
  sites.down.add("reg-3");
  const { status, body } = await visitor.get("/registries?fresh=1");
  assert.equal(status, 200);
  assert.deepEqual(body.registries.map((r: any) => [r.id, r.name, r.demo, r.reachable]), REGISTRY_IDS.map((id, n) => [id, ["Aster", "Birch", "Cedar", "Dahlia", "Elm", "Fern"][n], true, id !== "reg-3"]));
  assert.equal(body.registries[2].policy, null);
  assert.equal(body.registries[0].agent, "http://localhost:4103/aster_front");
  assert.equal(body.registries[0].origin, "http://localhost:4103");
  assert.deepEqual(body.registries[0].policy, { version: versions["reg-1"], language: "en", min_signs: 4, facts: { keeps_question_days: 1825, readers: ["coordinators", "researchers"], research_use: "included", shares_outside: "companies" } });
  sites.down.clear();
  assert.equal((await visitor.get("/registries")).body.registries[2].reachable, true, "a failure is not remembered");
  sites.down.add("reg-3");
  assert.equal((await visitor.get("/registries")).body.registries[2].reachable, true, "an answer is, for a minute");
  assert.equal((await visitor.get("/registries?fresh=1")).body.registries[2].reachable, false);
  const { config } = sites.sites["home-a"].site;
  sites.down.clear();
  config.registryCacheSeconds = 0;
  assert.equal((await visitor.get("/registries?fresh=1")).body.registries[2].reachable, true);
  sites.down.add("reg-3");
  assert.equal((await visitor.get("/registries")).body.registries[2].reachable, false, "and no longer");
  config.registryCacheSeconds = 60;
  assert.deepEqual(problem(await sites.send("home-a", "GET", "/registries")), [401, "no-seat"]);
});

test("one approval sends the chosen signs to the chosen registries, and each keeps exactly that", async () => {
  const visitor = await family(), id = randomUUID(), signs = [F1[0], F1[1], F1[2], "HP:0002378"];
  const first = await visitor.put(`/asks/${id}`, ask({ signs, registries: to(...REGISTRY_IDS.slice(0, 5)) }));
  assert.equal(first.status, 201);
  assert.deepEqual({ ...first.body, created_at: null, envelopes: null }, { id, sample_id: "f1", source: "fictional", signs, created_at: null, taken_back_at: null, envelopes: null });
  assert.deepEqual(states(first), Object.fromEntries(REGISTRY_IDS.slice(0, 5).map(r => [r, "sealed"])));
  for (const envelope of first.body.envelopes) assert.deepEqual(Object.keys(envelope).sort(), ["changed_at", "policy_version", "refusal", "registry_id", "state"], "nothing about pairs or contacts, and no question number");
  const seen = await visitor.get(`/asks/${id}/seen`);
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.seen.map((s: any) => [s.registry_id, s.answer, s.row.signs, s.row.home_id, s.row.source, s.row.pmid]), REGISTRY_IDS.slice(0, 5).map(r => [r, "holds", signs, "home-a", "fictional", null]));
  assert.deepEqual((await visitor.get("/asks")).body.asks, [first.body]);
});

test("a published case is sent with the number of its paper", async () => {
  const visitor = await family(), id = randomUUID();
  assert.equal((await visitor.put(`/asks/${id}`, { sample_id: "p2", signs: samples.p2.signs, registries: to("reg-3") })).status, 201);
  const { row } = (await visitor.get(`/asks/${id}/seen`)).body.seen[0];
  assert.deepEqual([row.source, row.pmid], ["published", samples.p2.pmid]);
});

test("the same request twice is one request; a different one under its number is refused (T2)", async () => {
  const visitor = await family(), id = randomUUID(), body = ask();
  const [one, two] = await Promise.all([visitor.put(`/asks/${id}`, body), visitor.put(`/asks/${id}`, body)]);
  assert.deepEqual([one.status, two.status].sort(), [200, 201]);
  const again = await visitor.put(`/asks/${id}`, ask({ signs: [...F1].reverse(), registries: to("reg-4", "reg-2") }));
  assert.equal(again.status, 200);
  assert.deepEqual(states(again), { "reg-2": "sealed", "reg-4": "sealed" });
  assert.deepEqual(problem(await visitor.put(`/asks/${id}`, ask({ signs: F1.slice(1) }))), [409, "same-id-different-body"]);
  assert.deepEqual(problem(await visitor.put(`/asks/${id}`, ask({ registries: to("reg-2") }))), [409, "same-id-different-body"]);
  assert.deepEqual(problem(await visitor.put(`/asks/${randomUUID()}`, ask())), [409, "already-asked"]);
  assert.equal((await visitor.get("/asks")).body.asks.length, 1);
});

test("a registry that is down does not hold up the others, and its envelope arrives by itself later (T3)", async () => {
  const visitor = await family(), id = randomUUID();
  sites.down.add("reg-4");
  assert.deepEqual(states(await visitor.put(`/asks/${id}`, ask())), { "reg-2": "sealed", "reg-4": "waiting" });
  const number = async () => (await sites.db("home-a").query("SELECT question_id, attempts FROM envelopes WHERE ask_id = $1 AND registry_id = 'reg-4'", [id])).rows[0];
  const before = await number();
  assert.deepEqual(states({ ...(await visitor.get("/asks")), body: (await visitor.get("/asks")).body.asks[0] } as Answer), { "reg-2": "sealed", "reg-4": "waiting" });
  sites.down.clear();
  const { body: { asks: [now] } } = await visitor.get("/asks");
  assert.deepEqual(states({ body: now } as Answer), { "reg-2": "sealed", "reg-4": "sealed" });
  const after = await number();
  assert.equal(after.question_id, before.question_id);
  assert.ok(after.attempts > before.attempts);
});

test("what was tried a moment ago is left alone, and at most twelve envelopes go out for one look", async () => {
  const visitor = await family(), other = await family(), { config } = sites.sites["home-a"].site, tries = () => sites.log.filter(line => /"to":.*"method":"PUT"/.test(line)).length;
  for (const id of REGISTRY_IDS) sites.down.add(id);
  for (const sample_id of ["f1", "f2", "p1"] as const) await visitor.put(`/asks/${randomUUID()}`, { sample_id, signs: samples[sample_id].signs, registries: to(...REGISTRY_IDS) });
  config.retryAfterSeconds = 10;
  let before = tries();
  await visitor.get("/asks");
  assert.equal(tries(), before);
  config.retryAfterSeconds = 0;
  await visitor.get("/asks");
  assert.equal(tries(), before + 12);
  before = tries();
  await other.get("/asks");
  assert.equal(tries(), before, "another visitor's look sends nothing of ours");
  await other.put(`/asks/${randomUUID()}`, ask({ registries: to("reg-1") }));
  assert.equal(tries(), before + 1, "nor does another visitor's question");
  sites.down.clear();
  for (const one of [visitor, visitor, other]) await one.get("/asks");
  assert.ok((await visitor.get("/asks")).body.asks.every((one: any) => one.envelopes.every(({ state }: any) => state === "sealed")));
});

test("an answer that got lost on the way back changes nothing: the same number is sent again (T3)", async () => {
  const visitor = await family(), id = randomUUID(), before = await kept("reg-4");
  sites.wire.after = async site => { if (site === "reg-4") throw new TypeError("connection lost"); };
  assert.deepEqual(states(await visitor.put(`/asks/${id}`, ask())), { "reg-2": "sealed", "reg-4": "waiting" });
  assert.equal(await kept("reg-4"), before + 1);
  sites.wire.after = async () => {};
  assert.deepEqual(states(await visitor.post(`/asks/${id}/retry`)), { "reg-2": "sealed", "reg-4": "sealed" });
  assert.equal(await kept("reg-4"), before + 1);
});

test("a registry whose rules have changed refuses, until the family agrees to the new ones (T4)", async () => {
  const visitor = await family(), id = randomUUID(), old = [{ id: "reg-2", policy_version: "00000000" }, ...to("reg-4")];
  assert.deepEqual(states(await visitor.put(`/asks/${id}`, ask({ registries: old }))), { "reg-2": "refused: policy-changed", "reg-4": "sealed" });
  assert.deepEqual(states(await visitor.post(`/asks/${id}/retry`)), { "reg-2": "refused: policy-changed", "reg-4": "sealed" }, "trying again is not agreeing");
  const question = async () => (await sites.db("home-a").query("SELECT question_id FROM envelopes WHERE ask_id = $1 AND registry_id = 'reg-2'", [id])).rows[0].question_id;
  const before = await question(), agreed = await visitor.post(`/asks/${id}/retry`, { confirm: to("reg-2", "reg-4", "reg-5") });
  assert.deepEqual(states(agreed), { "reg-2": "sealed", "reg-4": "sealed" });
  assert.equal(agreed.body.envelopes[0].policy_version, versions["reg-2"]);
  assert.equal(await question(), before);
});

test("too few signs for a registry can not be repaired by trying again", async () => {
  const visitor = await family(), id = randomUUID();
  assert.deepEqual(states(await visitor.put(`/asks/${id}`, ask({ signs: F1.slice(0, 4), registries: to("reg-6") }))), { "reg-6": "refused: not-accepted" });
  assert.deepEqual(states(await visitor.post(`/asks/${id}/retry`, { confirm: to("reg-6") })), { "reg-6": "refused: not-accepted" });
  assert.deepEqual((await sites.db("home-a").query("SELECT attempts FROM envelopes WHERE ask_id = $1", [id])).rows, [{ attempts: 1 }], "so it is not even sent");
});

test("an answer that is neither a yes nor a known no settles nothing", async () => {
  const visitor = await family(), id = randomUUID(), { config } = sites.sites["reg-4"].site, { limits } = config, tooBusy = { ...limits, signed: { max: 0, seconds: 3600 } };
  config.limits = tooBusy;
  assert.deepEqual(states(await visitor.put(`/asks/${id}`, ask())), { "reg-2": "sealed", "reg-4": "waiting" });
  config.limits = limits;
  assert.deepEqual(states(await visitor.post(`/asks/${id}/retry`)), { "reg-2": "sealed", "reg-4": "sealed" });
  config.limits = tooBusy;
  assert.deepEqual((await visitor.get(`/asks/${id}/seen`)).body.seen.map((s: any) => s.answer), ["holds", "no_answer"]);
  assert.deepEqual(states(await visitor.post(`/asks/${id}/take-back`)), { "reg-2": "taken_back", "reg-4": "taking_back" });
  config.limits = limits;
  assert.deepEqual(states({ body: (await visitor.get("/asks")).body.asks[0] } as Answer), { "reg-2": "taken_back", "reg-4": "taken_back" });
});

test("a question that is taken back is held by nobody, and the family can ask again", async () => {
  const visitor = await family(), id = randomUUID();
  await visitor.put(`/asks/${id}`, ask({ registries: [...to("reg-2", "reg-4"), { id: "reg-5", policy_version: "00000000" }] }));
  const back = await visitor.post(`/asks/${id}/take-back`);
  assert.equal(back.status, 200);
  assert.ok(back.body.taken_back_at);
  assert.deepEqual(states(back), { "reg-2": "taken_back", "reg-4": "taken_back", "reg-5": "taken_back" });
  assert.deepEqual((await visitor.get(`/asks/${id}/seen`)).body.seen.map((s: any) => [s.answer, s.row]), [["holds_nothing", null], ["holds_nothing", null], ["holds_nothing", null]]);
  const again = await visitor.post(`/asks/${id}/take-back`);
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, back.body);
  assert.deepEqual(problem(await visitor.post(`/asks/${id}/retry`)), [410, "taken-back"]);
  assert.equal((await visitor.put(`/asks/${id}`, ask({ registries: [...to("reg-2", "reg-4"), { id: "reg-5", policy_version: "00000000" }] }))).body.taken_back_at, back.body.taken_back_at);
  assert.equal((await visitor.put(`/asks/${randomUUID()}`, ask())).status, 201);
});

test("taking back reaches a registry that is down as soon as it is up again", async () => {
  const visitor = await family(), id = randomUUID();
  await visitor.put(`/asks/${id}`, ask());
  sites.down.add("reg-4");
  assert.deepEqual(states(await visitor.post(`/asks/${id}/take-back`)), { "reg-2": "taken_back", "reg-4": "taking_back" });
  assert.deepEqual((await visitor.get(`/asks/${id}/seen`)).body.seen.map((s: any) => s.answer), ["holds_nothing", "no_answer"]);
  sites.down.clear();
  assert.deepEqual(states({ body: (await visitor.get("/asks")).body.asks[0] } as Answer), { "reg-2": "taken_back", "reg-4": "taken_back" });
});

test("a question that is taken back while it is still on its way ends up nowhere (T5)", { timeout: 10_000 }, async () => {
  for (const moment of ["before it arrives", "before the answer returns"] as const) {
    const visitor = await family(), id = randomUUID(), reached = Promise.withResolvers<void>(), goOn = Promise.withResolvers<void>(), before = await kept("reg-4");
    const hold = async (site: string, request: Request) => { if (site === "reg-4" && request.method === "PUT") { reached.resolve(); await goOn.promise; } };
    sites.wire[moment === "before it arrives" ? "before" : "after"] = hold;
    const sending = visitor.put(`/asks/${id}`, ask());
    await reached.promise;
    const back = await visitor.post(`/asks/${id}/take-back`);
    assert.equal(states(back)["reg-4"], "taken_back", moment);
    goOn.resolve();
    assert.equal(states(await sending)["reg-4"], "taken_back", `${moment}: the late answer must not seal it again`);
    assert.equal(await kept("reg-4"), before, moment);
    sites.wire.before = sites.wire.after = async () => {};
  }
});

test("nobody reaches a request of another visitor (T6)", async () => {
  const mine = await family(), other = await family(), id = randomUUID();
  await mine.put(`/asks/${id}`, ask());
  for (const answer of [await other.put(`/asks/${id}`, ask()), await other.put(`/asks/${id}`, ask({ signs: F1.slice(1) })), await other.get(`/asks/${id}/seen`), await other.post(`/asks/${id}/retry`), await other.post(`/asks/${id}/take-back`), await mine.get(`/asks/${randomUUID()}/seen`)])
    assert.deepEqual(problem(answer), [404, "not-found"]);
  assert.deepEqual((await other.get("/asks")).body, { asks: [] });
  assert.equal(states({ body: (await mine.get("/asks")).body.asks[0] } as Answer)["reg-4"], "sealed");
  assert.deepEqual(problem(await sites.send("home-a", "PUT", `/asks/${randomUUID()}`, ask(), { Origin: sites.origin("home-a") })), [401, "no-seat"]);
  assert.deepEqual(problem(await mine.call("PUT", `/asks/${randomUUID()}`, ask(), { Origin: "https://elsewhere.test" })), [403, "origin-not-allowed"]);
});

test("only a sample of this home that may ask, and only the signs offered for it", async () => {
  const visitor = await family(), other = await family("home-b");
  for (const sample_id of ["b1", "z9"]) assert.deepEqual(problem(await visitor.put(`/asks/${randomUUID()}`, ask({ sample_id }))), [422, "sample-cannot-ask"]);
  for (const sample_id of ["b1", "f1"]) assert.deepEqual(problem(await other.put(`/asks/${randomUUID()}`, ask({ sample_id }))), [422, "sample-cannot-ask"]);
  const strange = await visitor.put(`/asks/${randomUUID()}`, ask({ signs: [...F1.slice(0, 4), "HP:0000001"] }));
  assert.deepEqual(problem(strange), [422, "sign-not-in-sample"]);
  assert.deepEqual(strange.body.errors.map((e: any) => e.field), ["signs.4"]);
  for (const wrong of [{ signs: F1.slice(0, 3) }, { signs: [F1[0], ...F1] }, { registries: [] }, { registries: to("reg-2", "reg-2") }, { registries: [{ id: "reg-9", policy_version: "00000000" }] }, { registries: [{ id: "reg-2" }] }, { sample_id: 1 }, { note: "hello" }])
    assert.deepEqual(problem(await visitor.put(`/asks/${randomUUID()}`, ask(wrong))), [400, "invalid-request"], JSON.stringify(wrong));
  assert.deepEqual((await visitor.get("/asks")).body.asks, []);
});

test("when a visit is over, its requests are as if they were never there (T17)", async () => {
  const visitor = await family(), id = randomUUID();
  await visitor.put(`/asks/${id}`, ask());
  await sites.db("home-a").query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() - interval '1 hour' WHERE id = (SELECT world_id FROM asks WHERE id = $1)", [id]);
  for (const answer of [await visitor.get("/asks"), await visitor.get(`/asks/${id}/seen`), await visitor.put(`/asks/${id}`, ask())]) assert.deepEqual(problem(answer), [401, "no-seat"]);
  assert.deepEqual(problem(await (await family()).get(`/asks/${id}/seen`)), [404, "not-found"]);
});

test("the nightly round sends what is left over, but not for a visit that is over", async () => {
  const [open, over] = [await family(), await family()], [id, late] = [randomUUID(), randomUUID()], db = sites.db("home-a"), before = await kept("reg-4");
  sites.down.add("reg-4");
  for (const [visitor, ask_id] of [[open, id], [over, late]] as const) await visitor.put(`/asks/${ask_id}`, ask());
  await db.query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() + interval '200 milliseconds' WHERE id = (SELECT world_id FROM asks WHERE id = $1)", [late]);
  await new Promise(done => setTimeout(done, 250));
  sites.down.clear();
  const { status, body } = await sites.send("home-a", "GET", "/cron/upkeep", undefined, { Authorization: "Bearer local cron secret" });
  assert.equal(status, 200);
  assert.deepEqual(body.retried, { envelopes: 1 });
  assert.equal((await db.query("SELECT state FROM envelopes WHERE ask_id = $1 AND registry_id = 'reg-4'", [id])).rows[0].state, "sealed");
  assert.equal(await kept("reg-4"), before + 1);
});

test("registries have no family's requests, and homes hold no questions", async () => {
  const at = async (id: "home-a" | "reg-1", path: string) => { const visitor = sites.visitor(id); await visitor.post("/seats"); return (await visitor.get(path)).status; };
  assert.deepEqual([await at("reg-1", "/asks"), await at("reg-1", "/registries"), await at("home-a", "/policy")], [404, 404, 404]);
});
