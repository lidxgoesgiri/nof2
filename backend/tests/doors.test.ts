import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { LOCAL_LIMITS } from "../src/platform/limits.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";
import { askedBy } from "./story.ts";

let sites: Sites<"home-a" | "home-b" | "reg-4" | "reg-5">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-4", "reg-5"]); });
afterEach(() => { for (const id of ["home-a", "home-b"] as const) sites.sites[id].site.config.limits = LOCAL_LIMITS; });
after(() => sites.stop());

type Home = "home-a" | "home-b";
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
const AGREED = { language: "interpreter", channel: "letters", companion: "coordinator_present", first_share: "shared_signs", photos: "never", pace: "within_a_month" };
const NAMES = { ...AGREED, first_share: "first_names" };
const SHARED = ["HP:0000966", "HP:0002046"];
/** Ten different packages that both families of the demo turn down for their language or accept. */
const OTHERS = ["en", "es", "fr", "id", "interpreter"].flatMap(language => ["letters", "voice"].map(channel => ({ ...AGREED, language, channel, pace: "no_deadline" })));

const over = (home: Home, world: string) => sites.db(home).query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() - interval '1 hour' WHERE id = $1", [world]);
const visitor = async (home: Home) => { const seat = sites.visitor(home); await seat.post("/seats"); return seat; };
/** One door as its registry holds it: what the door is for, its secret, and the calls a registry can make. */
const doorAt = (home: Home, what: object, registry: "reg-4" | "reg-5" = "reg-4") => {
  const id = randomUUID(), secret = randomBytes(32).toString("base64url"), content = { ...what, token_hash: createHash("sha256").update(secret).digest("base64url") };
  const say = (method: string, path: string, body: unknown, from = registry) => sites.signed(from, home, method, `/doors/${id}${path}`, body);
  return {
    id, secret, content,
    make: (change: object = {}, from = registry) => say("PUT", "", { ...content, ...change }, from),
    check: (terms: Record<string, string>, token: string = secret) => sites.send(home, "GET", `/doors/${id}/check?${new URLSearchParams(terms)}`, undefined, { "X-Door-Token": token }),
    letter: (terms: object = AGREED, shared_signs = SHARED, from = registry) => say("PUT", "/letter", { terms, shared_signs }, from),
    open: (terms: object = AGREED, other: object = {}, from = registry) => say("POST", "/open", { terms, other }, from),
    close: (from = registry) => say("POST", "/close", {}, from),
    state: async () => (await sites.db(home).query("SELECT state FROM doors WHERE id = $1", [id])).rows[0]?.state,
    letters: async () => (await sites.db(home).query("SELECT 1 FROM letters WHERE door_id = $1", [id])).rowCount,
  };
};
const asker = async () => { const story = await askedBy(sites, "f1", "reg-4"); return { ...story, door: doorAt("home-a", { world: story.world, side: "asker", question_id: story.question_id }) }; };
const newWorld = () => ({ id: randomUUID(), expires_at: new Date(Date.now() + 72 * 3_600_000).toISOString() });
const listed = async (world = newWorld()) => { const door = doorAt("home-b", { world, side: "listed", sample_id: "b1" }); assert.deepEqual([(await door.make()).status, await door.state()], [201, "talking"]); return door; };

test("a family sees what it wishes for a first contact, and can change it for this visit", async () => {
  const mine = await visitor("home-a"), other = await visitor("home-a"), wishes = { ...samples.f1.contact_terms, photos: ["after_first_contact", "never"] };
  assert.deepEqual((await mine.get("/contact-terms/f1")).body, { sample_id: "f1", terms: samples.f1.contact_terms, changed_at: null });
  const { status, body } = await mine.put("/contact-terms/f1", { terms: wishes });
  assert.equal(status, 200);
  assert.ok(Math.abs(Date.parse(body.changed_at) - Date.now()) < 10_000);
  assert.deepEqual(body, { sample_id: "f1", terms: wishes, changed_at: body.changed_at });
  assert.deepEqual((await mine.get("/contact-terms/f1")).body, body);
  assert.deepEqual((await mine.put("/contact-terms/f1", { terms: samples.f1.contact_terms })).body.terms, samples.f1.contact_terms, "and change it again");
  assert.equal((await other.get("/contact-terms/f1")).body.changed_at, null, "nobody else sees that");
});

