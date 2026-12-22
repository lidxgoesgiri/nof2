import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, afterEach, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { seedChildren } from "../scripts/lib/seed.ts";
import { EVEN_MS } from "../src/registry/questions.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";
import { allClosed, askedBy, HOMES, matched, STORIES, type Matched } from "./story.ts";

let sites: Sites<"home-a" | "home-b" | "reg-4" | "reg-5" | "reg-6">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-4", "reg-5", "reg-6"]); });
afterEach(() => { sites.down.clear(); sites.wire.before = sites.wire.after = async () => {}; });
after(() => sites.stop());

const golden = JSON.parse(readFileSync(new URL("golden.json", import.meta.url), "utf8"));
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
const { first: FIRST, settled: SETTLED } = STORIES.f1;
const yes = (terms: object) => Object.fromEntries(Object.keys(terms).map(term => [term, { ok: true }]));
/** The other family's own page, reached from the desk. */
const otherFamily = async ({ desk }: Matched) => { const page = sites.visitor("home-b"); assert.equal((await page.post("/seats", { pass: (await desk.post("/passes", { to: "home-b" })).body.url.split("#pass=")[1] })).status, 200); return page; };
const talking = async (sample: "f1" | "f2" = "f1") => { const story = await matched(sites, sample); assert.equal((await story.make()).body.state, "talking"); return story; };
/** A second question on the same desk, also decided, for a pair with the same child. */
const copied = async ({ desk, question_id, child_id }: Matched) => {
  const id = randomUUID();
  await sites.db("reg-4").query("INSERT INTO questions (id, world_id, home_id, source, signs, policy_version, body_hash, expires_at) SELECT $2, world_id, home_id, source, signs, policy_version, body_hash, expires_at FROM questions WHERE id = $1", [question_id, id]);
  assert.equal((await desk.put(`/desk/pairs/${id}/${child_id}/verdict`, { verdict: "look_closer" })).status, 200);
  return id;
};
const watch = () => { const calls: string[] = []; sites.wire.before = async (to, request) => { calls.push(`${request.method} ${to} ${new URL(request.url).pathname.split("/").slice(5).join("/") || "door"}`); }; return calls; };

test("a coordinator opens a talk between two homes, exactly as the contract shows", async () => {
  const story = await matched(sites), { status, body } = await story.make(), { changed_at, asker, listed } = body;
  assert.equal(status, 201);
  assert.ok(Math.abs(Date.parse(changed_at) - Date.now()) < 10_000);
  assert.deepEqual(body, {
    id: story.id, question_id: story.question_id, child_id: "dahlia-059", state: "talking", close_reason: null,
    options: { language: ["en", "es", "interpreter"], channel: ["letters", "voice", "video"], companion: ["coordinator_present", "coordinator_on_call"], first_share: ["first_names", "shared_signs"], photos: ["after_first_contact", "never"], pace: ["within_a_month", "no_deadline"] }, terms: null,
    asker: { home_id: "home-a", agent: "http://localhost:4101/door/family_door", door: asker.door }, listed: { home_id: "home-b", agent: "http://localhost:4102/door/family_door", door: listed.door }, changed_at,
  });
  assert.deepEqual([(await story.make()).status, (await story.make()).body], [200, body]);
  assert.deepEqual((await story.get()).body, body);
  const desk = await story.desk.get("/desk");
  assert.deepEqual(desk.body.pairs[0].contact, { id: story.id, state: "talking", close_reason: null });
  for (const { door } of [asker, listed]) assert.ok(!desk.text.includes(door.split(".")[1]), "the desk shows no secret");
});

test("the key to each door opens only that door, and is kept nowhere", async () => {
  const { asker, listed } = (await (await matched(sites)).make()).body, query = new URLSearchParams(FIRST), [[a, keyA], [b, keyB]] = [asker, listed].map(({ door }: { door: string }) => door.split(".") as [string, string]) as [[string, string], [string, string]];
  const check = (home: (typeof HOMES)[number], door: string, key: string) => sites.send(home, "GET", `/doors/${door}/check?${query}`, undefined, { "X-Door-Token": key });
  assert.deepEqual([(await check("home-a", a, keyA)).status, (await check("home-b", b, keyB)).status, (await check("home-a", a, keyB)).status, (await check("home-b", b, keyA)).status], [200, 200, 404, 404]);
  for (const [id, table] of [["reg-4", "contacts"], ["home-a", "doors"], ["home-b", "doors"]] as const) {
    const { rows } = await sites.db(id).query(`SELECT t::text AS row FROM ${table} t`);
    for (const key of [keyA, keyB]) assert.ok(!rows.some(({ row }) => row.includes(key)), `${id} ${table}`);
  }
});

