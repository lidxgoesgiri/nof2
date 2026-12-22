import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { REGISTRY_IDS } from "../src/platform/directory.ts";
import { policyOf } from "../src/registry/policy.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";

type RegistryId = (typeof REGISTRY_IDS)[number];
let sites: Sites<RegistryId>, version: Record<RegistryId, string>;
before(async () => {
  sites = await startSites(REGISTRY_IDS);
  version = Object.fromEntries(await Promise.all(REGISTRY_IDS.map(async id => [id, (await sites.send(id, "GET", "/policy")).body?.version]))) as typeof version;
});
after(() => sites.stop());

const F1 = samples.f1.signs, HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const question = (more: object = {}, at: RegistryId = "reg-4") => ({ world: { id: randomUUID(), expires_at: inHours(72) }, source: "fictional", signs: F1, policy_version: version[at], ...more });
const put = (id: string, body: object, { at = "reg-4", from = "home-a" }: { at?: RegistryId; from?: "home-a" | "home-b" } = {}) => sites.signed(from, at, "PUT", `/questions/${id}`, body);
const held = (id: string, { at = "reg-4", from = "home-a" }: { at?: RegistryId; from?: "home-a" | "home-b" } = {}) => sites.signed(from, at, "GET", `/questions/${id}`);
const takeBack = (id: string, from: "home-a" | "home-b" = "home-a") => sites.signed(from, "reg-4", "DELETE", `/questions/${id}`);
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
const rows = async (at: RegistryId, world: string) => (await sites.db(at).query("SELECT home_id, pmid FROM questions WHERE world_id = $1 ORDER BY pmid", [world])).rows;

test("every registry publishes its own rules, and what the table says is also in the text", async () => {
  const seen = new Set<string>();
  for (const id of REGISTRY_IDS) {
    const { status, body } = await sites.send(id, "GET", "/policy");
    assert.equal(status, 200);
    assert.equal(body.registry_id, id);
    assert.equal(body.demo, true);
    assert.match(body.version, /^[0-9a-f]{8}$/);
    assert.match(body.demo_note, /72 hours/);
    seen.add(body.version);
    assert.deepEqual(body.sections.map((part: { id: string }) => part.id), [1, 2, 3, 4, 5, 6].map(n => `${body.name[0]}${n}`));
    for (const text of [body.sections[0].text, body.sections[0].text_en]) {
      assert.ok(text.includes(String(body.facts.keeps_question_days)), `${id}: ${text}`);
      assert.ok(text.includes(String(body.min_signs)), `${id}: ${text}`);
    }
    for (const part of body.sections) for (const text of [part.title, part.text, part.title_en, part.text_en]) assert.ok(text.length > 3);
  }
  assert.equal(seen.size, REGISTRY_IDS.length);
  const facts = async (id: RegistryId) => { const { body: { language, min_signs, facts } } = await sites.send(id, "GET", "/policy"); return [language, min_signs, ...Object.values(facts)]; };
  assert.deepEqual(await Promise.all(REGISTRY_IDS.slice(0, 6).map(facts)), [
    ["en", 4, 1825, ["coordinators", "researchers"], "included", "companies"], ["en", 4, 90, ["coordinators"], "asks_first", "never"], ["fr", 4, 365, ["coordinators"], "never", "never"],
    ["es", 4, 180, ["coordinators"], "never", "never"], ["id", 4, 730, ["coordinators"], "asks_first", "never"], ["en", 5, 30, ["coordinators"], "asks_first", "never"],
  ]);
});

test("a question is received, and its home can read exactly what is held", async () => {
  const id = randomUUID(), asked = question({ signs: [...F1].reverse() });
  const first = await put(id, asked);
  assert.equal(first.status, 202);
  assert.deepEqual(first.body, { status: "received" });
  const { status, body } = await held(id);
  assert.equal(status, 200);
  assert.deepEqual({ ...body, received_at: null }, { question_id: id, world_id: asked.world.id, home_id: "home-a", source: "fictional", pmid: null, signs: asked.signs, policy_version: version["reg-4"], received_at: null, expires_at: asked.world.expires_at });
  assert.ok(Math.abs(Date.parse(body.received_at) - Date.now()) < 5000);
});

