import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import type { SiteId } from "../src/platform/directory.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";
import { allClosed, matched, STORIES, until, type Matched } from "./story.ts";

let sites: Sites<"home-a" | "home-b" | "reg-4">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-4"]); });
const calm = () => { sites.down.clear(); sites.wire.before = sites.wire.after = async () => {}; };
afterEach(calm);
after(() => sites.stop());

const { first: FIRST, settled: SETTLED } = STORIES.f1;
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
const talking = async () => { const story = await matched(sites); assert.equal((await story.make()).body.state, "talking"); return story; };
const upkeep = async () => (await sites.send("reg-4", "GET", "/cron/upkeep", undefined, { Authorization: "Bearer local cron secret" })).body;
/** The step of a registry's work with the homes that a request belongs to: "home-a letter", "home-b door". Closing is not a step. */
const stepOf = (to: SiteId, request: Request) => { const [, id, step = "door"] = new URL(request.url).pathname.split("/doors/")[1]?.split("/").toSpliced(0, 0, "") ?? []; return id && step !== "close" ? `${to} ${step}` : ""; };
/** Loses every request, or every answer, of one step. Returns the steps that were tried. */
const lose = (lost: string, moment: "before" | "after" = "before") => {
  const steps: string[] = [], pass = (now: typeof moment) => async (to: SiteId, request: Request) => { const step = stepOf(to, request); if (now === "before") steps.push(step); if (now === moment && step === lost) throw new TypeError("connection lost"); };
  sites.wire.before = pass("before");
  sites.wire.after = pass("after");
  return steps;
};
const nothingLeft = async (story: Matched, what: string) => {
  await allClosed(sites, "reg-4");
  assert.ok((await story.atHomes()).every(state => state === undefined || state === "closed"), `${what}: ${await story.atHomes()}`);
  assert.deepEqual(await story.letters(), [0, 0], what);
};

test("a home that is down while a talk is opened is asked again, under the same number", async () => {
  const story = await matched(sites);
  sites.down.add("home-b");
  const { status, body } = await story.make();
  assert.deepEqual([status, body.state, body.asker.door, body.listed.door], [201, "opening", null, null]);
  for (const answer of [await story.ask(FIRST), await story.send()]) assert.deepEqual(problem(answer), [503, "unavailable"]);
  assert.deepEqual([(await story.get()).body.state, (await story.kept())!.busy_until], ["opening", null]);
  sites.down.clear();
  assert.equal((await story.desk.get("/desk")).body.pairs[0].contact.state, "talking");
  assert.deepEqual([await story.atHomes(), (await story.get()).body.listed.door.split(".")[0]], [["talking", "talking"], story.doors()[1]]);
});

test("a coordinator who goes on while a talk is still being opened, opens it first", async () => {
  for (const next of ["ask", "send", "get", "make"] as const) {
    const story = await matched(sites);
    lose("home-b door");
    assert.equal((await story.make()).body.state, "opening");
    calm();
    assert.equal((await story[next](SETTLED)).status, 200, next);
    assert.equal((await story.kept())!.state, next === "send" ? "sent" : "talking");
  }
});

test("a letter that stopped halfway is finished by the desk or by the nightly round (T15)", async () => {
  for (const [step, moment] of [["home-a letter", "before"], ["home-b letter", "after"], ["home-a open", "before"], ["home-a open", "after"], ["home-b open", "before"], ["home-b open", "after"]] as const) for (const finish of ["desk", "night", "send"] as const) {
    const story = await talking(), what = `${moment} ${step}, ${finish}`, steps = lose(step, moment), { status, body } = await story.send();
    assert.ok(step.endsWith("open") || !steps.some(step => step.endsWith("open")), `${what}: nothing opens before both homes hold the letter`);
    assert.deepEqual([status, body.state, body.terms, body.asker.door], [200, "sending", SETTLED, null], what);
    assert.deepEqual(problem(await story.send(FIRST)), [409, "already-sent"]);
    assert.deepEqual(problem(await story.ask(FIRST)), [409, "contact-closed"]);
    calm();
    if (finish === "desk") await story.desk.get("/desk");
    else if (finish === "send") await story.send();
    else assert.deepEqual((await upkeep()).retried, { contacts: 1, closings: 0 });
    assert.deepEqual([await story.kept(), await story.atHomes()], [{ state: "sent", close_reason: null, busy_until: null }, ["opened", "opened"]], what);
  }
});