test("both stories settle on the second package, and both families can read the same letter", async () => {
  for (const [sample, other, no] of [
    ["f1", "b1", { asker: { photos: "never" }, listed: { language: "interpreter", first_share: "shared_signs" } }],
    ["f2", "b2", { asker: { language: "fr", channel: "letters" }, listed: { companion: "coordinator_on_call" } }],
  ] as const) {
    const story = await talking(sample), { first, settled } = STORIES[sample], page = await otherFamily(story);
    const said = (wishes: object) => ({ answers: { ...yes(first), ...Object.fromEntries(Object.entries(wishes).map(([term, rather]) => [term, { ok: false, rather }])) }, all_ok: false, proposals_left: 5 });
    const one = await story.ask(first);
    assert.equal(one.status, 200);
    assert.deepEqual(one.body, { proposal: first, asker: said(no.asker), listed: said(no.listed) }, sample);
    const all = { answers: yes(settled), all_ok: true, proposals_left: 4 };
    assert.deepEqual((await story.ask(settled)).body, { proposal: settled, asker: all, listed: all });
    const sent = await story.send();
    assert.equal(sent.status, 200);
    assert.deepEqual([sent.body.state, sent.body.terms, sent.body.asker.door, sent.body.listed.door], ["sent", settled, null, null]);
    assert.deepEqual((await story.get()).body, sent.body);
    for (const [family, side, sample_id] of [[story.family, "asker", sample], [page, "listed", other]] as const) {
      const [letter, ...more] = (await family.get("/letters")).body.letters;
      assert.deepEqual([more.length, letter.side, letter.sample_id, letter.registry_id, letter.registry_name, letter.terms, letter.other], [0, side, sample_id, story.registry, sample === "f1" ? "Dahlia" : "Elm", settled, { first_name: null, country: null }]);
      assert.deepEqual(letter.shared_signs.map(({ id }: { id: string }) => id), golden.pairs[sample].shared_signs, "only what both children have, never the narrower sign of one of them");
    }
  }
});

test("first names are exchanged only when both families want that", async () => {
  const story = await talking("f2"), page = await otherFamily(story);
  assert.equal((await story.send({ ...STORIES.f2.settled, first_share: "first_names" })).body.state, "sent");
  assert.deepEqual([(await story.family.get("/letters")).body.letters[0].other, (await page.get("/letters")).body.letters[0].other], [{ first_name: samples.b2.family.first_name, country: null }, { first_name: samples.f2.family.first_name, country: null }]);
});

test("a contact needs a pair on this desk, two families, and a decision to look closer (T9, T11)", async () => {
  const story = await askedBy(sites, "f1", "reg-4"), { desk, question_id } = story, paper = sites.visitor("reg-6"), pair = `/desk/pairs/${question_id}/dahlia-059/verdict`;
  const open = (body: object, seat = desk) => seat.put(`/desk/contacts/${randomUUID()}`, body), mine = { question_id, child_id: "dahlia-059" };
  assert.deepEqual(problem(await open({ question_id, child_id: "dahlia-001" })), [404, "not-found"]);
  assert.deepEqual(problem(await open({ question_id: randomUUID(), child_id: "dahlia-059" })), [404, "not-found"]);
  assert.deepEqual(problem(await open(mine)), [409, "verdict-needed"]);
  await desk.put(pair, { verdict: "cannot_tell" });
  assert.deepEqual(problem(await open(mine)), [409, "verdict-needed"]);
  await paper.post("/seats");
  const [published] = (await paper.get("/desk")).body.pairs, both = { question_id: published.question_id, child_id: published.child_id };
  assert.equal((await paper.put(`/desk/pairs/${both.question_id}/${both.child_id}/verdict`, { verdict: "look_closer" })).status, 200);
  assert.deepEqual(problem(await open(both, paper)), [409, "published-child"], "there is no family behind a published report");
  for (const wrong of [{}, { question_id }, { ...mine, note: "hello" }, { question_id: "1", child_id: "dahlia-059" }]) assert.deepEqual(problem(await open(wrong)), [400, "invalid-request"]);
  assert.equal((await sites.db("reg-4").query("SELECT 1 FROM contacts WHERE question_id = $1", [question_id])).rowCount, 0);
});

