import assert from "node:assert/strict";
import { test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { pieces } from "./story.js";

const cut = (story: string, ...quotes: string[]) => {
  const all = pieces(story, quotes.map((quote, n) => ({ id: "abc"[n]!, quote })));
  assert.equal(all.map(({ text }) => text).join(""), story, "nothing is lost and nothing is changed");
  return all.filter(({ of }) => of.length).map(({ text, of }) => [text, of.join("")]);
};

test("the words behind each sign are found in the story, however the assistant wrote them", () => {
  assert.deepEqual(cut("She is five. Her skin stays dry.", "her skin stays dry"), [["Her skin stays dry", "a"]]);
  assert.deepEqual(cut("She can’t  sit (yet) at “school”.", "can't sit (yet)", 'at "school"'), [["can’t  sit (yet)", "a"], ["at “school”", "b"]]);
  assert.deepEqual(cut("She is five.", "she sleeps"), [], "words that are not there mark nothing");
});

test("quotes that share words are cut where they meet, and a sign without words marks nothing", () => {
  assert.deepEqual(cut("her hands shake all day", "her hands shake", "shake all day"), [["her hands ", "a"], ["shake", "ab"], [" all day", "b"]]);
  assert.deepEqual(cut("her hands shake", "her hands shake", "hands"), [["her ", "a"], ["hands", "ab"], [" shake", "a"]]);
  assert.deepEqual(pieces("She is five.", [{ id: "a", quote: null }]), [{ text: "She is five.", of: [] }]);
  assert.equal(pieces(samples.f1.story!, []).length, 1);
});