test("only the families of this home have wishes, and only wishes the six terms know", async () => {
  const mine = await visitor("home-a"), terms = samples.f1.contact_terms;
  for (const sample of ["b1", "p1", "f9"]) for (const answer of [await mine.get(`/contact-terms/${sample}`), await mine.put(`/contact-terms/${sample}`, { terms })]) assert.deepEqual(problem(answer), [404, "not-found"], sample);
  const { pace: _, ...five } = terms;
  for (const wrong of [five, { ...terms, photos: [] }, { ...terms, photos: ["never", "never"] }, { ...terms, photos: ["sometimes"] }, { ...terms, fee: ["none"] }]) assert.deepEqual(problem(await mine.put("/contact-terms/f1", { terms: wrong })), [400, "invalid-request"]);
  assert.deepEqual(problem(await sites.send("home-a", "GET", "/contact-terms/f1")), [401, "no-seat"]);
  assert.deepEqual(problem(await mine.call("PUT", "/contact-terms/f1", { terms }, { Origin: "https://elsewhere.test" })), [403, "origin-not-allowed"]);
});

test("a registry opens a door to the family that asked it, once", async () => {
  const { door, question_id, world } = await asker(), made = await door.make();
  assert.deepEqual([made.status, made.body], [201, { state: "talking" }]);
  const again = await door.make();
  assert.deepEqual([again.status, again.body], [200, { state: "talking" }]);
  const elsewhere = await askedBy(sites, "f1", "reg-4");
  for (const change of [{ token_hash: doorAt("home-a", {}).content.token_hash }, { question_id: elsewhere.question_id, world: elsewhere.world }]) assert.deepEqual(problem(await door.make(change)), [409, "same-id-different-body"]);
  for (const wrong of [{ question_id: randomUUID() }, { world: elsewhere.world }]) assert.deepEqual(problem(await doorAt("home-a", { world, side: "asker", question_id, ...wrong }).make()), [404, "not-found"], JSON.stringify(wrong));
  assert.deepEqual(problem(await doorAt("home-a", { world, side: "asker", question_id }, "reg-5").make()), [404, "not-found"], "the envelope went to another registry");
  for (const wrong of [{ side: "listed" }, { sample_id: "f1" }, { token_hash: "short" }, { question_id: undefined }, { world: undefined }]) assert.deepEqual(problem(await door.make(wrong)), [400, "invalid-request"], JSON.stringify(wrong));
});

test("no door leads to a family whose question was refused or taken back, or to a child from a paper", async () => {
  const refused = await asker(), back = await asker(), paper = await askedBy(sites, "p1", "reg-4");
  await sites.db("home-a").query("UPDATE envelopes SET state = 'refused', refusal = 'policy-changed' WHERE question_id = $1", [refused.question_id]);
  assert.deepEqual(problem(await refused.door.make()), [404, "not-found"]);
  await back.family.post(`/asks/${back.ask}/take-back`);
  assert.deepEqual(problem(await back.door.make()), [410, "taken-back"]);
  assert.deepEqual(problem(await doorAt("home-a", { world: paper.world, side: "asker", question_id: paper.question_id }).make()), [404, "not-found"]);
});

test("a registry opens a door to a family on its own list, and to nobody else's", async () => {
  const world = newWorld(), door = await listed(world);
  assert.deepEqual((await door.make()).status, 200);
  assert.deepEqual((await listed(world)).id === door.id, false, "a second contact in the same visit has its own door");
  for (const [home, sample_id] of [["home-b", "b2"], ["home-b", "f1"], ["home-a", "f1"], ["home-b", "b9"]] as const) assert.deepEqual(problem(await doorAt(home, { world, side: "listed", sample_id }).make()), [404, "not-found"], `${home} ${sample_id}`);
  assert.deepEqual(problem(await door.make({ sample_id: "b2" }, "reg-5")), [404, "not-found"], "nor over a door of another registry");
  assert.deepEqual(problem(await door.make({ world: newWorld() })), [409, "same-id-different-body"]);
  await over("home-b", world.id);
  assert.deepEqual(problem(await doorAt("home-b", { world, side: "listed", sample_id: "b1" }).make()), [404, "not-found"], "a visit that is over stays over");
});

test("two copies of one door at the same moment are one door", async () => {
  const { door } = await asker(), both = await Promise.all([door.make(), door.make(), door.make()]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 200, 201]);
});

