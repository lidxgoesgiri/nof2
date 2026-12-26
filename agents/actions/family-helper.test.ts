import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { startSites, type Sites } from "../../backend/tests/harness.ts";
import samples from "../../sites/samples.json" with { type: "json" };
import { createHome } from "../page/home.js";
import { browserAt, use } from "../tests/browser.ts";
import { actionsOf, dialogsOf } from "./family-helper.js";

let sites: Sites<"home-a" | "home-b" | "reg-1" | "reg-4">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-1", "reg-4"]); });
afterEach(() => { sites.down.clear(); });
after(() => sites.stop());

/** The family page of one browser, just loaded. */
const opened = async (browser = browserAt(sites, "home-a")) => {
  const home = createHome(browser), actions = actionsOf(home);
  await home.start();
  return { home, browser, act: (name: string, args?: object) => use(actions, name, args) };
};
const QUOTES = { "HP:0000966": "her skin stays dry", "HP:0002046": "she goes red and floppy within minutes", "HP:0000508": "Her eyelids have always hung low", "HP:0001337": "her hands shake", "HP:0002360": "she is awake until two" };
const drafted = Object.entries(QUOTES).map(([id, quote]) => ({ id, quote }));
/** A page whose parent let the story be read, ticked the first four signs, and chose Aster and Dahlia. */
const ticked = async (browser?: ReturnType<typeof browserAt>) => {
  const page = await opened(browser);
  await page.act("draft_signs", { signs: drafted });
  page.home.tick(Object.keys(QUOTES).slice(0, 4), true);
  page.home.chooseOnly(["reg-1", "reg-4"]);
  return page;
};
const READY = { signs: ["Decreased ability to sweat", "Heat intolerance", "Drooping upper eyelid", "Tremor"], registries: ["Aster", "Dahlia"] };

test("the page opens with a story, and neither a sign nor a registry is ticked", async () => {
  const { home, act } = await opened(), { seat, sample, registries } = home.get();
  assert.deepEqual([seat.is_new, sample], [true, "f1"]);
  assert.deepEqual(registries.slice(0, 6).map(({ name, reachable }) => [name, reachable]), [["Aster", true], ["Birch", false], ["Cedar", false], ["Dahlia", true], ["Elm", false], ["Fern", false]]);
  assert.deepEqual(await act("read_story"), { ok: true, sample: "f1", story: samples.f1.story });
  assert.deepEqual(await act("show_asks"), { ok: true, ready: { signs: [], registries: [] }, registries: registries.map(({ name, origin }) => ({ name, url: origin })), asks: [] });
  home.chooseOnly(["reg-1", "reg-2", "reg-4"]);
  assert.deepEqual(home.ready().registries, READY.registries, "a registry whose rules nobody could read is not asked");
});

test("a phrase leads to at most five signs, and a sign is marked only with words that stand in the story", async () => {
  const { act, home } = await opened(), { results } = await act("find_signs", { phrases: ["does not sweat", "qqqq"] });
  assert.deepEqual(results.map(({ phrase, signs }: { phrase: string; signs: object[] }) => [phrase, signs.length]), [["does not sweat", 5], ["qqqq", 0]]);
  assert.deepEqual(Object.keys(results[0].signs[0]), ["id", "name", "plain"]);
  assert.deepEqual(await act("draft_signs", { signs: [
    { id: "HP:0000966", quote: "HER SKIN  stays\ndry" }, { id: "HP:0002046", quote: "she sweats a lot" }, { id: "HP:0000155", quote: "her hands shake" }, { id: "HP:9999999", quote: "her hands shake" },
  ] }), {
    ok: true, kept: [{ id: "HP:0000966", plain: "Decreased ability to sweat", quote: "HER SKIN  stays\ndry" }],
    left_out: [{ id: "HP:0002046", reason: "quote_not_in_story" }, { id: "HP:0000155", reason: "not_offered_for_this_sample" }, { id: "HP:9999999", reason: "unknown_sign" }],
  });
  assert.deepEqual(home.signs().filter(({ quote }) => quote).map(({ id, ticked }) => [id, ticked]), [["HP:0000966", false]]);
});