test("a first letter that is turned down leaves the talk open, also when others look and send at that moment (T13)", async () => {
  const story = await talking(), seen: unknown[] = [];
  let once = true;
  sites.wire.before = async (to, request) => {
    if (stepOf(to, request) !== "home-b letter" || !once) return;
    once = false;
    const [desk, again] = [await story.desk.get("/desk"), await story.send(FIRST)];
    seen.push(desk.body.pairs[0].contact.state, again.status, again.body.state);
  };
  assert.deepEqual(problem(await story.send(FIRST)), [409, "terms-not-accepted"]);
  assert.deepEqual(seen, ["sending", 200, "sending"]);
  assert.deepEqual(await story.kept(), { state: "talking", close_reason: null, busy_until: null });
  assert.deepEqual([(await story.family.get("/letters")).body.letters, (await story.atHomes()).includes("opened")], [[], false]);
});

test("two letters at the same moment are one letter, sent by one of them (T14)", async () => {
  const story = await talking(), steps: string[] = [];
  sites.wire.before = async (to, request) => { steps.push(stepOf(to, request)); await new Promise(done => setTimeout(done, 5)); };
  const answers = await Promise.all([story.send(), story.send(), story.send(), story.desk.get("/desk")]);
  assert.deepEqual(answers.map(({ status }) => status), [200, 200, 200, 200]);
  assert.deepEqual(steps.toSorted(), ["home-a letter", "home-a open", "home-b letter", "home-b open"]);
  assert.equal((await story.kept())!.state, "sent");
  const other = await talking(), packages = [SETTLED, { ...SETTLED, pace: "no_deadline", language: "en" }], somebody = await sites.db("reg-4").connect();
  await somebody.query("BEGIN");
  await somebody.query("SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE", [other.id]);
  const both = packages.map(terms => other.send(terms));
  await new Promise(done => setTimeout(done, 100));
  await somebody.query("COMMIT"); // both have read that the two families are still talking, and only now can one of them go first
  somebody.release();
  const different = await Promise.all(both);
  for (const [n, { status, body }] of different.entries()) {
    if (status === 200) assert.deepEqual(body.terms, packages[n], "nobody hears that a letter was sent under terms other than its own");
    else assert.ok(["already-sent", "terms-not-accepted"].includes(body.type.slice(10)), body.type);
  }
});

test("a family that takes its question back, or a coordinator who stops, ends it at every point of the way (T14)", async () => {
  const ways = { open: ["home-a door", "home-b door"], send: ["home-a letter", "home-b letter", "home-a open", "home-b open"] } as const;
  for (const [way, steps] of Object.entries(ways)) for (const step of steps) for (const moment of ["before", "after"] as const) for (const end of ["takeBack", "close"] as const) {
    const story = way === "open" ? await matched(sites) : await talking(), what = `${end} ${moment} ${step}`;
    let done = false;
    sites.wire[moment] = async (to, request) => { if (done || stepOf(to, request) !== step) return; done = true; assert.equal((await story[end]()).status, 200, what); };
    const answer = way === "open" ? await story.make() : await story.send();
    assert.ok(done, what);
    calm();
    if (end === "takeBack") assert.deepEqual([problem(answer), await story.kept()], [[404, "not-found"], undefined], what);
    else assert.deepEqual([answer.body.state, answer.body.close_reason, (await story.kept())!.busy_until], ["closed", "coordinator", null], what);
    await nothingLeft(story, what);
  }
});

test("a family that has taken its question back is found out by its own home, before the registry knows (T14)", async () => {
  for (const [next, terms] of [["ask", SETTLED], ["send", SETTLED], ["send", FIRST]] as const) {
    const story = await talking();
    sites.down.add("reg-4");
    assert.equal((await story.takeBack()).body.envelopes[0].state, "taking_back");
    sites.down.clear();
    const answer = await story[next](terms);
    if (next === "ask") assert.deepEqual(problem(answer), [409, "contact-closed"]);
    else assert.deepEqual([answer.status, answer.body.state, answer.body.close_reason], [200, "closed", "taken_back"]);
    assert.equal((await story.kept())!.close_reason, "taken_back");
    await nothingLeft(story, next);
  }
});