test("a pair has one contact, and a number stands for one contact (T11)", async () => {
  const story = await talking(), { desk, question_id, child_id, id } = story, other = await matched(sites);
  assert.deepEqual(problem(await desk.put(`/desk/contacts/${randomUUID()}`, { question_id, child_id })), [409, "contact-exists"]);
  assert.deepEqual(problem(await other.desk.put(`/desk/contacts/${id}`, { question_id: other.question_id, child_id })), [404, "not-found"], "the number belongs to another visit");
  assert.deepEqual(problem(await desk.put(`/desk/contacts/${id}`, { question_id: await copied(story), child_id })), [409, "same-id-different-body"]);
  await story.close();
  assert.deepEqual(problem(await desk.put(`/desk/contacts/${randomUUID()}`, { question_id, child_id })), [409, "contact-exists"], "also when it is closed");
  assert.deepEqual([(await story.make()).status, (await story.get()).body.state], [200, "closed"]);
});

test("many contacts for one pair at the same moment are one contact, and never an error of ours (T11)", async () => {
  const { desk, question_id, child_id } = await matched(sites), number = randomUUID(), open = (id: string) => desk.put(`/desk/contacts/${id}`, { question_id, child_id });
  const answers = await Promise.all([number, number, number, randomUUID(), randomUUID()].map(open)), known = answers.slice(0, 3).map(({ status }) => status);
  assert.equal(answers.filter(({ status }) => status === 201).length, 1);
  assert.ok(answers.every(({ status }) => [200, 201, 409].includes(status)), JSON.stringify(answers.map(({ status }) => status)));
  assert.equal(new Set(known.map(status => status === 409)).size, 1, "one number gets one kind of answer");
  assert.equal((await sites.db("reg-4").query("SELECT 1 FROM contacts WHERE question_id = $1", [question_id])).rowCount, 1);
  const clash = (pairs: { desk: Matched["desk"]; question_id: string }[], id = randomUUID()) => Promise.all(pairs.map(({ desk, question_id }) => desk.put(`/desk/contacts/${id}`, { question_id, child_id })));
  const visits = await clash([await matched(sites), await matched(sites)]), one = await matched(sites);
  assert.deepEqual(visits.map(({ status }) => status === 201).sort(), [false, true]);
  assert.ok(visits.every(({ status }) => [201, 404, 409].includes(status)));
  assert.deepEqual((await clash([one, { desk: one.desk, question_id: await copied(one) }])).map(problem).sort(), [[201, undefined], [409, "same-id-different-body"]], "one number for two pairs of one desk");
});

test("nobody reaches a contact of another visitor (T6)", async () => {
  const story = await talking(), other = (await matched(sites)).desk, before = await story.atHomes();
  for (const answer of [await other.get(story.path), await other.post(`${story.path}/ask-homes`, { terms: FIRST }), await other.post(`${story.path}/send`, { terms: SETTLED }), await other.post(`${story.path}/close`, { reason: "coordinator" }), await story.desk.get(`/desk/contacts/${randomUUID()}`)]) assert.deepEqual(problem(answer), [404, "not-found"]);
  assert.deepEqual(problem(await sites.send("reg-4", "GET", story.path)), [401, "no-seat"]);
  for (const [path, body] of [["/ask-homes", { terms: FIRST }], ["/send", { terms: SETTLED }], ["/close", { reason: "coordinator" }]] as const) assert.deepEqual(problem(await story.desk.call("POST", story.path + path, body, { Origin: "https://elsewhere.test" })), [403, "origin-not-allowed"]);
  assert.deepEqual([(await story.kept())!.state, await story.atHomes()], ["talking", before]);
});

