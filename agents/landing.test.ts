import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { gzipSync } from "node:zlib";
import { play } from "../backend/src/llm/script.ts";
import { REFERENCE } from "../backend/src/reference/data.ts";
import { sideBySide } from "../backend/src/reference/match.ts";
import samples from "../sites/samples.json" with { type: "json" };
import { build, networksOf } from "./build.mjs";
import { factsOf, SOURCES } from "./facts.mjs";
import { landing } from "./landing.mjs";
import { searchIn } from "./page/search.js";
import vocabulary from "./page/vocabulary.json" with { type: "json" };

let out: string;
before(async () => { out = await mkdtemp(path.join(tmpdir(), "nof2-landing-")); await Promise.all((["home-a", "home-b", "reg-1"] as const).map(id => build(id, "local", path.join(out, id)))); });
after(() => { rmSync(out, { recursive: true, force: true }); });

const file = (...parts: string[]) => readFileSync(path.join(out, ...parts), "utf8");
const CODES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
/** What somebody reads on a page, one line for each block. */
const read = (page: string) => page.replace(/<(style|svg)\b.*?<\/\1>/gs, "").replace(/<\/?(?:h\d|p|li|div|dt|dd|td|th|tr|ol|ul|dl|nav|section|table|thead|tbody|header|footer|article|main|button|a)\b[^>]*>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&(?:amp|lt|gt|quot|#39);/g, code => CODES[code]!).split("\n").map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean);
const FACTS = factsOf(), said = (sources: object) => read(String(landing(factsOf({ ...SOURCES, ...sources })))).join("\n");
const signOf = (id: string) => { const { name, plain } = vocabulary.find(one => one.id === id)!; return plain[0] ?? name; };

test("the real pair that the front page tells about is the one that the rule finds", () => {
  const { pairs: { p1 } } = JSON.parse(readFileSync(new URL("../backend/tests/golden.json", import.meta.url), "utf8")), page = String(landing(FACTS));
  assert.deepEqual([p1.same, p1.asked, p1.pmid, samples.p1.pmid], [8, 9, "20979188", "24613577"]);
  assert.ok(said({}).replaceAll("(opens in a new tab)", "").replace(/\s+/g, " ").replaceAll(" .", ".").includes("One of these pairs is in the demo. In 2010, doctors in Berlin wrote about a woman of 25. In 2014, doctors in Liège wrote about a girl of 16 with the same rare syndrome. The girl asks with nine signs, and the woman has eight of them."));
  for (const { pmid } of [p1, samples.p1]) assert.ok(page.includes(`href="https://pubmed.ncbi.nlm.nih.gov/${pmid}/"`), pmid);
});

test("everything the front page has to say is there before any script runs", () => {
  const lines = read(file("home-a", "index.html")), all = lines.join("\n");
  for (const words of [
    "How it works", "What we measured", "For registries", "Pause motion", "Play motion", "Open the demo",
    "Is there another child like mine?", "Parents of a child whose illness has no name can ask many patient registries at once, without putting the child's story on display.", "See how it works",
    "Geneticists call a condition seen in only one patient an N of 1. We help parents look for the second.", "This is a demo. Every child and registry here is made up, or comes from a published paper.", "A family", "Aster", "Fern", "Received", "6 registries: received", "Play it once more",
    "Registries get the signs. Never the story.", "Seven signs cross the wall. The parent decides which ones are right.", "The family's page", "What a registry can get", "If you bring your own AI key, the assistant's provider reads the story too. No registry does.",
    "Six registries. Six sets of rules.", "Each one gets the same seven signs.", "Each one gives the same answer.", "Match or not, this is all a family sees.", "Inside Dahlia, where the family cannot look.", "Six signs are the same. One is close.", "Here it stops. A coordinator decides, not a program.",
    "Look closer", "Dahlia and both children are made up.", "Why every answer is the same",
    'A family that hears "we may have somebody" and then nothing is worse off than before. A registry that hinted at it would also tell a stranger who is on its list.',
    "Two homes agree before anyone writes", "The registry proposes a package of six terms. Each home answers yes, or what it would rather have. Neither family sees the other's list.", "The asking family", "The listed family", "Second package",
    "No, rather any language, through an interpreter.", "No, rather only the signs the children share.", "No, rather no photos.", "Both homes say yes.",
    "What a parent does", "Find the signs", "The assistant marks the signs in the story, each beside the words it came from.", "Tick what is right", "Only ticked signs are sent, and nothing is ticked in advance.",
    "Read the rules", "One table shows who reads a question, how long it is kept and who else gets it.", "Say yes once", "One window shows exactly what goes and what stays. You can take it back at any time.",
    "What we measured, and what goes wrong", "Each window is one of 100 real pairs. A lit window reached a coordinator.", "Read the paper behind the 15%",
    "About two of three real pairs are missed on the first question. That is why every sealed question is compared again whenever a child joins a list. With a second child with the same disease on the lists, the same questions found 44 of 100 instead of 34.",
    "Two tools for registries", "The registry kit", "Adds one more registry to this demo, with its own site, database, key, rules, desk and agents, from a list of children in a CSV file.",
    "The leak test", "One file, no packages. It tells whether a registry's answer gives away who is on its list, by its words, its headers or its timing.", "The same letter opens in both homes.",
    "This site gives no diagnosis and no medical advice. For those, the child's doctor is the one to ask.", "One team made all eight demo sites. In real life each registry would run its own.", "The demo needs JavaScript. This page explains how it works without it.",
  ]) assert.ok(lines.some(line => line.includes(words)), words);
  for (const { name, keeps } of FACTS.registries) assert.ok(all.includes(name) && lines.some(line => line.includes(`Keeps it ${keeps}`)), name);
  assert.match(file("home-a", "index.html"), /<title>N of 2: ask many registries at once<\/title>/);
});

test("the rules above each roof are the registry's own", () => {
  assert.deepEqual(FACTS.registries.map(({ name, keeps }) => [name, keeps]), [["Aster", "5 years"], ["Birch", "90 days"], ["Cedar", "1 year"], ["Dahlia", "180 days"], ["Elm", "2 years"], ["Fern", "30 days"]]);
  const shorter = structuredClone(SOURCES.policies);
  shorter["reg-1"].facts.keeps_question_days = 45;
  assert.match(said({ policies: shorter }), /Keeps it 45 days/);
});

test("the words that cross the wall are the parent's own, and lead to the signs the assistant marks", () => {
  const { story } = samples.f1, { instructions, tools } = (networksOf("home-a", "local")[0]!.agents as any[]).find(({ name }) => name === "story_listener"), search = searchIn(vocabulary);
  const asked = [{ role: "system", content: instructions }, { role: "user", content: "Read my story." }];
  const did = (id: string, name: string, result: object) => [{ role: "assistant", content: null, tool_calls: [{ id, function: { name } }] }, { role: "tool", tool_call_id: id, content: JSON.stringify({ text: "", result: { ok: true, ...result } }) }];
  const first = [...asked, ...did("c1", "website_read_story", { story })], [[, looked]] = play(first, tools) as [string, any][] as [[string, { phrases: string[] }]];
  const [[, { signs }]] = play([...first, ...did("c2", "website_find_signs", { results: looked.phrases.map(phrase => ({ phrase, signs: search(phrase) })) })], tools) as [[string, { signs: { id: string, quote: string }[] }]];
  assert.deepEqual(new Map(FACTS.told.map(({ quote, sign }) => [quote, sign])), new Map(signs.map(({ id, quote }) => [quote, signOf(id)]).sort(([a], [b]) => story.indexOf(a!) - story.indexOf(b!)) as [string, string][]));
  // Nothing of the story is left out or put in another order, and the last words never cross.
  assert.equal([...FACTS.told.map(({ before, quote, after }) => `${before}${quote}${after}`), FACTS.stays].join(" ").replace(/ +/g, " "), story);
  assert.match(FACTS.stays, /^We have seen eleven doctors\./);
});

test("inside Dahlia lies what its coordinator would read", () => {
  const { signs, only_listed } = sideBySide(REFERENCE, samples.f1.signs, samples.b1.signs), row = ({ asked, listed, relation }: { asked: string, listed: string, relation: string }) => `${asked} | ${listed} | ${relation}`;
  assert.deepEqual(FACTS.inside.signs.map(row).sort(), signs.map(one => row({ ...one, asked: signOf(one.asked), listed: signOf(one.listed) })).sort());
  assert.deepEqual(FACTS.inside.signs.map(({ relation }) => relation), ["same", "same", "same", "same", "same", "same", "close"]);
  assert.deepEqual(FACTS.inside.only, only_listed.map(signOf));
});

test("the two homes agree on what Dahlia's desk would propose", () => {
  const sentence = (which: "first" | "second") => FACTS.deal.map(({ before, ...one }) => `${before} ${one[which]}${one.end}`.trim()).join(" ");
  assert.equal(sentence("first"), "Two families will write letters, in English. A coordinator joins. They share the parents' first names and photos after the first contact. Each answers within a month.");
  assert.equal(sentence("second"), "Two families will write letters, in any language, through an interpreter. A coordinator joins. They share only the signs the children share and no photos. Each answers within a month.");
  assert.deepEqual(FACTS.deal.filter(({ by }) => by).map(({ by, second }) => [by, second]), [["home-b", "any language, through an interpreter"], ["home-b", "only the signs the children share"], ["home-a", "no photos"]]);
});

test("every number on the front page is read from the file that proves it", () => {
  const page = said({});
  for (const words of ["34 to 37 of 100", "22 to 1", "With names as exact as in a doctor's report it is 46 to 47, so a parent can print a page for the child's doctor.", "if 15% of the families who ask have a match. The 15% is an assumption, taken from two years of Care4Rare Canada.", "350", "400", "A delay of 10 ms that we added on purpose was found."]) assert.ok(page.includes(words), words);
  const measure = structuredClone(SOURCES.measure), leak = structuredClone(SOURCES.leak);
  Object.assign(measure.rule, { true_pairs_flagged: [0.31, 0.36], wrong_per_right: 19 });
  measure.assumed_share_with_a_match = 0.2;
  measure.in_other_words.find(({ says }) => says === "at most 8 medical names")!.true_pairs_flagged = [0.41, 0.44];
  measure.growing_lists[0]!.true_pairs_flagged = 0.32;
  measure.growing_lists[1]!.true_pairs_flagged = 0.43;
  leak.checks[0]!.requests = 640;
  leak.checks[1]!.name = "The same, with 25 ms added when there is a close child";
  const other = said({ measure, leak, matching: SOURCES.matching.replace("350 diseases", "312 diseases") });
  for (const words of ["31 to 36 of 100", "19 to 1", "if 20% of the families who ask", "it is 41 to 44", "found 43 of 100 instead of 32", "312", "640", "A delay of 25 ms"]) assert.ok(other.includes(words), words);
  for (const words of ["34 to 37", "22 to 1", "350", "10 ms"]) assert.ok(!other.includes(words), words);
  assert.match(String(landing(factsOf({ ...SOURCES, measure }))), /aria-label="31 of 100 windows are lit, 5 are half lit, 64 are dark\."/);
});

test("when a file no longer bears out a sentence, the site is not built", () => {
  const changed = <Key extends "measure" | "leak" | "samples" | "policies">(key: Key, change: (copy: (typeof SOURCES)[Key]) => void) => { const copy = structuredClone(SOURCES[key]); change(copy); return { [key]: copy }; };
  const broken: [string, object][] = [
    ["the answers gave a match away", changed("leak", ({ checks }) => { checks[0]!.leak = true; })],
    ["the words of two answers differed", changed("leak", ({ checks }) => { (checks[0]!.differences as string[]).push("header etag"); })],
    ["the delay that was added on purpose was not found", changed("leak", ({ checks }) => { checks[1]!.leak = false; })],
    ["no delay was added at all", changed("leak", ({ checks }) => { checks.pop(); })],
    ["half of the pairs are found, not one of three", changed("measure", ({ rule }) => { rule.true_pairs_flagged = [0.5, 0.55]; })],
    ["exact names find no more than everyday ones", changed("measure", ({ in_other_words }) => { in_other_words.at(-2)!.true_pairs_flagged = [0.36, 0.38]; })],
    ["a second child with the same disease changes nothing", changed("measure", ({ growing_lists }) => { growing_lists[1]!.true_pairs_flagged = growing_lists[0]!.true_pairs_flagged; })],
    ["the evidence does not say how many diseases there were", { matching: "# How often the matching rule is right\n" }],
    ["the diseases were dealt over seven lists", { matching: SOURCES.matching.replace("over 6 lists", "over 7 lists") }],
    ["the story does not hold a quote", changed("samples", all => { all.f1.story = all.f1.story.replace("dripping", "sweating"); })],
    ["Dahlia offers something the sentence has no words for", changed("policies", all => { all["reg-4"].contact_options.channel = ["pigeon"]; })],
    ["a second sign is only close", changed("samples", all => { all.b1.signs = all.b1.signs.filter(id => id !== "HP:0002360"); })],
  ];
  for (const [why, sources] of broken) assert.throws(() => factsOf({ ...SOURCES, ...sources }), /^Error: The front page /, why);
});

test("only the first home has a front page, and its rooms lie behind it", () => {
  const first = file("home-a", "index.html");
  assert.match(first, /<html lang="en" data-view="landing" data-rooms="question sent wishes letters">/);
  assert.deepEqual([...first.matchAll(/<main id="(\w+)" class="(\w+)"([^>]*)>/g)].map(([, id, view, more]) => [id, view, / hidden\b/.test(more!)]), [["landing", "landing", false], ["content", "work", true]], "a page has one main part, and the other one says that it is hidden");
  assert.match(first, /<script src="page\/early\.js"><\/script>\s*<link rel="stylesheet"/, "it decides before anything is dressed");
  assert.deepEqual([...first.matchAll(/<script type="module" src="([^"]+)"/g)].map(([, src]) => src), ["page/landing.js"], "the rooms load after the first picture");
  assert.ok(existsSync(path.join(out, "home-a", "page", "start-home.js")));
  for (const other of [["home-b"], ["home-a", "door"], ["reg-1"], ["reg-1", "desk"]]) {
    const page = file(...other, "index.html");
    assert.match(page, /<html lang="en" data-view="rooms">/, other.join("/"));
    assert.doesNotMatch(page, /class="[^"]*\blanding\b|page\/landing\.js/, other.join("/"));
    assert.doesNotMatch(file(...other, "page.css"), /\.hero\b/, other.join("/"));
    assert.ok(!existsSync(path.join(out, ...other, "page", "landing.js")), other.join("/"));
  }
});

test("the styles of the front page reach nothing but the front page", () => {
  // The contest's runtime names its button "Decline" as a drawing of ours was named, and the button faded away with it.
  const open: string[] = [], widest = new Set<string>();
  for (const [, words, mark] of readFileSync(new URL("../frontend/landing.css", import.meta.url), "utf8").replace(/\/\*.*?\*\//gs, "").matchAll(/([^{};]*)([{};])/g)) {
    if (mark === "}") open.pop();
    if (mark !== "{") continue;
    open.push(words!.trim().replace(/\s+/g, " "));
    const outer = open.find(one => !/^@(?:media|supports)/.test(one));
    if (outer && !outer.startsWith("@")) widest.add(outer);
  }
  assert.ok(widest.size > 5);
  assert.deepEqual([...widest].filter(rule => !rule.split(/, (?![^(]*\))/).every(one => /\.landing\b|\[data-view=/.test(one))), [".place .house", "::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*)"], "these two are for the way into the rooms");
});

test("a link into the source code is only there when somebody can open it", () => {
  const kit = /Get the registry kit|Get the leak test|How we measured this|How we tested the answers|Source code, Apache License 2\.0/;
  const at = (source: string | null) => String(landing(factsOf({ ...SOURCES, directory: { ...SOURCES.directory, source: source as null } })));
  assert.doesNotMatch(at(null), kit);
  assert.doesNotMatch(at(null), /github\.com/);
  const open = at("https://github.com/someone/nof2"), links = [...open.matchAll(/href="https:\/\/github\.com\/someone\/nof2([^"]*)"/g)].map(([, to]) => to!);
  assert.equal(links.length, 5);
  for (const to of links.filter(Boolean)) assert.ok(existsSync(new URL(`..${to.replace(/^\/(?:blob|tree)\/main/, "")}`, import.meta.url)), `${to} is in the repository`);
  assert.match(open, kit);
});

test("a link to this page shows a picture and a sentence", () => {
  const head = /<head>(.*?)<\/head>/s.exec(file("home-a", "index.html"))![1]!, held = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`).exec(head)?.[1];
  assert.deepEqual(["og:type", "og:title", "og:url", "og:image", "og:image:width", "og:image:height", "twitter:card"].map(held), ["website", "N of 2: ask many registries at once", "http://localhost:4101/", "http://localhost:4101/social.png", "1200", "630", "summary_large_image"]);
  assert.equal(held("og:description"), held("description"));
  assert.match(held("og:image:alt")!, /^Six envelopes in a row, each marked Received, beside a house with a lit window\.$/);
  const png = readFileSync(path.join(out, "home-a", "social.png"));
  assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 1200, 630]);
});

test("the front page stays light", () => {
  const page = file("home-a", "index.html"), weight = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(file("home-a", name)).length, 0) / 1024;
  const loaded = (name: string, done = new Set<string>()): Set<string> => { if (!done.has(name)) { done.add(name); for (const [, to] of file("home-a", name).matchAll(/ from "(\.[^"]+)"/g)) loaded(path.posix.join(path.posix.dirname(name), to!), done); } return done; };
  const drawings = [...page.matchAll(/<svg\b.*?<\/svg>/gs)].reduce((sum, [one]) => sum + one.length, 0) / 1024;
  assert.ok(drawings <= 40, `${drawings.toFixed(1)} KB of drawings`);
  assert.ok(weight("page/early.js", ...loaded("page/landing.js")) <= 8, `${weight("page/early.js", ...loaded("page/landing.js")).toFixed(1)} KB of scripts before the first picture`);
  const first = loaded("page/landing.js").add("page/early.js"), later = ["page", "actions"].flatMap(folder => readdirSync(path.join(out, "home-a", folder)).map(name => `${folder}/${name}`)).filter(name => name.endsWith(".js") && !first.has(name));
  assert.ok(weight(...later) <= 40, `${weight(...later).toFixed(1)} KB of scripts for the rooms and the agents`);
  assert.ok(weight("page.css") <= 30, `${weight("page.css").toFixed(1)} KB of styles`);
});

test("whatever the build reads is uploaded with it", () => {
  const allowed = [...readFileSync(new URL("../.vercelignore", import.meta.url), "utf8").matchAll(/^!\/([\w.-]+)$/gm)].map(([, name]) => name!);
  const sources = readdirSync(new URL(".", import.meta.url), { recursive: true, encoding: "utf8" }).filter(name => /\.m?js$/.test(name) && !/^(builder|runtime)/.test(name));
  for (const name of sources) for (const [, to] of readFileSync(new URL(name.replaceAll("\\", "/"), import.meta.url), "utf8").matchAll(/["'`](\.\.\/[\w./-]+)["'`]/g)) {
    const from = path.posix.join("agents", path.posix.dirname(name.replaceAll("\\", "/")), to!);
    // Some of these paths are for the pages, and mean nothing here.
    if (existsSync(new URL(`../${from}`, import.meta.url))) assert.ok(allowed.includes(from.split("/")[0]!), `${name} reads ${to}`);
  }
});
