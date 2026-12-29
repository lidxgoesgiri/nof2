import assert from "node:assert/strict";
import { test } from "node:test";
import { networksOf } from "../../agents/build.mjs";
import { play } from "../src/llm/script.ts";

// A visitor without a key talks to a script. It has to know what the page suggests, and to say so when it knows nothing.
type Agent = { name: string; instructions: string; tools: string[] };
const front = ([id, place]: [string, number]) => { const { name, front_man, agents, sample_queries } = networksOf(id, "production")[place]!; return { name, sample_queries, agent: (agents as Agent[]).find(one => one.name === front_man)! }; };
const HELPER = front(["home-a", 0]), SECOND_HOME = front(["home-b", 0]), DOOR = front(["home-a", 1]), FRONT_DESK = front(["reg-1", 0]), CLERK = front(["reg-1", 1]);
/** What an agent does after somebody said this to it, and its tools answered that. */
const hears = ({ agent: { instructions, tools } }: typeof HELPER, words: string, answers: [tool: string, answer: string | object][] = []) => play([
  { role: "system", content: instructions }, { role: "user", content: words },
  ...answers.flatMap(([name, answer], n) => [{ role: "assistant", content: null, tool_calls: [{ id: `c${n}`, function: { name } }] }, { role: "tool", tool_call_id: `c${n}`, content: typeof answer === "string" ? answer : JSON.stringify({ text: "", result: answer }) }]),
], tools);
const LOST = /^A script answers here, not a language model\. .*only knows.*your own key.*buttons/s;

test("the script knows every question a page suggests", () => {
  for (const one of [HELPER, SECOND_HOME, DOOR, FRONT_DESK, CLERK]) for (const words of one.sample_queries) assert.doesNotMatch(JSON.stringify(hears(one, words)), LOST, `${one.name}: ${words}`);
});

test("a page only suggests what it can do: the second home has nobody who asks", () => {
  assert.deepEqual([HELPER.sample_queries.length, SECOND_HOME.sample_queries], [5, ["Letters only, please."]]);
});

test("asked anything else, it does nothing and says that it is a script", () => {
  for (const one of [HELPER, FRONT_DESK, CLERK]) for (const words of ["Hello", "What illness does my child have?", "Is there a match?", "¿Puede ayudarme?", ""]) assert.match(String(hears(one, words)), LOST, `${one.name}: ${words}`);
});

test("it quotes the section of the rules that a question is about", () => {
  const sections = [1, 2, 3, 4, 5, 6].map(n => ({ id: `A${n}`, text: `Rule ${n}.` })), told = (words: string) => hears(FRONT_DESK, words, [["website_read_policy", { ok: true, registry: "Aster", facts: { shares_outside: "companies" }, sections }]]);
  assert.deepEqual([...FRONT_DESK.sample_queries, "Do you use it for research?", "When do you open a contact?"].map(told), ["1: ", "4: Yes. ", "2: ", "6: ", "3: ", "5: "].map(part => `Aster, section A${part}Rule ${part[0]}.`));
});

test("a registry whose rules are in another language is quoted in English, and says yes or no first", () => {
  const sections = [{ id: "C4", title: "Partage", text: "Nous ne transmettons les questions à personne.", title_en: "Sharing", text_en: "We share questions with nobody." }];
  assert.equal(hears(front(["reg-3", 0]), "Do you share questions with companies?", [["website_read_policy", { ok: true, registry: "Cedar", facts: { shares_outside: "never" }, sections }]]), "Cedar, section C4: No. We share questions with nobody.");
});

test("it says which registries fit, which do not, and whom it could not ask", () => {
  const no = (name: string, id: string): [string, string] => [`${name.toLowerCase()}_front`, `${name}, section ${id}: No. We share questions with nobody.`], asked = (...answers: [string, string][]) => hears(HELPER, HELPER.sample_queries[1]!, answers);
  const yes: [string, string] = ["aster_front", "Aster, section A4: Yes. We share questions with partner companies."];
  assert.equal(asked(yes, no("Birch", "B4"), no("Cedar", "C4"), no("Dahlia", "D4"), no("Elm", "E4"), no("Fern", "F4")), [
    "**These 5 fit:** Birch (section B4), Cedar (section C4), Dahlia (section D4), Elm (section E4) and Fern (section F4). They share questions with nobody outside.",
    "**Aster does not fit.** Its section A4 says: “We share questions with partner companies.”",
    "Tick the ones you want under The registries.",
  ].join("\n\n"));
  assert.equal(asked(["aster_front", "The user declined to contact localhost:4103. Proceed without it and note that to the user."], no("Birch", "B4"), ["cedar_front", "Error from localhost:4105: network"], ["dahlia_front", "Skipped Dahlia registry: budget."], ["elm_front", ""]), [
    "**Birch fits** (section B4). It shares questions with nobody outside.",
    "You did not let me ask Aster.",
    "Cedar, Dahlia and Elm did not answer.",
    "Tick the ones you want under The registries.",
  ].join("\n\n"));
  assert.equal(asked(["aster_front", "The user declined to contact localhost:4103."]), "You did not let me ask Aster.\n\nThe table under The registries shows the rules of each one too.");
  // A language model may have answered for a registry, in words of its own. They are quoted, not judged.
  assert.equal(asked(no("Birch", "B4"), ["aster_front", "Yes, with partner companies (A4)."]), [
    "**Birch fits** (section B4). It shares questions with nobody outside.",
    "**Aster** answered: “Yes, with partner companies (A4).”",
    "Tick the ones you want under The registries.",
  ].join("\n\n"));
});