test("reading the story again keeps every tick and every other sign", async () => {
  const { act, home } = await ticked();
  await act("draft_signs", { signs: [{ id: "HP:0000966", quote: "on warm days" }] });
  const marked = home.signs().filter(({ quote }) => quote);
  assert.deepEqual(marked.map(({ id, quote, ticked }) => [id, quote, ticked]), drafted.map(({ id, quote }, n) => [id, n ? quote : "on warm days", n < 4]));
});

test("only what the page shows is ever sent, and a question keeps its short name", async () => {
  const { act, home, browser } = await ticked(), writes = () => browser.sent.filter(({ method, path }) => method !== "GET" && path !== "/seats").length;
  assert.deepEqual((await act("show_asks")).ready, READY);
  for (const wrong of [{ ...READY, registries: ["Aster"] }, { ...READY, registries: ["Aster", "Aster"] }, { ...READY, registries: ["Aster", "Birch"] }, { ...READY, signs: [...READY.signs, "Tremor"] }, { ...READY, signs: [...READY.signs.slice(1), "Insomnia"] }]) {
    assert.deepEqual(await act("ask_registries", wrong), { ok: false, reason: "differs_from_page", ready: READY });
  }
  assert.equal(writes(), 0);
  const envelopes = [{ registry: "Aster", state: "sealed" }, { registry: "Dahlia", state: "sealed" }];
  const { next, ...sent } = await act("ask_registries", { signs: READY.signs.toReversed(), registries: ["Dahlia", "Aster"] });
  assert.deepEqual(sent, { ok: true, ask: "A1", envelopes });
  assert.deepEqual(home.get().asks[0]!.signs, Object.keys(QUOTES).slice(0, 4));

  assert.equal((await act("ask_registries", READY)).reason, "already-asked");
  assert.deepEqual(await act("take_back", { ask: "A1", registries: ["Aster"] }), { ok: false, reason: "differs_from_page", registries: ["Aster", "Dahlia"] });
  assert.deepEqual(await act("take_back", { ask: "A7", registries: ["Aster"] }), { ok: false, reason: "no_such_question" });
  assert.equal(writes(), 2);
  assert.deepEqual(await act("take_back", { ask: "A1", registries: ["Dahlia", "Aster"] }), { ok: true, ask: "A1", envelopes: envelopes.map(envelope => ({ ...envelope, state: "taken_back" })) });

  assert.equal((await act("ask_registries", READY)).ask, "A2");
  const { asks } = await act("show_asks");
  assert.deepEqual(asks.map(({ ask, envelopes: [first] }: any) => [ask, first.state]), [["A2", "sealed"], ["A1", "taken_back"]]);
  assert.ok(Math.abs(Date.parse(asks[0].sent_at) - Date.now()) < 10_000);
});

test("an agent hears which registry wrote, for the question that led to the letter and for no other", async () => {
  const browser = browserAt(sites, "home-a"), letters: object[] = [];
  const { act, home } = await opened({ ...browser, call: async (method: string, path: string, body?: object) => path === "/letters" ? { ok: true, letters } : browser.call(method, path, body) });
  const states = async () => (await act("show_asks")).asks.map(({ ask, envelopes }: any) => [ask, ...envelopes.map(({ state }: any) => state)]);
  home.tick(Object.keys(QUOTES).slice(0, 4), true);
  home.chooseOnly(["reg-1", "reg-4"]);
  await act("ask_registries", READY);
  assert.deepEqual(await states(), [["A1", "sealed", "sealed"]]);
  const wrote = (more: object) => letters.push({ id: crypto.randomUUID(), registry_id: "reg-4", registry_name: "Dahlia", side: "asker", sample_id: "f1", opened_at: new Date().toISOString(), ...more });
  wrote({ side: "listed" });
  wrote({ sample_id: "f2" });
  wrote({ opened_at: new Date(0).toISOString() });
  assert.deepEqual(await states(), [["A1", "sealed", "sealed"]], "a letter about another child, or from before the question, says nothing about it");
  wrote({});
  assert.deepEqual(await states(), [["A1", "sealed", "letter_came"]]);
  assert.equal((await act("show_asks")).asks[0].next, "The other registries keep A1 sealed, and compare it whenever a child joins.");
  assert.deepEqual(home.lettersFor(home.get().asks[0]!).map(({ registry_name }) => registry_name), ["Dahlia"]);
  // Its registry deletes the question. The next one starts anew, and the old letter is not an answer to it.
  assert.equal((await act("take_back", { ask: "A1", registries: READY.registries })).ok, true);
  await act("ask_registries", (await act("show_asks")).ready);
  assert.deepEqual(await states(), [["A2", "sealed", "sealed"], ["A1", "taken_back", "taken_back"]]);
});