test("a package the registry itself does not offer is never put to a family", async () => {
  const story = await talking(), calls = watch();
  for (const answer of [await story.ask({ ...SETTLED, language: "fr" }), await story.send({ ...SETTLED, language: "fr" })]) {
    assert.deepEqual(problem(answer), [409, "terms-not-accepted"]);
    assert.deepEqual(answer.body.errors, [{ field: "language", problem: "is not offered by this registry" }]);
  }
  for (const wrong of [{ ...SETTLED, language: "klingon" }, { language: "en" }]) assert.deepEqual(problem(await story.ask(wrong)), [400, "invalid-request"]);
  assert.deepEqual([calls, (await story.get()).body.state], [[], "talking"]);
});

test("a home that does not answer is named by an empty place, and the other one is still heard", async () => {
  const story = await talking();
  sites.down.add("home-b");
  const { status, body } = await story.ask(SETTLED);
  assert.deepEqual([status, body.asker.all_ok, body.listed], [200, true, null]);
  sites.down.add("home-a");
  assert.deepEqual((await story.ask(SETTLED)).body, { proposal: SETTLED, asker: null, listed: null });
});

test("a letter a family turns down leaves the talk open, and says which term it was", async () => {
  const story = await talking(), no = await story.send(FIRST);
  assert.deepEqual(problem(no), [409, "terms-not-accepted"]);
  assert.deepEqual(no.body.errors, [{ field: "asker.photos", problem: "rather never" }, { field: "listed.language", problem: "rather interpreter" }, { field: "listed.first_share", problem: "rather shared_signs" }]);
  const { body } = await story.get();
  assert.deepEqual([body.state, body.terms, typeof body.asker.door], ["talking", null, "string"]);
  assert.deepEqual((await story.family.get("/letters")).body, { letters: [] });
  assert.equal((await story.send()).body.state, "sent", "and the next one can still be sent");
});

test("after six packages a family is not asked any more, whichever way they came (T12)", async () => {
  const story = await talking(), more = ["en", "es"].flatMap(language => ["voice", "video"].map(channel => ({ ...SETTLED, language, channel })));
  for (const terms of [FIRST, ...more]) assert.equal((await story.ask(terms)).status, 200);
  assert.deepEqual(problem(await story.send({ ...FIRST, language: "es" })), [409, "terms-not-accepted"]);
  for (const answer of [await story.ask(SETTLED), await story.send()]) assert.deepEqual(problem(answer), [429, "too-many-proposals"]);
  assert.equal((await story.get()).body.state, "talking");
  assert.equal((await story.ask(FIRST)).status, 200, "what was asked before is still answered");
});

test("a letter is sent once; the same again changes nothing and another one is refused", async () => {
  const story = await talking(), calls = watch();
  assert.equal((await story.send()).body.state, "sent");
  assert.deepEqual([calls.slice(0, 2).sort(), calls.slice(2)], [["PUT home-a letter", "PUT home-b letter"], ["POST home-a open", "POST home-b open"]], "both are asked before either may read it, and the asking family opens first");
  assert.deepEqual([(await story.send()).status, (await story.send()).body.state, calls.length], [200, "sent", 4]);
  for (const answer of [await story.send(FIRST), await story.close()]) assert.deepEqual(problem(answer), [409, "already-sent"]);
  assert.deepEqual(problem(await story.ask(SETTLED)), [409, "contact-closed"]);
  assert.deepEqual([(await story.kept())!.state, await story.atHomes()], ["sent", ["opened", "opened"]]);
});

test("a sign that only one of the children has never goes into a letter", async () => {
  const story = await talking();
  await sites.db("reg-4").query("UPDATE questions SET signs = signs || 'HP:0000023'::text WHERE id = $1", [story.question_id]);
  await story.send();
  assert.deepEqual((await story.family.get("/letters")).body.letters[0].shared_signs.map(({ id }: { id: string }) => id), golden.pairs.f1.shared_signs);
});

test("a registry that keeps questions shorter than a visit lasts has no contact left for one that is over", async () => {
  const story = await talking();
  await sites.db("reg-4").query("UPDATE questions SET received_at = now() - interval '1 day', expires_at = now() - interval '1 second' WHERE id = $1", [story.question_id]);
  for (const answer of [await story.get(), await story.send()]) assert.deepEqual(problem(answer), [404, "not-found"]);
});

