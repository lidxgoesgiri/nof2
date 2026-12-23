import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { startSites, type Sites } from "../../backend/tests/harness.ts";
import { matched, STORIES } from "../../backend/tests/story.ts";
import samples from "../../sites/samples.json" with { type: "json" };
import { browserAt } from "../tests/browser.ts";
import { no } from "./api.js";
import { createHome } from "./home.js";

// What a family's page keeps in mind. What an agent can do with it is in agents/actions/family-helper.test.ts.
let sites: Sites<"home-a" | "home-b" | "reg-1" | "reg-4" | "reg-5">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-1", "reg-4", "reg-5"], () => ({ retryAfterSeconds: 0 })); });
afterEach(() => { sites.down.clear(); });
after(() => sites.stop());

const opened = async (browser = browserAt(sites, "home-a")) => { const home = createHome(browser); await home.start(); return { home, browser }; };
const FOUR = samples.f1.signs.slice(0, 4);
/** A page whose parent asked Aster and Dahlia about four signs. */
const asked = async (away: "reg-4" | undefined = undefined) => {
  const page = await opened();
  page.home.tick(FOUR, true);
  page.home.chooseOnly(["reg-1", "reg-4"]);
  if (away) sites.down.add(away);
  assert.equal((await page.home.ask()).ok, true);
  return page;
};

test("every child has ticks and registries of its own, and nobody but the parent sets any", async () => {
  const { home } = await opened();
  assert.deepEqual([home.chosen(), home.ready()], [[], { signs: [], registries: [] }]);
  home.tick([FOUR[0]!, "HP:0000970"], true);
  home.tick(FOUR, true);
  assert.deepEqual(home.signs().filter(({ ticked }) => ticked).map(({ id }) => id).sort(), [...FOUR, "HP:0000970"].sort(), "ticking several adds to what the parent ticked before");
  home.choose("reg-1", true);
  home.chooseOnly(["reg-4", "reg-5"]);
  assert.deepEqual(home.chosen(), ["reg-4", "reg-5"]);
  home.pick("f2");
  assert.deepEqual([home.chosen(), home.signs().some(({ ticked }) => ticked)], [[], false]);
  home.pick("f1");
  assert.equal(home.ready().signs.length, 5);
});

test("a child with an open question cannot ask another one, and its page shows what was asked", async () => {
  const { home } = await asked();
  assert.equal(home.locked()?.name, "A1");
  home.pick("f2");
  assert.equal(home.locked(), undefined);
  home.pick("f1");
  await home.takeBack(home.get().asks[0]!.id);
  assert.deepEqual([home.locked(), home.ready().signs.length, home.chosen()], [undefined, 4, ["reg-1", "reg-4"]], "taken back, the ticks are the parent's again");
});

test("what the parent read is what goes out, whatever changes on the page before the yes", async () => {
  const sent: any[] = [], browser = browserAt(sites, "home-a");
  const { home } = await opened({ ...browser, call: async (method: string, path: string, body?: object) => { if (method === "PUT") sent.push(body); return browser.call(method, path, body); } });
  home.tick(FOUR, true);
  home.chooseOnly(["reg-1"]);
  const read = home.question(), { version } = home.get().registries.find(({ id }) => id === "reg-1")!.policy!;
  home.choose("reg-4", true);
  home.tick("HP:0000970", true);
  home.set({ registries: home.get().registries.map(one => one.policy ? { ...one, policy: { ...one.policy, version: "00000000" } } : one) });
  assert.equal((await home.ask(read)).ok, true);
  assert.deepEqual(sent, [{ sample_id: "f1", signs: read.body.signs, registries: [{ id: "reg-1", policy_version: version }] }]);
  assert.equal(read.body.signs.length, 4);
});

test("whatever happens is shown in the room where it belongs", async () => {
  const { home } = await opened(), at = () => home.get().tab;
  home.show("letters");
  home.quote([{ id: FOUR[0]!, quote: "her skin stays dry" }, { id: FOUR[1]!, quote: "red and floppy" }]);
  assert.equal(at(), "question");
  assert.deepEqual([home.signs().filter(({ quote }) => quote).length, home.get().fresh], [2, true]);
  home.show("question");
  assert.equal(home.get().fresh, false, "seen once, the marks are no news any more");
  home.tick(FOUR, true);
  home.chooseOnly(["reg-1"]);
  await home.ask();
  assert.equal(at(), "sent");
  home.draftTerms({ language: ["fr"] });
  assert.equal(at(), "wishes");
  await home.takeBack(home.get().asks[0]!.id);
  assert.equal(at(), "sent");
});

