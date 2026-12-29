import assert from "node:assert/strict";
import { test } from "node:test";
import { asTold, count, inPieces, LANGUAGES, report, TEXTS, type Mark, type Run } from "./parents-words.ts";

const GIRL = TEXTS.find(({ child, language }) => child === "a girl of three" && language === "en")!;
const SPEECH = "HP:0000750", NO_SPEECH = "HP:0001344", SEIZURE = "HP:0001250", FOCAL_SEIZURE = "HP:0007359", BIG_HEAD = "HP:0000256";
const marks = (...ids: string[]): Mark[] => ids.map(id => ({ id, quote: "" }));

test("eight children, each told in four languages with the same signs in the same order", () => {
  assert.equal(TEXTS.length, 32);
  for (const { child, signs, not, sentences } of TEXTS) {
    assert.equal(signs.length, 5, child);
    // One mark must never count for two signs.
    for (const one of [...signs, not]) for (const other of [...signs, not]) if (one !== other) assert.deepEqual(count({ signs: [one], not: other }, marks(one)), { found: 1, exact: 1, denied: 0, others: [] }, `${child}: ${one}, ${other}`);
    assert.equal(sentences.length, 7, child);
  }
  for (const language of Object.keys(LANGUAGES)) assert.equal(new Set(TEXTS.filter(one => one.language === language).flatMap(({ signs }) => signs)).size, 40, language);
});

test("a mark is right when it is the sign itself, or the one directly above or below it", () => {
  assert.deepEqual(count(GIRL, []), { found: 0, exact: 0, denied: 0, others: [] });
  assert.deepEqual(count(GIRL, marks(...GIRL.signs)), { found: 5, exact: 5, denied: 0, others: [] });
  assert.deepEqual(count(GIRL, marks(NO_SPEECH)), { found: 1, exact: 0, denied: 0, others: [] });
  assert.deepEqual(count(GIRL, marks(SPEECH, NO_SPEECH, SPEECH)), { found: 1, exact: 1, denied: 0, others: [] }, "two marks for one sign");
});

test("a sign that the child does not have counts against the reader, and so does one that nobody spoke about", () => {
  assert.deepEqual(count(GIRL, marks(SEIZURE)), { found: 0, exact: 0, denied: 1, others: [] });
  assert.deepEqual(count(GIRL, marks(FOCAL_SEIZURE, SEIZURE)), { found: 0, exact: 0, denied: 1, others: [] });
  assert.deepEqual(count(GIRL, marks(SPEECH, BIG_HEAD, BIG_HEAD)), { found: 1, exact: 1, denied: 0, others: [BIG_HEAD] });
});

test("the search alone gets every piece of a sentence, or the sentence as it is", () => {
  const FLAT = "HP:0001763", long = "Nobody in our family noticed the flat feet before his teacher did";
  assert.ok(asTold("flat feet").includes(FLAT));
  assert.ok(inPieces(long).includes(FLAT));
  assert.ok(asTold("flat feet").every(id => inPieces(long).includes(id)), "what a piece offers is there");
  assert.deepEqual([asTold("zzzz qqqq"), inPieces("zzzz qqqq")], [[], []]);
});

test("the report counts what a model marked, names what is wrong, and says when nobody has tried one", () => {
  assert.match(report([]), /No model has read these texts yet/);
  const run: Run = { model: "stand-in-1b", date: "2026-12-29", commit: "abc1234", marks: Object.fromEntries(Object.keys(LANGUAGES).map(language => [language, TEXTS.filter(one => one.language === language).map(({ signs }) => marks(...signs))])) as Run["marks"] };
  assert.match(report([run]), /\| stand-in-1b \| English \| 40 of 40 \| 40 \| 0 of 8 \| 0 \|/);
  run.marks.fr[0] = [{ id: SEIZURE, quote: "elle fait des convulsions" }, { id: BIG_HEAD, quote: "Ses yeux" }];
  run.marks.fr[1] = [];
  const said = report([run]);
  assert.match(said, /\| stand-in-1b \| French \| 30 of 40 \| 30 \| 1 of 8 \| 1 \|/);
  assert.match(said, /Macrocephaly.*“Ses yeux”/);
  assert.match(said, /marked nothing in these texts: a boy of six, in French\./);
  assert.doesNotMatch(said, /No model has read/);
});
