import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import reference from "../../backend/data/reference.json" with { type: "json" };
import { searchIn } from "./search.js";

const VOCABULARY: { id: string; name: string; plain: string[] }[] = JSON.parse(readFileSync(new URL("vocabulary.json", import.meta.url), "utf8"));
const find = searchIn(VOCABULARY);

/** The words a parent or a model would use, and the sign each should reach. They were written before any result was seen. */
const PHRASES: Record<string, string[]> = {
  "HP:0000966": ["does not sweat", "decreased sweating", "lack of sweating", "dry skin in heat", "reduced sweating"], "HP:0002046": ["heat intolerance", "overheats easily", "cannot tolerate heat"],
  "HP:0000508": ["drooping eyelids", "droopy eyelids", "low hanging eyelids"], "HP:0001337": ["hand tremor", "shaky hands", "hands shake when reaching", "tremor"],
  "HP:0002360": ["difficulty sleeping", "trouble sleeping", "sleep disturbance", "wakes at night"], "HP:0002317": ["unsteady walk", "unsteady walking", "unsteady gait", "poor balance when walking"],
  "HP:0001611": ["nasal speech", "nasal voice", "voice comes through nose"], "HP:0000155": ["mouth sores", "sores inside mouth", "oral ulcers"],
  "HP:0002015": ["difficulty swallowing", "trouble swallowing", "chokes on food", "poor swallowing"], "HP:0000613": ["light hurts eyes", "sensitivity to light", "light sensitivity", "photophobia"],
  "HP:0000989": ["itchy skin", "itching", "severe itching"], "HP:0002829": ["joint pain", "aching knees and wrists", "painful joints"],
  "HP:0001945": ["recurrent fever", "fever", "unexplained fevers"], "HP:0001072": ["thick stiff skin", "thickened skin", "skin thickening"],
};
/** Signs that say nearly the same, which the samples accept too. */
const NEAR: Record<string, string[]> = { "HP:0000966": ["HP:0000970"], "HP:0001337": ["HP:0002378"], "HP:0002360": ["HP:0100785"], "HP:0002317": ["HP:0002066", "HP:0001288"], "HP:0001611": ["HP:0001608"], "HP:0002829": ["HP:0012531"], "HP:0001945": ["HP:0001954"] };

test("two phrases for each sign are enough to find all fourteen signs of the two stories", () => {
  let right = 0, all = 0;
  for (const [sign, phrases] of Object.entries(PHRASES)) {
    const found = phrases.filter(phrase => find(phrase).some(({ id }) => id === sign || NEAR[sign]?.includes(id)));
    assert.ok(found.length, `${sign} is not found by any of its phrases`);
    right += found.length;
    all += phrases.length;
  }
  assert.equal(all, 49);
  assert.ok(right >= 39, `${right} of 49 phrases reach their sign`);
});

test("a search gives at most five signs, the nearest first, each with its everyday name", () => {
  assert.deepEqual(find("tremor")[0], { id: "HP:0001337", name: "Tremor", plain: "Tremor" });
  assert.equal(find("skin").length, 5);
  assert.deepEqual(find("Drooping   EYELIDS!"), find("drooping eyelid"));
  for (const nothing of ["", "the of and", "zzzz", "éé"]) assert.deepEqual(find(nothing), [], JSON.stringify(nothing));
});

test("the words a parent reads are the ones the registries use", () => {
  const everyday = reference.terms.filter(({ plain }) => plain);
  assert.deepEqual(VOCABULARY.map(({ id, name, plain }) => ({ id, name, plain: plain[0] })), everyday.map(({ id, name, plain }) => ({ id, name, plain })));
});