test("a family's agent answers a package term by term, and says only what it would rather have", async () => {
  const { door } = await asker(), hers = await listed();
  await door.make();
  const first = { language: "en", channel: "letters", companion: "coordinator_present", first_share: "first_names", photos: "after_first_contact", pace: "within_a_month" }, ok = { ok: true };
  const his = await door.check(first);
  assert.equal(his.status, 200);
  assert.deepEqual(his.body, { proposal: first, answers: { language: ok, channel: ok, companion: ok, first_share: ok, photos: { ok: false, rather: "never" }, pace: ok }, all_ok: false, proposals_left: 5 });
  assert.deepEqual((await hers.check(first)).body.answers, { language: { ok: false, rather: "interpreter" }, channel: ok, companion: ok, first_share: { ok: false, rather: "shared_signs" }, photos: ok, pace: ok });
  for (const one of [door, hers]) assert.deepEqual((await one.check(AGREED)).body, { proposal: AGREED, answers: Object.fromEntries(Object.keys(AGREED).map(term => [term, ok])), all_ok: true, proposals_left: 4 });
});

test("a door answers six different packages, and the same one as often as it is asked (T12)", async () => {
  const { door } = await asker(), [first, ...rest] = OTHERS;
  await door.make();
  assert.deepEqual([(await door.check(first!)).body.proposals_left, (await door.check(first!)).body.proposals_left], [5, 5]);
  const answers = await Promise.all(rest.map(terms => door.check(terms)));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 200, 200, 200, 200, 429, 429, 429, 429], "also when they all come at once");
  assert.deepEqual(problem(answers.find(({ status }) => status === 429)!), [429, "too-many-proposals"]);
  assert.deepEqual([(await door.check(first!)).status, (await door.check(first!)).body.proposals_left], [200, 0]);
  assert.deepEqual(problem(await door.check({ ...first!, photos: "sometimes" })), [400, "invalid-request"]);
});

test("packages for one door are counted one after another, so asking all at once gains nothing (T12)", async () => {
  const { door } = await asker(), somebody = await sites.db("home-a").connect();
  let answered = false;
  await door.make();
  await somebody.query("BEGIN");
  await somebody.query("SELECT 1 FROM doors WHERE id = $1 FOR NO KEY UPDATE", [door.id]);
  const check = door.check(OTHERS[0]!).finally(() => { answered = true; });
  await new Promise(done => setTimeout(done, 100));
  assert.equal(answered, false, "waits for its turn");
  await somebody.query("COMMIT");
  somebody.release();
  assert.equal((await check).status, 200);
});

test("without its secret a door does not exist, and guessing is counted (T12)", async () => {
  const { door } = await asker(), nowhere = doorAt("home-a", {});
  await door.make();
  for (const answer of [await door.check(AGREED, nowhere.secret), await door.check(AGREED, ""), await door.check(AGREED, `${door.secret}x`), await nowhere.check(AGREED), await sites.send("home-a", "GET", `/doors/${door.id}/check?${new URLSearchParams(AGREED)}`), await sites.send("home-a", "GET", "/doors/me/check", undefined, { "X-Door-Token": door.secret })]) assert.deepEqual(problem(answer), [404, "not-found"]);
  assert.equal((await door.check(AGREED)).body.proposals_left, 5, "a wrong guess costs the family nothing");
  await sites.db("home-a").query("DELETE FROM rate_counters"); // counts from above could fall into the windows below
  sites.sites["home-a"].site.config.limits = { ...LOCAL_LIMITS, refused: { max: 1, seconds: 600 }, doorChecks: { max: 2, seconds: 600 } };
  const [first, guess] = [await door.check(AGREED, nowhere.secret), await door.check(AGREED, nowhere.secret)];
  assert.deepEqual([problem(first), problem(guess)], [[404, "not-found"], [429, "rate-limited"]]);
  assert.ok(Number(guess.headers.get("retry-after")) > 0);
  assert.deepEqual([(await door.check(AGREED)).status, (await door.check(AGREED)).status, (await door.check(AGREED)).status], [200, 200, 429], "each door has its own limit");
});