test("it says what became of a question in words, not in the names of states, and then what the page expects next", () => {
  const at = (...states: string[]) => ["Aster", "Birch", "Cedar"].map((registry, n) => ({ registry, state: states[n] })), nothing = { signs: [], registries: [] }, next = "What comes next.";
  const shown = (envelopes: object[], more = {}) => hears(HELPER, "What happened to my question?", [["website_show_asks", { ok: true, ready: nothing, asks: [{ ask: "A1", envelopes, ...more }] }]]);
  assert.equal(shown(at("sealed", "sealed", "sealed"), { next }), "A1 is sealed at Aster, Birch and Cedar.\n\nWhat comes next.");
  assert.equal(shown(at("taken_back", "taken_back", "taking_back")), "A1 was deleted by Aster and Birch, and is being deleted by Cedar.");
  assert.equal(shown(at("waiting", "waiting", "refused")), "A1 is on its way to Aster and Birch, and was turned down by Cedar.");
  assert.equal(shown(at("sealed", "letter_came", "sealed"), { next }), "A1 is sealed at Aster and Cedar, and led to a letter from Birch.\n\nThe letter is on this page, under Letters.\n\nWhat comes next.");
  // Six names in a row push what matters out of the sight of a phone.
  assert.equal(shown(["Aster", "Birch", "Cedar", "Dahlia"].map(registry => ({ registry, state: "sealed" }))), "A1 is sealed at all 4 registries.");
  // The same after a yes, so that "Done" is not the last word of somebody who has just sent a question.
  const done = (words: string, tool: string, result: object) => hears(HELPER, words, [["website_show_asks", { ok: true, ready: nothing, asks: [] }], [tool, { ok: true, ask: "A1", ...result }]]);
  assert.equal(done("Ask the registries I ticked.", "website_ask_registries", { envelopes: at("sealed", "sealed", "sealed"), next }), "Done. A1 is sealed at Aster, Birch and Cedar.\n\nWhat comes next.");
  assert.equal(done("Take my question back.", "website_take_back", { envelopes: at("taken_back", "taken_back", "taken_back") }), "Done. A1 was deleted by Aster, Birch and Cedar.");
});

test("the clerk names the terms, and what is in the way, in the words of the page", () => {
  const asked = (result: object) => hears(CLERK, "Settle the contact terms for this pair.", [["website_draft_package", result]]), more = { ok: true, round: 2, package: { channel: "letters" }, waiting_for: [] };
  assert.equal(asked({ ...more, settled: true, none_left: null, in_words: ["Language: Any, through an interpreter", "How: Letters"] }), 'These terms suit both families:\n- Language: Any, through an interpreter\n- How: Letters\n\nThe button "Send the letter to both families" sends it.');
  assert.equal(asked({ ...more, settled: false, none_left: "Language", in_words: [] }), 'The two families have nothing in common under "Language", so no letter can go out.');
  const late = { ...more, settled: false, none_left: null, waiting_for: ["listed"] };
  assert.equal(hears(CLERK, "Settle the contact terms for this pair.", [["website_draft_package", late], ["courier_listed", "The home did not answer."], ["website_draft_package", late]]), "The listed family's home did not answer. Ask me again in a moment.");
});

test("the clerk stops at the coordinator's no, in whatever words a courier brings it", () => {
  const drafted: [string, object] = ["website_draft_package", { ok: true, settled: false, none_left: null, waiting_for: ["asker", "listed"], in_words: [] }];
  for (const words of ["The coordinator did not allow this call.", "This call was not allowed by the coordinator.", "The coordinator didn't allow it."]) assert.equal(hears(CLERK, "Settle the contact terms for this pair.", [drafted, ["courier_asker", words]]), "You did not allow a call, so nothing was settled.", words);
});

test("a no is answered in one sentence, and what a program says about itself never reaches a person", () => {
  const no = JSON.stringify({ action: "http://localhost:4101/family_helper#take_back", status: "cancelled", message: "Customer declined; nothing was submitted." }), asked = { ok: true, ready: { signs: ["a", "b", "c", "d"], registries: ["Aster"] }, asks: [{ ask: "A1", envelopes: [{ registry: "Aster", state: "sealed" }] }] };
  for (const [words, tool] of [["Ask the registries I ticked.", "website_ask_registries"], ["Take my question back.", "website_take_back"]] as const) {
    assert.equal(hears(HELPER, words, [["website_show_asks", asked], [tool, no]]), "You said no, so nothing changed.");
    for (const text of ['Error from tool: TypeError: cannot read "x"', JSON.stringify({ action: "http://localhost:4101/family_helper#take_back", status: "unknown" }), ""]) assert.equal(hears(HELPER, words, [["website_show_asks", asked], [tool, text]]), "That did not work as it should. Look at the page to see where things stand, then ask me again.");
  }
});

test("no reason reaches a person as a code", () => {
  const codes = ["no_open_contact", "no_such_pair", "no_family", "offline", "rate-limited", "unavailable", "no-seat", "door-closed", "too-many-proposals", "something_new"];
  const said = codes.flatMap(reason => [
    hears(CLERK, "Settle the contact terms for this pair.", [["website_draft_package", { ok: false, reason }]]), hears(CLERK, "What needs my eyes today?", [["website_read_desk", { ok: false, reason }]]),
    hears(HELPER, "Letters only, please.", [["website_draft_contact_terms", { ok: false, reason }]]), hears(HELPER, "What happened to my question?", [["website_show_asks", { ok: false, reason }]]), hears(FRONT_DESK, "Who can read a question?", [["website_read_policy", { ok: false, reason }]]),
  ].map(words => [reason, String(words)] as const));
  assert.deepEqual(said.filter(([reason, words]) => words.includes(reason) || /[a-z]_[a-z]/.test(words) || !/^Nothing changed\. [A-Z].*\.$/.test(words)), []);
  assert.match(said[0]![1], /open the pair.*Look closer.*open a contact/i);
});
