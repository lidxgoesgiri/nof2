import assert from "node:assert/strict";
import { test } from "node:test";
import { networksOf } from "../../agents/build.mjs";
import { play } from "../src/llm/script.ts";

// A visitor without a key talks to a script. It has to know what the page suggests, and to say so when it knows nothing.
type Agent = { name: string; instructions: string; tools: string[] };
const front = ([id, place]: [string, number]) => { const { name, front_man, agents, sample_queries } = networksOf(id, "production")[place]!; return { name, sample_queries, agent: (agents as Agent[]).find(one => one.name === front_man)! }; };
const HELPER = front(["home-a", 0]), SECOND_HOME = front(["home-b", 0]), DOOR = front(["home-a", 1]), FRONT_DESK = front(["reg-1", 0]), CLERK = front(["reg-1", 1]);
const hears = ({ agent: { instructions, tools } }: typeof HELPER, words: string) => play([{ role: "system", content: instructions }, { role: "user", content: words }], tools);
const LOST = /a script answers.*only knows.*your own key.*buttons/s;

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
  const sections = [1, 2, 3, 4, 5, 6].map(n => ({ id: `A${n}`, text: `Rule ${n}.` })), { agent: { instructions, tools } } = FRONT_DESK;
  const told = (words: string) => play([
    { role: "system", content: instructions }, { role: "user", content: words },
    { role: "assistant", content: null, tool_calls: [{ id: "c1", function: { name: "website_read_policy" } }] },
    { role: "tool", tool_call_id: "c1", content: JSON.stringify({ text: "", result: { ok: true, registry: "Aster", sections } }) },
  ], tools);
  assert.deepEqual([...FRONT_DESK.sample_queries, "Do you use it for research?", "When do you open a contact?"].map(told), [1, 4, 2, 6, 3, 5].map(n => `Aster, section A${n}: Rule ${n}.`));
});