test("the same question may be sent again, even after the rules have changed; another one under its number may not", async () => {
  const id = randomUUID(), asked = question();
  await put(id, asked);
  const before = (await held(id)).body;
  assert.equal((await put(id, asked)).status, 202);
  assert.equal((await put(id, { ...asked, signs: [...F1].reverse(), policy_version: "00000000" })).status, 202);
  assert.deepEqual((await held(id)).body, before);
  assert.deepEqual(problem(await put(id, { ...asked, signs: F1.slice(1) })), [409, "same-id-different-body"]);
  assert.deepEqual(problem(await put(id, { ...asked, world: { ...asked.world, id: randomUUID() } })), [409, "same-id-different-body"]);
});

test("a home reaches only its own questions (T6)", async () => {
  const id = randomUUID(), asked = question();
  await put(id, asked);
  assert.deepEqual(problem(await held(id, { from: "home-b" })), [404, "not-found"]);
  assert.deepEqual(problem(await put(id, asked, { from: "home-b" })), [404, "not-found"]);
  assert.equal((await takeBack(id, "home-b")).status, 204);
  assert.equal((await held(id)).status, 200);
  assert.equal((await put(id, asked)).status, 202, "the other home's attempt must not count as taking it back");
  assert.deepEqual(problem(await held(randomUUID())), [404, "not-found"]);
});

test("a registry refuses a question under old rules, with too few signs, or with a sign nobody knows", async () => {
  assert.deepEqual(problem(await put(randomUUID(), question({ policy_version: "00000000" }))), [409, "policy-changed"]);
  assert.equal((await put(randomUUID(), question({ signs: F1.slice(0, 4) }))).status, 202);
  assert.deepEqual(problem(await put(randomUUID(), question({ signs: F1.slice(0, 4) }, "reg-6"), { at: "reg-6" })), [409, "not-accepted"]);
  assert.equal((await put(randomUUID(), question({ signs: F1.slice(0, 5) }, "reg-6"), { at: "reg-6" })).status, 202);
  const unknown = await put(randomUUID(), question({ signs: [...F1.slice(0, 4), "HP:9999999"] }));
  assert.deepEqual(problem(unknown), [400, "invalid-request"]);
  assert.equal(unknown.body.errors[0].field, "signs.4");
});

test("the shape of a question is checked, and unknown fields are refused", async () => {
  for (const wrong of [
    { signs: F1.slice(0, 3) }, { signs: [...F1, ...F1] }, { signs: [F1[0], F1[0], F1[1], F1[2]] }, { signs: [...F1.slice(0, 4), "0000966"] }, { source: "published" }, { source: "fictional", pmid: "123" },
    { source: "other" }, { extra: 1 }, { policy_version: "" }, { world: { id: "not-a-number", expires_at: inHours(1) } }, { world: { id: randomUUID().toUpperCase(), expires_at: inHours(1) } }, { world: { id: randomUUID() } },
  ]) assert.deepEqual(problem(await put(randomUUID(), question(wrong))), [400, "invalid-request"], JSON.stringify(wrong));
  assert.deepEqual(problem(await put("123", question())), [400, "invalid-request"]);
});

test("another site cannot make a world that is over, or that lives longer than 73 hours (T24)", async () => {
  for (const hours of [-1, 73.1, 500]) assert.deepEqual(problem(await put(randomUUID(), question({ world: { id: randomUUID(), expires_at: inHours(hours) } }))), [400, "invalid-request"]);
  const review = randomUUID();
  await sites.db("reg-4").query("INSERT INTO worlds (id, kind, expires_at) VALUES ($1, 'review', now() + interval '1 day')", [review]);
  assert.deepEqual(problem(await put(randomUUID(), question({ world: { id: review, expires_at: inHours(24) } }))), [400, "invalid-request"], "nor write into a review");
});

test("a question that was taken back is gone, and a late copy of it is refused (T5)", async () => {
  const id = randomUUID(), asked = question();
  await put(id, asked);
  const gone = await takeBack(id);
  assert.equal(gone.status, 204);
  assert.equal(gone.text, "");
  assert.deepEqual(problem(await held(id)), [404, "not-found"]);
  assert.deepEqual(problem(await put(id, asked)), [410, "taken-back"]);
  assert.equal((await takeBack(id)).status, 204);
  const early = randomUUID();
  assert.equal((await takeBack(early)).status, 204);
  assert.deepEqual(problem(await put(early, asked)), [410, "taken-back"], "taken back before it arrived");
});