test("a letter that arrives late takes the place of the new one only until the registry starts again (T14)", async () => {
  const story = await talking(), late = { ...SETTLED, pace: "no_deadline", first_share: "shared_signs" };
  await story.family.put("/contact-terms/f1", { terms: { language: ["interpreter"], channel: ["letters"], companion: ["coordinator_present"], first_share: ["shared_signs"], photos: ["never"], pace: ["within_a_month", "no_deadline"] } });
  let once = true;
  sites.wire.before = async (to, request) => { if (stepOf(to, request) === "home-a open" && once) { once = false; assert.equal((await sites.signed("reg-4", "home-a", "PUT", `/doors/${story.doors()[0]}/letter`, { terms: late, shared_signs: ["HP:0000966"] })).status, 200); } };
  assert.equal((await story.send()).body.state, "sending");
  assert.deepEqual(await story.atHomes(), ["held", "held"]);
  assert.equal((await story.get()).body.state, "sent");
  assert.deepEqual((await story.family.get("/letters")).body.letters.map(({ terms }: { terms: object }) => terms), [SETTLED]);
});

test("a refusal on the second try closes the contact, because the first home may already have opened its letter (T14)", async () => {
  const story = await talking(), late = { ...SETTLED, pace: "within_a_month", photos: "after_first_contact" };
  lose("home-b open");
  assert.equal((await story.send()).body.state, "sending");
  assert.deepEqual([await story.atHomes(), (await story.family.get("/letters")).body.letters.length], [["opened", "held"], 1]);
  assert.equal((await sites.signed("reg-4", "home-b", "PUT", `/doors/${story.doors()[1]}/letter`, { terms: late, shared_signs: ["HP:0000966"] })).status, 200, "an old letter arrives late at the other home");
  await sites.db("home-b").query("INSERT INTO contact_terms (world_id, sample_id, language, channel, companion, first_share, photos, pace) VALUES ($1, 'b1', '{es}', '{letters}', '{coordinator_present}', '{shared_signs}', '{never}', '{within_a_month}')", [story.world.id]);
  calm();
  const { body } = await story.get();
  assert.deepEqual([body.state, body.close_reason], ["closed", "no_common_terms"]);
  await nothingLeft(story, "refused on the second try");
  assert.deepEqual((await story.family.get("/letters")).body, { letters: [] });
});

test("asking the homes while a letter is just being opened does not close the contact", async () => {
  for (const state of ["sent", "sending"] as const) {
    const story = await talking();
    let once = true;
    sites.wire.before = async (to, request) => {
      if (stepOf(to, request) === "home-b open" && state === "sending") throw new TypeError("connection lost");
      if (stepOf(to, request) === "home-a check" && once) { once = false; assert.equal((await story.send()).body.state, state); }
    };
    assert.deepEqual(problem(await story.ask(SETTLED)), [409, "contact-closed"]);
    calm();
    assert.deepEqual([(await story.kept())!.state, (await story.get()).body.state, await story.atHomes()], [state, "sent", ["opened", "opened"]]);
  }
});

test("going on with one contact leaves those of other visitors alone, and is done by one at a time", async () => {
  const one = await talking(), other = await talking(), steps: string[] = [];
  lose("home-b open");
  for (const story of [one, other]) assert.equal((await story.send()).body.state, "sending");
  calm();
  sites.wire.before = async (to, request) => { steps.push(stepOf(to, request)); await new Promise(done => setTimeout(done, 5)); };
  await Promise.all([one.send(), one.send(), one.get(), one.desk.get("/desk")]);
  assert.deepEqual([(await one.kept())!.state, (await other.kept())!.state, steps.toSorted()], ["sent", "sending", ["home-a letter", "home-a open", "home-b letter", "home-b open"]]);
  await other.get();
  assert.equal((await other.kept())!.state, "sent");
});