test("a letter waits until it is opened, and brings back what this family shares first", async () => {
  const { door, family } = await asker();
  await door.make();
  await family.put("/contact-terms/f1", { terms: { ...samples.f1.contact_terms, first_share: ["shared_signs", "first_names", "first_names_and_country"] } });
  for (const [first_share, share] of [["shared_signs", {}], ["first_names", { first_name: "Nora" }], ["first_names_and_country", { first_name: "Nora", country: "Ireland" }]] as const) {
    const terms = { ...AGREED, first_share }, { status, body } = await door.letter(terms);
    assert.deepEqual([status, body], [200, { share }]);
    assert.deepEqual((await door.letter(terms)).body, { share }, "also when it is asked again");
  }
  assert.equal(await door.state(), "held");
  assert.deepEqual((await family.get("/letters")).body, { letters: [] }, "a letter that waits is not shown");
});

test("a letter under terms the family does not accept is turned down, and costs a proposal", async () => {
  const { door, family } = await asker();
  await door.make();
  const no = await door.letter({ ...AGREED, photos: "after_first_contact", language: "fr" });
  assert.deepEqual(problem(no), [409, "terms-not-accepted"]);
  assert.deepEqual(no.body.errors, [{ field: "language", problem: "rather en" }, { field: "photos", problem: "rather never" }]);
  assert.deepEqual([await door.state(), await door.letters()], ["talking", 0]);
  assert.equal((await door.check(AGREED)).body.proposals_left, 4);
  for (const terms of OTHERS.slice(0, 4)) await door.check(terms);
  assert.deepEqual(problem(await door.letter(OTHERS[5])), [429, "too-many-proposals"], "so sending can not be used to guess (T12)");
  assert.equal((await door.letter(AGREED)).status, 200, "what was asked before may still be sent");
  await family.put("/contact-terms/f1", { terms: { ...samples.f1.contact_terms, language: ["es"] } });
  assert.equal((await door.letter(AGREED)).status, 200, "a letter that waits is not asked about again");
  assert.deepEqual(problem(await door.letter(OTHERS[0])), [409, "terms-not-accepted"], "another one is, under the wishes of now");
  assert.deepEqual([await door.state(), await door.letters()], ["held", 1], "and the first keeps waiting");
});

test("a letter opens under exactly the terms it was held with, and shows no more than agreed (T14, T16)", async () => {
  const { door, family } = await asker();
  await door.make();
  assert.deepEqual(problem(await door.open()), [409, "letter-changed"], "there is no letter yet");
  await door.letter(NAMES);
  assert.deepEqual(problem(await door.open(AGREED)), [409, "letter-changed"], "a late letter took its place");
  for (const other of [{ first_name: "Lucía", country: "Chile" }, { first_name: "Lucía", country: undefined, age: 6 }]) assert.notEqual((await door.open(NAMES, other)).status, 200);
  assert.deepEqual(problem(await door.open(NAMES, { first_name: "Lucía", country: "Chile" })), [422, "more-than-agreed"]);
  assert.deepEqual(problem(await door.open(AGREED, { first_name: "Lucía" })), [422, "more-than-agreed"]);
  const less = await door.open(NAMES, {});
  assert.deepEqual([...problem(less), less.body.errors[0].field], [400, "invalid-request", "other.first_name"]);
  assert.equal(await door.state(), "held");
  const opened = await door.open(NAMES, { first_name: "Lucía" });
  assert.deepEqual([opened.status, opened.body], [200, { state: "opened" }]);
  assert.equal((await door.open(NAMES, { first_name: "Lucía" })).status, 200);
  const { letters } = (await family.get("/letters")).body, { opened_at } = letters[0];
  assert.ok(Math.abs(Date.parse(opened_at) - Date.now()) < 10_000);
  assert.deepEqual(letters, [{
    id: door.id, registry_id: "reg-4", registry_name: "Dahlia", side: "asker", sample_id: "f1", terms: NAMES,
    shared_signs: [{ id: "HP:0000966", name: "Hypohidrosis", plain: "Decreased ability to sweat" }, { id: "HP:0002046", name: "Heat intolerance", plain: letters[0].shared_signs[1].plain }],
    other: { first_name: "Lucía", country: null }, opened_at,
  }]);
  assert.deepEqual([(await door.letter(NAMES)).body, problem(await door.letter(AGREED)), problem(await door.open(AGREED))], [{ share: { first_name: "Nora" } }, [409, "already-sent"], [409, "letter-changed"]]);
  assert.deepEqual(problem(await door.check(NAMES)), [410, "door-closed"], "nothing is left to ask");
  assert.deepEqual((await (await visitor("home-a")).get("/letters")).body, { letters: [] }, "nobody else sees it");
});