test("sending and taking back at the same moment never leaves a question behind (T5)", async () => {
  for (let n = 0; n < 12; n++) {
    const id = randomUUID(), asked = question();
    const [sent, gone] = await Promise.all(n % 2 ? [put(id, asked), takeBack(id)] : [takeBack(id), put(id, asked)].reverse());
    assert.ok([202, 410].includes(sent!.status), String(sent!.status));
    assert.equal(gone!.status, 204);
    assert.equal((await held(id)).status, 404);
  }
});

test("two copies of one question at the same moment are one question", async () => {
  const id = randomUUID(), asked = question();
  assert.deepEqual((await Promise.all([put(id, asked), put(id, asked), put(id, asked)])).map(answer => answer.status), [202, 202, 202]);
  assert.equal((await rows("reg-4", asked.world.id)).filter(row => row.home_id === "home-a").length, 1);
});

test("a new world already holds three published questions of another home, and asking one of them does not double it (T26)", async () => {
  const published = [samples.p2.pmid, samples.p1.pmid, samples.p3.pmid].map(pmid => ({ home_id: "home-z", pmid }));
  const visited = sites.visitor("reg-2");
  await visited.post("/seats");
  const { rows: [{ world_id }] } = await sites.db("reg-2").query("SELECT world_id FROM seats");
  assert.deepEqual(await rows("reg-2", world_id), published);
  const asked = question({ source: "published", pmid: samples.p3.pmid, signs: samples.p3.signs }, "reg-2");
  assert.equal((await put(randomUUID(), asked, { at: "reg-2" })).status, 202);
  assert.deepEqual(await rows("reg-2", asked.world.id), [...published.slice(0, 2), { home_id: "home-a", pmid: samples.p3.pmid }]);
});

test("a question ends with its world or with the registry's own limit, and then it is as if it was never there (T17)", async () => {
  const id = randomUUID(), asked = question(), db = sites.db("reg-4");
  await put(id, asked);
  await db.query("UPDATE questions SET received_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = $1", [id]);
  assert.deepEqual(problem(await held(id)), [404, "not-found"]);
  const other = randomUUID(), late = question();
  await put(other, late);
  await db.query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() - interval '1 hour' WHERE id = $1", [late.world.id]);
  assert.deepEqual(problem(await held(other)), [404, "not-found"]);
  assert.deepEqual(problem(await put(randomUUID(), late)), [400, "invalid-request"], "a world that is over here takes no more questions");
  assert.equal((await takeBack(other)).status, 204);
});

test("a registry that keeps questions for a shorter time than the visit lasts, keeps them that short", async () => {
  const id = randomUUID(), { facts } = policyOf(sites.sites["reg-3"].site), days = facts.keeps_question_days;
  facts.keeps_question_days = 1;
  await put(id, question({}, "reg-3"), { at: "reg-3" });
  facts.keeps_question_days = days;
  const { body } = await held(id, { at: "reg-3" });
  assert.equal(Date.parse(body.expires_at) - Date.parse(body.received_at), 24 * HOUR);
});

test("the nightly round deletes questions whose time is over, and forgets the numbers of old ones", async () => {
  const [over, open, old] = [randomUUID(), randomUUID(), randomUUID()], db = sites.db("reg-2");
  for (const id of [over, open]) assert.equal((await put(id, question({}, "reg-2"), { at: "reg-2" })).status, 202);
  await db.query("UPDATE questions SET received_at = now() - interval '2 days', expires_at = now() - interval '1 minute' WHERE id = $1", [over]);
  await db.query("INSERT INTO taken_back_questions VALUES ($1, now() - interval '1 minute')", [old]);
  const { status, body } = await sites.send("reg-2", "GET", "/cron/upkeep", undefined, { Authorization: "Bearer local cron secret" });
  assert.equal(status, 200);
  assert.deepEqual([body.deleted.questions, body.deleted.taken_back_questions], [1, 1]);
  assert.deepEqual((await db.query("SELECT id FROM questions WHERE id = ANY($1)", [[over, open]])).rows, [{ id: open }]);
});

test("the answer does not say whether a child in the list looks alike (T20)", async () => {
  const alike = await put(randomUUID(), question()), nobody = await put(randomUUID(), question({ signs: samples.f2.signs }));
  const seen = ({ status, text, headers }: Answer) => ({ status, text, headers: [...headers].filter(([name]) => name !== "x-request-id") });
  assert.deepEqual(seen(alike), seen(nobody));
});
