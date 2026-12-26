import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import type { RegistryId } from "../../backend/src/platform/directory.ts";
import { startSites, type Sites } from "../../backend/tests/harness.ts";
import { askedBy, HOMES, STORIES } from "../../backend/tests/story.ts";
import rules from "../../sites/reg-4/policy.json" with { type: "json" };
import samples from "../../sites/samples.json" with { type: "json" };
import { createDesk } from "../page/desk.js";
import { TERMS } from "../page/terms.js";
import { browserAt, use } from "../tests/browser.ts";
import { actionsOf } from "./coordinator-desk.js";
import { doorActions } from "./family-door.js";

const LANGUAGES = rules.contact_options.language;
let sites: Sites<"home-a" | "home-b" | "reg-4" | "reg-5">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-4", "reg-5"]); });
afterEach(() => { sites.down.clear(); });
after(() => sites.stop());

/** The desk of a coordinator who came along with a family that has just asked this registry. */
const opened = async (sample: keyof typeof STORIES = "f1") => {
  const { registry, child_id } = STORIES[sample], story = await askedBy(sites, sample, registry), browser = browserAt(sites, registry), desk = createDesk(browser), actions = actionsOf(desk);
  await desk.start((await story.family.post("/passes", { to: registry })).body.url.split("#pass=")[1]);
  return { story, browser, desk, child_id, act: (name: string, args?: object, slyData?: object) => use(actions, name, args, slyData), takeBack: () => story.family.post(`/asks/${story.ask}/take-back`) };
};
/** The same desk with an open talk between the two homes. */
const talking = async (sample: keyof typeof STORIES = "f1") => {
  const page = await opened(sample);
  if (sample === "f2") assert.equal((await page.desk.letIn(page.child_id)).ok, true);
  await page.desk.open("P1");
  assert.equal((await page.desk.decide("look_closer")).ok, true);
  assert.equal((await page.desk.openContact()).ok, true);
  return page;
};
type Page = Awaited<ReturnType<typeof opened>>;

/** What the two couriers do: each takes one door and the package to a home, which adds its answer. Nothing else gets there. */
const carried = async (sly: Record<string, any>, change: (home: string, answer: any) => any = (_, answer) => answer) => Object.fromEntries(await Promise.all((["asker", "listed"] as const).map(async (side, n) => {
  const home = HOMES[n]!, { sly_data } = await use(doorActions(browserAt(sites, home).call), "check_proposal", {}, { door_ref: sly[`${side}_door`], package: sly.package });
  return [`${side}_answer`, change(home, sly_data.door_answer)];
})));
/** Runs the talk as the agents do, until nothing is left to ask. */
const settledByAgents = async ({ act }: Page) => {
  const packages: object[] = [];
  for (let answers = {}; ;) {
    const { sly_data, ...result } = await act("draft_package", {}, answers);
    if (result.round > packages.length) packages.push(result.package);
    if (!result.ok || result.settled || result.none_left) return { ...result, packages };
    answers = await carried(sly_data);
  }
};

test("the desk shows a pair under one short name and keeps quiet about the questions it holds back", async () => {
  const { desk, act, child_id } = await opened(), pair = { pair: "P1", same: 6, close: 1, asked: 7, verdict: null, contact: null };
  assert.deepEqual(await act("read_desk"), { ok: true, sealed: 3, pairs: [pair] });
  assert.deepEqual([desk.get().desk!.pairs[0]!.name, desk.get().open], ["P1", null]);
  await desk.open("P1");
  assert.equal(desk.get().open!.child_id, child_id);
  await desk.decide("look_closer", "Six signs are the same.");
  assert.deepEqual((await act("read_desk")).pairs, [{ ...pair, verdict: "look_closer" }]);
  assert.deepEqual([desk.get().open!.verdict!.comment, desk.get().open!.papers], ["Six signs are the same.", { question: null, child: null, same_diagnosis: null }]);
  await desk.openContact();
  assert.deepEqual((await act("read_desk")).pairs, [{ ...pair, verdict: "look_closer", contact: "talking" }]);
});