test("a question that is taken back while a contact for it is being written, still closes both doors (T14)", async () => {
  const story = await matched(sites), writing = await sites.db("reg-4").connect(), closed: string[] = [];
  await writing.query("BEGIN");
  await writing.query("SELECT 1 FROM questions WHERE id = $1 FOR UPDATE", [story.question_id]);
  const { rows: [doors] } = await writing.query("INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id) VALUES ($1, $2, $3, gen_random_uuid(), gen_random_uuid()) RETURNING asker_door_id, listed_door_id", [story.id, story.question_id, story.child_id]);
  sites.wire.before = async (_, request) => { const [, id] = request.url.match(/doors\/(.+)\/close/) ?? []; if (id) closed.push(id); };
  const back = story.takeBack();
  await new Promise(done => setTimeout(done, 100));
  await writing.query("COMMIT");
  writing.release();
  assert.equal((await back).body.envelopes[0].state, "taken_back");
  await until("both doors are closed", () => closed.length === 2);
  assert.deepEqual(closed.toSorted(), [doors.asker_door_id, doors.listed_door_id].toSorted());
});

test("a contact somebody else is working on is left alone, until that somebody has been gone for forty seconds", async () => {
  const story = await talking(), db = sites.db("reg-4"), steps: string[] = [];
  lose("home-b open");
  await story.send();
  calm();
  await db.query("UPDATE contacts SET busy_until = now() + interval '30 seconds' WHERE id = $1", [story.id]);
  sites.wire.before = async (to, request) => { steps.push(stepOf(to, request)); };
  assert.deepEqual([(await story.desk.get("/desk")).body.pairs[0].contact.state, (await story.get()).body.state, (await story.send()).body.state, (await upkeep()).retried.contacts, steps], ["sending", "sending", "sending", 0, []]);
  await db.query("UPDATE contacts SET busy_until = now() - interval '1 second' WHERE id = $1", [story.id]);
  assert.equal((await story.get()).body.state, "sent");
});

test("while a letter is being sent the lease is taken in the same step, for forty seconds", async () => {
  const story = await talking();
  let left = 0;
  sites.wire.before = async (to, request) => { if (stepOf(to, request) === "home-a letter") left = ((await story.kept())!.busy_until!.getTime() - Date.now()) / 1000; };
  await story.send();
  assert.ok(left > 35 && left <= 41, String(left));
});

test("a door that could not be closed is tried again by the desk and by the nightly round, for a week", async () => {
  for (const later of ["desk", "night"] as const) {
    const story = await talking(), db = sites.db("reg-4"), rows = async () => (await db.query("SELECT door_id, home_id, attempts FROM door_closings WHERE created_at > now() - interval '1 hour'")).rows;
    sites.down.add("home-b");
    await db.query("INSERT INTO door_closings (door_id, home_id, created_at) SELECT gen_random_uuid(), 'home-b', now() - interval '1 day' FROM generate_series(1, 12)");
    await story.close();
    await until("the home that answers has closed its door, however many older ones are waiting", async () => (await rows()).length === 1);
    assert.deepEqual([await story.atHomes(), await rows()], [["closed", "talking"], [{ door_id: story.doors()[1], home_id: "home-b", attempts: 1 }]]);
    await db.query("DELETE FROM door_closings WHERE created_at < now() - interval '1 hour'");
    sites.down.clear();
    if (later === "desk") await story.desk.get("/desk"); else assert.deepEqual((await upkeep()).retried, { contacts: 0, closings: 1 });
    await nothingLeft(story, later);
  }
  await sites.db("reg-4").query("INSERT INTO door_closings (door_id, home_id, created_at) VALUES (gen_random_uuid(), 'home-b', now() - interval '8 days'), (gen_random_uuid(), 'home-b', now() - interval '6 days')");
  const { deleted, retried } = await upkeep();
  assert.deepEqual([deleted.door_closings, retried.closings], [1, 1]);
});