test("an answer that comes late leaves somebody alone who went to another room", async () => {
  const { home } = await opened();
  home.tick(FOUR, true);
  home.chooseOnly(["reg-1"]);
  const asking = home.ask();
  home.show("wishes");
  await asking;
  assert.deepEqual([home.get().tab, home.get().asks.length], ["wishes", 1]);
  home.show("sent");
  const takingBack = home.takeBack(home.get().asks[0]!.id);
  home.show("question");
  await takingBack;
  assert.equal(home.get().tab, "question");
});

test("only an envelope that changed since somebody last looked turns its flap", async () => {
  const { home, browser } = await asked("reg-4"), envelopes = (one = home) => one.get().asks[0]!.envelopes.map(({ state, moved }) => [state, moved]);
  assert.deepEqual(envelopes(), [["sealed", true], ["waiting", true]]);
  home.show("letters");
  assert.deepEqual(envelopes(), [["sealed", false], ["waiting", false]]);
  sites.down.clear();
  const tries = home.get().tries;
  await home.refresh();
  assert.deepEqual([envelopes(), home.get().tries], [[["sealed", false], ["sealed", true]], tries + 1]);
  await home.refresh();
  assert.equal(home.get().tries, tries + 1, "nothing is on its way any more");
  assert.deepEqual(envelopes((await opened(browser)).home), [["sealed", false], ["sealed", false]], "a page that was just loaded saw nothing change");
});

test("a registry that changed its rules shows the ones the parent read beside the new ones", async () => {
  const { home } = await opened(), of = (id: string) => home.get().registries.find(one => one.id === id)!;
  home.set({ registries: home.get().registries.map(one => one.id === "reg-4" ? { ...one, policy: { ...one.policy!, version: "00000000" } } : one) });
  home.tick(FOUR, true);
  home.chooseOnly(["reg-1", "reg-4"]);
  await home.ask();
  assert.deepEqual([of("reg-4").before?.version, of("reg-1").before], ["00000000", undefined]);
  assert.notEqual(of("reg-4").policy!.version, "00000000");
});

test("wishes that are put back as they were kept are no draft", async () => {
  const { home } = await opened(), { language } = samples.f1.contact_terms;
  home.draftTerms({ language: [...language, "fr"] });
  assert.notEqual(home.get().terms.f1!.draft, null);
  home.draftTerms({ language });
  assert.equal(home.get().terms.f1!.draft, null);
});

test("what the registries were seen to hold is not shown any longer once the question is taken back", async () => {
  const { home } = await asked(), { id } = home.get().asks[0]!;
  await home.look(id);
  assert.equal(home.get().seen[id]!.length, 2);
  home.forget(id);
  assert.equal(home.get().seen[id], undefined);
  await home.look(id);
  await home.takeBack(id);
  assert.equal(home.get().seen[id], undefined);
});

test("questions that could not be read are not the same as no questions, and the page asks again", async () => {
  const browser = browserAt(sites, "home-a"), wire = { cut: true };
  const home = createHome({ ...browser, call: async (method: string, path: string, body?: object) => wire.cut && path === "/asks" ? no("offline") : browser.call(method, path, body) });
  assert.equal(home.get().open, false);
  await home.start();
  assert.deepEqual([home.get().open, home.get().known, home.get().trouble], [true, { asks: false, letters: true }, "offline"]);
  wire.cut = false;
  await home.refresh();
  assert.deepEqual(home.get().known, { asks: true, letters: true });
});

test("the second home opens with the child whose letter came last", async () => {
  const story = await matched(sites, "f2");
  await story.make();
  await story.ask(STORIES.f2.settled);
  assert.equal((await story.send()).status, 200);
  const { url } = (await story.desk.post("/passes", { to: "home-b" })).body, home = createHome(browserAt(sites, "home-b"));
  await home.start(url.split("#pass=")[1]);
  assert.deepEqual([home.get().letters.length, home.get().sample], [1, "b2"]);
});