test("a pair is read sign by sign, without the question's number or where it came from", async () => {
  const { act, story, desk } = await opened(), read = await act("read_pair", { pair: "P1" });
  assert.deepEqual([read.ok, read.pair, read.signs.length, read.seen_out_of], [true, "P1", 7, 350]);
  assert.deepEqual(read.signs[3], { ref: "S4", asked: "Tremor", listed: "Hand tremor", relation: "close", seen_in: 15 });
  assert.deepEqual(read.only_listed, ["Deficiency of speech development", "Double-Jointed"]);
  assert.ok(!JSON.stringify(read).includes(story.question_id) && !JSON.stringify(read).includes("dahlia"));
  assert.deepEqual(await act("read_pair", { pair: "P9" }), { ok: false, reason: "no_such_pair" });
  assert.equal(desk.get().open, null, "reading moves nothing on the page");
});

test("a note keeps only sentences whose rows all exist, and stays on the page", async () => {
  const { act, desk, browser } = await opened(), note = (sentences: object[]) => act("draft_note", { pair: "P1", sentences }), good = { text: "Both children hardly sweat.", refs: ["S1", "S2"] };
  const writes = () => browser.sent.filter(({ method, path }) => method !== "GET" && path !== "/seats").length;
  assert.deepEqual(await note([good, { text: "They share a rare disease.", refs: ["S1", "S9"] }]), { ok: true, kept: [good], left_out: ["They share a rare disease."] });
  assert.deepEqual([desk.get().open!.child_id, desk.get().notes.P1], ["dahlia-059", [good]], "the pair opens, so that the coordinator sees the note");
  const other = { text: "Both have tremor.", refs: ["S4"] };
  await note([other]);
  assert.deepEqual(await note([{ text: "They share a rare disease.", refs: ["S9"] }]), { ok: true, kept: [], left_out: ["They share a rare disease."] });
  assert.deepEqual(desk.get().notes.P1, [other], "a note with nothing left does not replace a good one");
  assert.deepEqual(await act("draft_note", { pair: "P2", sentences: [good] }), { ok: false, reason: "no_such_pair" });
  assert.equal(writes(), 0);
});

test("a pair can be put away, and is remembered as seen", async () => {
  const { desk } = await opened();
  await desk.open("P1");
  desk.choose("again");
  assert.deepEqual([desk.get().seen, desk.get().choosing], [[], "again"]);
  desk.hide();
  const { open, contact, choosing, seen } = desk.get();
  assert.deepEqual({ open, contact, choosing, seen }, { open: null, contact: null, choosing: "", seen: ["P1"] });
});

test("a verdict uses the note up, and one that is written later stays", async () => {
  const { act, desk } = await opened(), sentences = [{ text: "Both have tremor.", refs: ["S4"] }];
  await act("draft_note", { pair: "P1", sentences });
  desk.choose("again");
  await desk.decide("cannot_tell");
  assert.deepEqual([desk.get().notes.P1, desk.get().choosing], [undefined, ""]);
  await act("draft_note", { pair: "P1", sentences });
  assert.deepEqual(desk.get().notes.P1, sentences);
});

test("a step on a pair whose family took the question back says that the pair is gone", async () => {
  for (const step of ["open", "decide", "openContact"] as const) {
    const page = await opened(), { desk } = page;
    if (step !== "open") await desk.open("P1");
    if (step === "openContact") await desk.decide("look_closer");
    assert.equal((await page.takeBack()).status, 200);
    const { ok, reason } = step === "open" ? await desk.open("P1") : step === "decide" ? await desk.decide("look_closer") : await desk.openContact();
    assert.deepEqual([ok, reason, desk.get().open, desk.get().desk!.pairs], [false, "no_such_pair", null, []], step);
  }
});

for (const sample of ["f1", "f2"] as const) test(`the agents and the button settle ${sample} with the same packages, and both families get the same letter`, async () => {
  const page = await talking(sample), { desk, browser } = page, { first, settled } = STORIES[sample], agents = await settledByAgents(page);
  assert.deepEqual([agents.ok, agents.settled, agents.round, agents.package, agents.packages], [true, true, 2, settled, [first, settled]]);
  // The agent reads the terms as the page words them, so that nobody has to read "coordinator_present".
  assert.deepEqual(agents.in_words, Object.entries(TERMS).map(([term, { label, options }]) => `${label}: ${(options as Record<string, string>)[settled[term as keyof typeof settled]]}`));
  assert.deepEqual([desk.talk()!.rounds.map(round => round.package), desk.talk()!.settled], [[first, settled], true]);
  assert.ok(!browser.sent.some(({ path }) => path.endsWith("/ask-homes")), "the couriers go to the homes, not through the registry's server");

  const alone = await talking(sample);
  assert.deepEqual(alone.desk.talk(), null);
  const steps = [await alone.desk.askHomes(), await alone.desk.askHomes()];
  assert.deepEqual(steps.map(({ round, settled }) => [round, settled]), [[2, false], [2, true]]);
  assert.deepEqual(alone.desk.talk()!.rounds, desk.talk()!.rounds);

  assert.equal((await desk.send()).ok, true);
  assert.deepEqual([desk.get().contact!.state, desk.get().contact!.terms, desk.talk()], ["sent", settled, null]);
  const homeB = browserAt(sites, "home-b"), { url } = await desk.passTo("home-b");
  await homeB.call("POST", "/seats", { pass: url.split("#pass=")[1] });
  const [atA, atB] = [(await page.story.family.get("/letters")).body.letters, (await homeB.call("GET", "/letters")).letters];
  assert.deepEqual([atA.length, atB.length, atA[0].shared_signs, atA[0].terms], [1, 1, atB[0].shared_signs, settled]);
});