test("a coordinator can end the talk, and both doors close", async () => {
  for (const reason of ["coordinator", "no_common_terms"]) {
    const story = await talking(), { status, body } = await story.close(reason);
    assert.deepEqual([status, body.state, body.close_reason, body.asker.door, body.listed.door], [200, "closed", reason, null, null]);
    await allClosed(sites, "reg-4");
    assert.deepEqual(await story.atHomes(), ["closed", "closed"]);
    assert.deepEqual([(await story.close()).status, (await story.close()).body.close_reason], [200, reason]);
    for (const answer of [await story.ask(SETTLED), await story.send()]) assert.deepEqual(problem(answer), [409, "contact-closed"]);
  }
  assert.deepEqual(problem(await (await talking()).close("taken_back")), [400, "invalid-request"]);
});

test("a question that is taken back takes its contact along; a letter both families have stays (T14)", async () => {
  const open = await talking(), sent = await talking(), page = await otherFamily(sent);
  await sent.send();
  for (const story of [open, sent]) assert.equal((await story.takeBack()).body.envelopes[0].state, "taken_back");
  await allClosed(sites, "reg-4");
  assert.deepEqual([await open.atHomes(), await sent.atHomes()], [["closed", "closed"], ["opened", "opened"]]);
  assert.equal((await sent.family.get("/letters")).body.letters.length, 1);
  assert.equal((await page.get("/letters")).body.letters.length, 1);
  for (const story of [open, sent]) for (const answer of [await story.get(), await story.ask(SETTLED), await story.send(), await story.close()]) assert.deepEqual(problem(answer), [404, "not-found"]);
});

test("the asking home hears back before any door is closed, so waiting tells it nothing (T20)", { timeout: 5000 }, async () => {
  const story = await talking();
  let let_go = () => {};
  sites.wire.before = async (_, request) => { if (request.url.endsWith("/close")) await new Promise<void>(done => { let_go = done; }); };
  assert.equal((await story.takeBack()).body.envelopes[0].state, "taken_back");
  assert.equal((await story.atHomes())[1], "talking");
  sites.wire.before = async () => {};
  let_go();
  await story.desk.get("/desk");
  await allClosed(sites, "reg-4");
  assert.deepEqual(await story.atHomes(), ["closed", "closed"]);
});

test("a verdict stands as long as its contact exists", async () => {
  const story = await talking();
  assert.deepEqual(problem(await story.desk.put(`/desk/pairs/${story.question_id}/${story.child_id}/verdict`, { verdict: "not_related" })), [409, "contact-exists"]);
});

test("seeding again loses no verdict and no contact (T27)", async () => {
  const story = await talking(), count = async () => (await sites.db("reg-4").query("SELECT (SELECT count(*) FROM verdicts) AS verdicts, (SELECT count(*) FROM contacts) AS contacts, (SELECT count(*) FROM children) AS children")).rows[0], before = await count();
  await seedChildren(sites.db("reg-4"), "reg-4");
  await seedChildren(sites.db("reg-4"), "reg-4");
  assert.deepEqual([await count(), (await story.get()).body.state], [before, "talking"]);
});

test("taking a question back asks the database as often with an open contact as without one (T20)", async () => {
  const db = sites.db("reg-4"), { connect } = db, asked: number[] = [];
  for (const { question_id } of [await talking(), await matched(sites)]) {
    let times = 0;
    db.connect = (async () => { const client = await connect(); return Object.create(client, { query: { value: (...one: [string, unknown[]]) => { times++; return client.query(...one); } } }); }) as typeof connect;
    await sites.signed("home-a", "reg-4", "DELETE", `/questions/${question_id}`);
    db.connect = connect;
    asked.push(times);
  }
  assert.ok(asked[0]);
  assert.equal(asked[0], asked[1]);
});

test("a question goes back in the same time with an open contact as without one (T20)", async () => {
  for (const { question_id } of [await talking(), await matched(sites)]) {
    const started = performance.now();
    assert.equal((await sites.signed("home-a", "reg-4", "DELETE", `/questions/${question_id}`)).status, 204);
    assert.ok(performance.now() - started > EVEN_MS - 5, "never sooner, so the extra work does not show");
  }
});