test("a door that somebody else is closing right now is left to them", { timeout: 15_000 }, async () => {
  const { desk } = await matched(sites), db = sites.db("reg-4"), [theirs, ours] = [randomUUID(), randomUUID()], waiting = async () => (await db.query("SELECT door_id FROM door_closings")).rows.map(({ door_id }) => door_id);
  await db.query("INSERT INTO door_closings (door_id, home_id) VALUES ($1, 'home-b'), ($2, 'home-b')", [theirs, ours]);
  const somebody = await db.connect();
  try {
    await somebody.query("BEGIN");
    await somebody.query("SELECT 1 FROM door_closings WHERE door_id = $1 FOR UPDATE", [theirs]);
    // Two that waited for each other in this place would end in a deadlock, and one of them with a page that cannot be read.
    const { status } = await Promise.race([desk.get("/desk"), new Promise<{ status: string }>(done => { setTimeout(done, 3_000, { status: "it waits" }); })]);
    assert.deepEqual([status, await waiting()], [200, [theirs]]);
  } finally { await somebody.query("ROLLBACK"); somebody.release(); }
  await desk.get("/desk");
  assert.deepEqual(await waiting(), []);
});

test("an old answer from a home does not make the registry forget a door that has to be closed again (T14)", async () => {
  const story = await matched(sites), closing = (to: SiteId, request: Request) => to === "home-b" && request.url.endsWith("/close");
  let answered = false, lost = false, deliver = () => {};
  sites.wire.after = async (to, request) => { if (closing(to, request) && !answered) { answered = true; await new Promise<void>(done => { deliver = done; }); } };
  sites.wire.before = async (to, request) => {
    if (stepOf(to, request) === "home-b door") { await story.close(); await until("home B has heard that a door it does not know yet is closed", () => answered); }
    else if (closing(to, request) && answered) { lost = true; throw new TypeError("connection lost"); }
  };
  assert.equal((await story.make()).body.state, "closed");
  await until("the second closing is lost", () => lost);
  assert.deepEqual(await story.atHomes(), ["closed", "talking"], "the door was opened after it had been closed");
  const heard = sites.log.length;
  deliver();
  await until("the first answer has arrived", () => sites.log.slice(heard).some(line => line.includes("/doors/:id/close") && line.includes('"status":204')));
  await new Promise(done => setTimeout(done, 100));
  calm();
  await story.desk.get("/desk");
  await nothingLeft(story, "closed again");
});

test("the desk waits four seconds for homes that hang, and lets go of what it was working on", { timeout: 12_000 }, async () => {
  const story = await talking(), other = await matched(sites);
  lose("home-b open");
  await story.send();
  sites.wire.before = () => new Promise(() => {});
  const opening = other.make(), started = performance.now(), { body } = await story.desk.get("/desk"), took = performance.now() - started;
  assert.deepEqual([body.pairs[0].contact.state, await story.kept()], ["sending", { state: "sending", close_reason: null, busy_until: null }]);
  assert.ok(took > 3900 && took < 6000, String(took));
  assert.equal((await opening).body.state, "opening", "opening gives up by itself too");
  calm();
  assert.equal((await story.get()).body.state, "sent");
});

test("when a visit is over, its contacts are as if they were never there, and the nightly round leaves nothing of them (T17)", async () => {
  await upkeep(); // finishes what the tests before this one left halfway
  const story = await talking(), stopped = await matched(sites);
  lose("home-b door");
  await stopped.make();
  calm();
  for (const id of ["home-a", "home-b", "reg-4"] as const) await sites.db(id).query("UPDATE worlds SET created_at = now() - interval '73 hours', expires_at = now() - interval '1 hour' WHERE id = ANY($1)", [[story.world.id, stopped.world.id]]);
  const other = (await matched(sites)).desk;
  for (const { path } of [story, stopped]) assert.deepEqual(problem(await other.get(path)), [404, "not-found"]);
  assert.deepEqual(problem(await story.get()), [401, "no-seat"]);
  const calls: string[] = [];
  sites.wire.before = async to => { calls.push(to); };
  assert.equal((await upkeep()).retried.contacts, 0);
  assert.deepEqual([calls, await story.kept(), await stopped.kept()], [[], undefined, undefined]);
  for (const home of ["home-a", "home-b"] as const) await sites.send(home, "GET", "/cron/upkeep", undefined, { Authorization: "Bearer local cron secret" });
  assert.deepEqual(await story.atHomes(), [undefined, undefined]);
});