test("an agent hears what a parent can expect now, and where this demo goes on", async () => {
  const { act, home } = await opened();
  /** Asks Aster and Dahlia about the first signs of a child. */
  const asked = async (child: string, many: number): Promise<string> => {
    home.pick(child);
    home.tick(home.signs().slice(0, many).map(({ id }) => id), true);
    home.chooseOnly(["reg-1", "reg-4"]);
    return (await act("ask_registries", (await act("show_asks")).ready)).next;
  };
  const girl = await asked("f1", 7);
  assert.match(girl, /a coordinator reads A1 only when a child on the list is close, .* You are not told, .* a letter comes here, under Letters\.\n/);
  assert.match(girl, /\*\*Demo guide:\*\* press “Sit at Dahlia's desk” under Sent to see the other side\.$/);
  // Behind a paper there is no family, and the desk where this child's story goes on was not asked.
  const paper = await asked("p1", 9);
  assert.match(paper, /reads A2 .* You are not told, .* No letter can come: this child is from a paper, so there is no family to write to\.\n/);
  assert.match(paper, /The demo guide under Sent says how to go on\.$/);
  // Like the page, it says this only of the newest question that is still with the registries.
  const told = async () => (await act("show_asks")).asks.map(({ ask, next }: any) => [ask, next]);
  assert.deepEqual(await told(), [["A2", paper], ["A1", undefined]]);
  await act("take_back", { ask: "A2", registries: READY.registries });
  assert.deepEqual(await told(), [["A2", undefined], ["A1", girl]]);
});

test("the parent reads exactly what the agent wrote before anything is sent, and a warning when the page says something else", async () => {
  const { act, home } = await ticked(), { ask_registries, take_back } = dialogsOf(home), words = (dialog: object) => JSON.stringify(dialog), warning = /nothing will be sent/;
  const right = ask_registries({ registries: [...READY.registries].reverse(), signs: READY.signs }), wrong = ask_registries({ registries: ["Aster"], signs: [...READY.signs, "Seizures"] });
  for (const word of [...READY.registries, ...READY.signs]) assert.ok(words(right).includes(word), word);
  assert.doesNotMatch(words(right), warning);
  assert.equal(right.confirm, "Send the signs");
  assert.ok(words(wrong).includes("Seizures") && !words(wrong).includes("Dahlia"));
  assert.match(words(wrong), warning);
  assert.equal(wrong.confirm, undefined, "there is no yes to something that would not happen");

  const { ask } = await act("ask_registries", READY), back = take_back({ ask, registries: READY.registries });
  for (const word of ["A1", ...READY.registries]) assert.ok(words(back).includes(word), word);
  assert.doesNotMatch(words(back), /nothing will/);
  assert.equal(back.confirm, "Take it back");
  for (const args of [{ ask: "A7", registries: READY.registries }, { ask, registries: ["Aster"] }]) {
    assert.match(words(take_back(args)), /nothing will be taken back/);
    assert.equal(take_back(args).confirm, undefined);
  }
});

test("before the signs go, the question shows by which wishes this page answers a registry later", async () => {
  const { home } = await ticked(), asked = (more = {}) => dialogsOf(home).ask_registries({ ...READY, ...more }), [head, words, lead] = asked().about!;
  assert.deepEqual([head, lead], ["Your wishes for a first contact", "Next: your wishes"]);
  assert.match(words, /this page answers for you by this list, and does not ask you again\. This demo filled it in at first\. Change it any time under Wishes\.$/);
  assert.deepEqual(asked().lists![1], ["These stay here", ["The story", "Every name", "Where the family lives", "Your list of wishes"]]);
  assert.equal(asked({ registries: ["Aster"] }).about, undefined, "there is nothing to answer later when nothing will be sent");
  assert.deepEqual(asked().details, { Language: "English; Any, through an interpreter", How: "Letters; Voice call", "Who is with them": "A coordinator can be called; A coordinator joins", "What they tell first": "Only the signs the children share; Parents' first names too", Photos: "No photos", "When to answer": "No deadline; Within a month" });
  // The server answers by what was kept, and not by what somebody still tries out.
  home.draftTerms({ channel: ["letters"] });
  assert.equal(asked().details!.How, "Letters; Voice call");
  await home.keepTerms();
  assert.equal(asked().details!.How, "Letters");
  home.pick("p3");
  assert.deepEqual([asked().about, asked().details, asked().lists![1]![1].length], [undefined, undefined, 3], "nobody can write to a family behind a paper");
});

test("nobody says yes to wishes that this page could not read, and so could not show", async () => {
  const browser = browserAt(sites, "home-a"), { call } = browser;
  let silent = true;
  const { home } = await ticked({ ...browser, call: async (method, path, body) => silent && path.startsWith("/contact-terms/") ? { ok: false, status: 0, reason: "offline" } : call(method, path, body) }), asked = () => dialogsOf(home).ask_registries(home.ready());
  assert.equal(asked().confirm, undefined);
  assert.equal(asked().warning, "This page could not read your wishes for a first contact yet, so nothing will be sent. Try again in a moment.");
  assert.equal(home.unsettled(), true, "it asks for them again by itself");
  home.pick("p3");
  assert.equal(asked().confirm, "Send the signs", "behind a paper there is no family with wishes");
  home.pick("f1");
  silent = false;
  await home.refresh();
  assert.deepEqual([asked().confirm, asked().warning, asked().about![0]], ["Send the signs", undefined, "Your wishes for a first contact"]);
});

test("a page that is loaded again shows the ticks, the registries and the same numbers from what was asked", async () => {
  const { act, home, browser } = await ticked();
  home.choose("reg-4", false);
  await act("ask_registries", { ...READY, registries: ["Aster"] });
  await act("take_back", { ask: "A1", registries: ["Aster"] });
  home.pick("p3");
  home.tick(home.signs().slice(0, 5).map(({ id }) => id), true);
  home.choose("reg-4", true);
  assert.equal((await act("ask_registries", (await act("show_asks")).ready)).ask, "A2");
  const { act: again, home: later } = await opened(browser);
  assert.deepEqual([later.get().seat.is_new, later.get().sample, later.chosen()], [false, "p3", ["reg-4"]]);
  assert.equal((await again("show_asks")).ready.signs.length, 5);
  later.pick("f1");
  assert.deepEqual(later.ready(), { ...READY, registries: ["Aster"] }, "the other child has its own ticks back");
  assert.deepEqual((await again("show_asks")).asks.map(({ ask, envelopes: [{ state }] }: any) => [ask, state]), [["A2", "sealed"], ["A1", "taken_back"]]);
});

test("a child from a paper has no story to read and no family with wishes", async () => {
  const { act, home } = await opened();
  home.pick("p3");
  const read = await act("read_story");
  assert.deepEqual([read.ok, read.story, read.signs.length, Object.keys(read.signs[0])], [true, null, 8, ["id", "plain"]]);
  assert.deepEqual(await act("draft_signs", { signs: drafted }), { ok: false, reason: "no_story" });
  assert.deepEqual(await act("draft_contact_terms", { language: ["en"] }), { ok: false, reason: "no_family" });
});

test("wishes for a first contact change only the terms that were named, and only once the parent keeps them", async () => {
  const { act, home, browser } = await opened(), before = samples.f1.contact_terms;
  assert.deepEqual(home.get().terms.f1!.kept, before);
  assert.deepEqual(await act("draft_contact_terms", { language: ["es"], pace: ["within_a_week", "no_deadline"] }), { ok: true, shown: true });
  assert.deepEqual(home.get().terms.f1, { kept: before, draft: { ...before, language: ["es"], pace: ["within_a_week", "no_deadline"] } });
  await act("draft_contact_terms", { language: ["fr", "fr"] });
  assert.ok(!browser.sent.some(({ method, path }) => method === "PUT" && path.startsWith("/contact-terms")));
  assert.equal((await home.keepTerms()).ok, true);
  const kept = { ...before, language: ["fr"], pace: ["within_a_week", "no_deadline"] };
  assert.deepEqual(home.get().terms.f1, { kept, draft: null });
  assert.deepEqual((await browser.visitor.get("/contact-terms/f1")).body.terms, kept);
});

test("when the answer to a question gets lost, asking again does not ask twice", async () => {
  const { act, browser } = await ticked();
  browser.wire.loseAnswer = true;
  assert.deepEqual(await act("ask_registries", READY), { ok: false, reason: "offline" });
  browser.wire.loseAnswer = false;
  assert.equal((await act("ask_registries", READY)).ok, true);
  assert.equal((await act("show_asks")).asks.length, 1);
});

test("a question that got through unseen shows up when the next one is turned down because of it", async () => {
  const { act, home, browser } = await ticked();
  browser.wire.loseAnswer = true;
  await act("ask_registries", READY);
  browser.wire.loseAnswer = false;
  home.tick("HP:0002360", true);
  assert.equal((await act("ask_registries", { ...READY, signs: [...READY.signs, "Difficulty sleeping"] })).reason, "already-asked");
  assert.deepEqual(home.get().asks.map(({ name, signs }) => [name, signs.length]), [["A1", 4]]);
  assert.deepEqual([home.locked()?.name, home.ready()], ["A1", READY], "the ticks show what really went out, not what was ticked since");
});

test("without a connection every action says so and none throws", async () => {
  const { act, browser, home } = await ticked(), { ask } = await act("ask_registries", READY);
  browser.wire.cut = true;
  for (const [name, args] of [["find_signs", { phrases: ["tremor"] }], ["show_asks", {}], ["take_back", { ask, registries: READY.registries }]] as const) assert.deepEqual(await act(name, args), { ok: false, reason: "offline" }, name);
  const away = createHome(browser);
  await away.start();
  assert.deepEqual([away.get().trouble, home.get().asks.length], ["offline", 1]);
});

test("a link that no longer works still opens the page, and says so", async () => {
  const home = createHome(browserAt(sites, "home-a"));
  await home.start("not.a-pass");
  assert.deepEqual([home.get().trouble, home.get().seat.is_new, home.get().sample], ["pass-not-valid", true, "f1"]);
});

test("the second family's page has no question to ask, only its wishes and its letters", async () => {
  const { home, act } = await opened(browserAt(sites, "home-b"));
  assert.deepEqual([home.get().sample, Object.keys(home.get().samples)], ["b1", ["b1", "b2"]]);
  assert.deepEqual(home.get().terms.b1!.kept, samples.b1.contact_terms);
  assert.deepEqual(home.signs().length, 9);
  assert.equal(JSON.stringify(home.get().samples).includes("Lucía"), false, "a page never holds a family's name");
  assert.equal((await act("show_asks")).asks.length, 0);
});

test("a registry that changed its rules asks for a new yes, and gets the question once the parent agrees", async () => {
  const { act, home } = await ticked();
  // The family saw older rules than the ones the registry has now.
  home.set({ registries: home.get().registries.map(registry => registry.id === "reg-4" ? { ...registry, policy: { ...registry.policy!, version: "00000000" } } : registry) });
  const asked = await act("ask_registries", READY);
  assert.deepEqual(asked.envelopes, [{ registry: "Aster", state: "sealed" }, { registry: "Dahlia", state: "refused" }]);
  assert.equal((await home.agree(home.get().asks[0]!.id, "reg-4")).ok, true);
  assert.deepEqual(home.get().asks[0]!.envelopes.map(({ state }) => state), ["sealed", "sealed"]);
});

test("the family can read back what each registry holds, and nothing after it took the question back", async () => {
  const { act, home } = await ticked();
  await act("ask_registries", READY);
  const { id } = home.get().asks[0]!;
  await home.look(id);
  assert.deepEqual(home.get().seen[id]!.map(({ registry_id, answer, row }) => [registry_id, answer, row?.signs?.length]), [["reg-1", "holds", 4], ["reg-4", "holds", 4]]);
  await act("take_back", { ask: "A1", registries: READY.registries });
  await home.look(id);
  assert.deepEqual(home.get().seen[id]!.map(({ answer }) => answer), ["holds_nothing", "holds_nothing"]);
});