test("what the model reads never holds the key to a door", async () => {
  const { act, desk } = await talking(), { sly_data, ...read } = await act("draft_package", {});
  const { asker, listed } = desk.get().contact!;
  assert.deepEqual(sly_data, { asker_door: asker.door, listed_door: listed.door, package: STORIES.f1.first });
  for (const door of [asker.door, listed.door]) for (const part of door!.split(".")) assert.ok(!JSON.stringify([read, await act("read_desk")]).includes(part));
});

test("a wish of the coordinator goes first as long as the registry offers it", async () => {
  const { act } = await talking();
  assert.equal((await act("draft_package", { prefer: { channel: "voice" } })).package.channel, "voice");
});

test("without an open talk there is nothing to draft or to carry", async () => {
  const { act, desk } = await opened(), nothing = { ok: false, reason: "no_open_contact" };
  assert.deepEqual(await act("draft_package", {}), nothing);
  await desk.open("P1");
  assert.deepEqual([await act("draft_package", {}), await desk.askHomes(), await desk.send()], [nothing, nothing, nothing]);
  const door = doorActions(browserAt(sites, "home-a").call), empty = { ok: false, reason: "nothing_to_check" };
  for (const sly of [{}, { door_ref: "x" }, { door_ref: "x.y", package: "letters" }, { door_ref: "x.y", package: ["letters"] }, { door_ref: 5, package: STORIES.f1.first }]) assert.deepEqual(await use(door, "check_proposal", {}, sly), empty);
});

test("nothing is sent before both families accepted this very package", async () => {
  const { act, desk, browser } = await talking(), nothing = { ok: false, reason: "not_settled" }, step = await act("draft_package", {});
  assert.deepEqual(await desk.send(), nothing);
  await act("draft_package", {}, await carried(step.sly_data));
  assert.deepEqual(await desk.send(), nothing);
  assert.ok(!browser.sent.some(({ path }) => path.endsWith("/send")));
});

test("a home that is away leaves the package as it is, and says who is missing", async () => {
  const { act, desk } = await talking(), { sly_data, ...first } = await act("draft_package", {});
  sites.down.add("home-b");
  const answers = await carried(sly_data, (home, answer) => home === "home-b" ? { refused: "offline" } : answer);
  assert.deepEqual((({ sly_data, ...rest }) => rest)(await act("draft_package", {}, answers)), { ...first, waiting_for: ["listed"] });
  const step = await desk.askHomes();
  assert.deepEqual([step.round, step.waiting_for], [1, ["listed"]]);
});

test("another site's words about a package reach the page only as known options", async () => {
  const { act, desk } = await talking(), { sly_data } = await act("draft_package", {}), loud = "<img src=x onerror=alert(1)>";
  await act("draft_package", {}, await carried(sly_data, (home, answer) => home === "home-b" ? { ...answer, note: loud, answers: { ...answer.answers, language: { ok: "yes" }, photos: { ok: false, rather: loud }, extra: { ok: false, rather: loud } } } : answer));
  assert.equal(desk.talk()!.rounds.length, 1);
  assert.deepEqual(desk.talk()!.rounds[0]!.listed.language, { ok: false, rather: null }, "only a real yes is a yes");
  assert.ok(!JSON.stringify(desk.get()).includes("onerror"));
});