test("a door that is closed stays closed and keeps no letter, whatever arrives late", async () => {
  const { door } = await asker(), hers = await listed();
  await door.make();
  for (const one of [door, hers]) { await one.letter(); assert.equal(await one.letters(), 1); }
  await hers.open();
  for (const one of [door, hers]) {
    assert.equal((await one.close("reg-5")).status, 204);
    assert.notEqual(await one.state(), "closed", "another registry can not close it");
    const closed = await one.close();
    assert.deepEqual([closed.status, closed.text, await one.state(), await one.letters()], [204, "", "closed", 0]);
    for (const late of [await one.make(), await one.check(AGREED), await one.letter(), await one.open()]) assert.deepEqual(problem(late), [410, "door-closed"]);
    assert.equal((await one.close()).status, 204);
    assert.equal(await one.state(), "closed");
  }
  assert.equal((await doorAt("home-b", {}).close()).status, 204, "a door that never was needs no closing");
});

test("a registry reaches only its own doors (T6)", async () => {
  const door = await listed();
  await door.letter();
  for (const answer of [await door.letter(AGREED, SHARED, "reg-5"), await door.open(AGREED, {}, "reg-5"), await doorAt("home-b", {}).letter(), await doorAt("home-b", {}).open()]) assert.deepEqual(problem(answer), [404, "not-found"]);
  for (const [method, path, body] of [["PUT", "", door.content], ["PUT", "/letter", { terms: AGREED, shared_signs: SHARED }], ["POST", "/open", { terms: AGREED, other: {} }], ["POST", "/close", {}]] as const) assert.deepEqual(problem(await sites.signed("home-a", "home-b", method, `/doors/${door.id}${path}`, body)), [401, "bad-signature"], "homes open no doors");
  assert.equal(await door.state(), "held");
});

test("taking a question back closes the doors behind it, except one whose letter is already open", async () => {
  const talking = await asker(), held = await asker(), opened = await asker();
  for (const { door } of [talking, held, opened]) await door.make();
  for (const { door } of [held, opened]) await door.letter();
  await opened.door.open();
  for (const { family, ask } of [talking, held, opened]) assert.equal((await family.post(`/asks/${ask}/take-back`)).status, 200);
  assert.deepEqual([await talking.door.state(), await held.door.state(), await held.door.letters(), await opened.door.state()], ["closed", "closed", 0, "opened"]);
  for (const { door } of [talking, held]) for (const late of [await door.make(), await door.letter(), await door.open()]) assert.deepEqual(problem(late), [410, "taken-back"]);
  const { policy } = (await talking.family.get("/registries")).body.registries.find(({ id }: { id: string }) => id === "reg-4"), ask = randomUUID();
  await talking.family.put(`/asks/${ask}`, { sample_id: "f1", signs: samples.f1.signs, registries: [{ id: "reg-4", policy_version: policy.version }] });
  const { rows: [next] } = await sites.db("home-a").query("SELECT question_id FROM envelopes WHERE ask_id = $1", [ask]);
  assert.deepEqual(problem(await talking.door.make({ question_id: next.question_id })), [409, "same-id-different-body"], "a family that asks again gets a door of its own");
  assert.equal((await opened.family.get("/letters")).body.letters.length, 1);
});

test("a door that is opened while its question is being taken back never stays open", async () => {
  for (let n = 0; n < 8; n++) {
    const { door, family, ask } = await asker(), [made] = await Promise.all([door.make(), family.post(`/asks/${ask}/take-back`)]);
    assert.ok([201, 410].includes(made.status), String(made.status));
    assert.ok([undefined, "closed"].includes(await door.state()));
  }
});

test("when a visit is over, its doors, letters and wishes are as if they were never there (T17)", async () => {
  const { door, family, world } = await asker();
  await door.make();
  await door.letter();
  await door.open();
  await over("home-a", world.id);
  for (const answer of [await door.make(), await door.check(AGREED), await door.letter(), await door.open()]) assert.deepEqual(problem(answer), [404, "not-found"]);
  for (const answer of [await family.get("/letters"), await family.get("/contact-terms/f1")]) assert.deepEqual(problem(answer), [401, "no-seat"]);
});