test("a family that takes its question back ends the talk, and the page says so", async () => {
  const page = await talking(), { act, desk } = page, { sly_data } = await act("draft_package", {});
  assert.equal((await page.takeBack()).status, 200);
  const answers = await carried(sly_data);
  assert.deepEqual([answers.asker_answer.refused, (await act("draft_package", {}, answers)).reason], ["door-closed", "no_open_contact"]);
  assert.deepEqual([desk.get().contact, desk.get().desk!.pairs, desk.get().open], [null, [], null]);
  assert.deepEqual((await act("read_desk")).pairs, []);
});

test("wishes that change after the talk settled are asked for again", async () => {
  const { desk, story } = await talking(), { settled } = STORIES.f1;
  await desk.askHomes();
  await desk.askHomes();
  const { body: { terms } } = await story.family.get("/contact-terms/f1");
  await story.family.put("/contact-terms/f1", { terms: { ...terms, channel: ["voice"] } });
  assert.deepEqual([(await desk.send()).reason, desk.get().contact!.state, desk.talk()!.settled], ["terms-not-accepted", "talking", false]);
  const { package: next } = await desk.askHomes();
  assert.deepEqual(next, { ...settled, channel: "voice" });
});

test("the coordinator can end a talk without a letter", async () => {
  const { desk, act } = await talking();
  assert.equal((await desk.close("coordinator")).ok, true);
  assert.deepEqual([desk.get().contact!.state, (await act("draft_package", {})).reason], ["closed", "no_open_contact"]);
});

test("a desk that is loaded again finds its open talk without anybody opening the pair", async () => {
  const { browser } = await talking(), desk = createDesk(browser), again = actionsOf(desk);
  await desk.start();
  assert.equal(desk.get().seat.is_new, false);
  assert.deepEqual((await use(again, "draft_package")).package, STORIES.f1.first);
});

test("without a connection every action says so and none throws", async () => {
  const { act, browser, desk } = await talking(), offline = { ok: false, reason: "offline" }, { sly_data } = await act("draft_package", {});
  browser.wire.cut = true;
  for (const [name, args] of [["read_desk", {}], ["read_pair", { pair: "P1" }], ["draft_note", { pair: "P1", sentences: [{ text: "Both have tremor.", refs: ["S4"] }] }], ["draft_package", {}]] as const) assert.deepEqual(await act(name, args), offline, name);
  assert.deepEqual([await desk.askHomes(), await desk.send(), await desk.close("coordinator")].map(({ ok }) => ok), [false, false, false]);
  const away = browserAt(sites, "home-a");
  away.wire.cut = true;
  assert.deepEqual(await use(doorActions(away.call), "check_proposal", {}, { door_ref: sly_data.asker_door, package: sly_data.package }), { ...offline, sly_data: { door_answer: { refused: "offline" } } });
});

test("two families with nothing in common under one term stop there, and no letter can go out", async () => {
  const page = await talking(), { desk } = page;
  assert.equal((await page.story.family.put("/contact-terms/f1", { terms: { ...samples.f1.contact_terms, language: ["id"] } })).status, 200);
  const { none_left, packages } = await settledByAgents(page);
  assert.deepEqual([none_left, packages.length, desk.talk()!.settled, desk.talk()!.none_left], ["Language", LANGUAGES.length, false, "language"], "the agent reads the word, the page keeps the term");
  assert.deepEqual([await desk.send(), await desk.askHomes()].map(({ reason, none_left }: any) => reason ?? none_left), ["not_settled", "language"]);
  assert.equal((await desk.close("no_common_terms")).ok, true);
  assert.deepEqual([desk.get().contact!.state, desk.get().contact!.close_reason], ["closed", "no_common_terms"]);
});

test("with several talks open and no pair on the page, nothing is guessed", async () => {
  const pairs = ["1", "2"].map(n => ({ question_id: n, child_id: n, received_at: "2026-12-22T00:00:00Z", contact: { id: n, state: "talking" } }));
  const desk = createDesk({ call: async (_: string, path: string) => path === "/desk" ? { ok: true, pairs } : { ok: true, id: "1", state: "talking", options: {}, asker: {}, listed: {} } } as any);
  await desk.refresh();
  assert.deepEqual(await desk.askHomes(), { ok: false, reason: "no_open_contact" });
});

test("a desk opened by itself holds no pair and lets no question be guessed", async () => {
  const browser = browserAt(sites, "reg-4" satisfies RegistryId), desk = createDesk(browser);
  await desk.start("not.a-pass");
  assert.deepEqual([desk.get().trouble, desk.get().seat.is_new, desk.get().desk!.pairs, desk.get().desk!.sealed], ["pass-not-valid", true, [], 3]);
});
