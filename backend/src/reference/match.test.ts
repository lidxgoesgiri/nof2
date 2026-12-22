import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import samples from "../../../sites/samples.json" with { type: "json" };
import { REFERENCE } from "./data.ts";
import { vocabulary } from "./hpo.ts";
import { closest, listed, picture, sideBySide } from "./match.ts";

// golden.json was written by the feasibility scripts, before this code existed. It was never produced by this code.
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const golden = read("../../tests/golden.json");
type Child = { id: string; label: string; signs: string[]; pmid: string | null; paper_title: string | null; published_diagnosis: string | null; home_sample_id: string | null; arrives_later: boolean; reference_bar: number; reference_version: string };
const registries: Child[][] = [1, 2, 3, 4, 5, 6].map(n => read(`../../../sites/reg-${n}/children.json`));
const nine = (value: number) => +value.toFixed(9);
const signsOf = (sample: string) => samples[sample as keyof typeof samples].signs;
const today = (list: Child[], later = false) => listed(REFERENCE, list.filter(child => later || !child.arrives_later).map(child => ({ id: child.id, signs: child.signs, bar: child.reference_bar })));

const look = (question: string[], list: Child[], later = false) => {
  const { child, score, next, isCandidate } = closest(REFERENCE, picture(REFERENCE, question), today(list, later))!;
  return { candidate: isCandidate ? child.id : null, closest: child.id, score: nine(score), next: nine(next), bar: nine(child.bar) };
};

test("the six lists hold the children, numbers and bars that were agreed", () => {
  golden.children.forEach(({ rows }: { rows: any[] }, r: number) => {
    assert.deepEqual(registries[r]!.map(child => ({ child_id: child.id, pmid: child.pmid, dx: child.published_diagnosis?.split(" ")[0] ?? null, sample: child.home_sample_id, signs: child.signs.length, reference_bar: nine(child.reference_bar) })),
      rows.map(row => ({ child_id: row.child_id, pmid: row.pmid ?? null, dx: row.dx ?? null, sample: row.sample ?? null, signs: row.signs, reference_bar: row.reference_bar })));
  });
  for (const child of registries.flat()) assert.equal(child.reference_version, REFERENCE.version);
});

test("each sample finds in every registry what it should, and nobody else", () => {
  for (const [sample, { signs, today, after_arrival }] of Object.entries<any>(golden.samples)) {
    assert.deepEqual(signsOf(sample), signs);
    assert.deepEqual(registries.map(list => look(signs, list)), today.map(({ registry: _, ...rest }: any) => rest), sample);
    if (after_arrival) { const { registry: _, ...rest } = after_arrival; assert.deepEqual(look(signs, registries[4]!, true), rest); }
  }
});

test("a pair is shown sign by sign, as same, close or loose", () => {
  for (const [sample, { child_id, pmid: _, ...view }] of Object.entries<any>(golden.pairs)) {
    const child = registries.flat().find(child => child.id === child_id)!;
    assert.deepEqual(sideBySide(REFERENCE, signsOf(sample), child.signs), view, sample);
  }
});

test("the twenty questions for the blind review point at the child that was agreed", () => {
  const review: any[] = read("../../../sites/reg-1/review.json");
  assert.deepEqual(review, golden.review.map(({ dx: _, ...row }: any) => row));
  for (const { signs, child_id } of review) assert.equal(look(signs, registries[0]!).candidate, child_id);
});

test("two children that look equally close are not a candidate, and an empty list has none", () => {
  const twin = registries[3]!.at(-1)!, twins = [twin, { ...twin, id: "dahlia-060" }];
  assert.equal(look(signsOf("f1"), twins).candidate, null);
  assert.equal(closest(REFERENCE, picture(REFERENCE, signsOf("f1")), []), undefined);
});

test("the shared group is the rarest, then the most specific, then the smallest code; it is close up to 27 children", () => {
  const term = (id: string, df: number, ...parents: string[]) => ({ id, name: id, plain: null, parents, df });
  const row = (shared: ReturnType<typeof term>[], ...parents: string[]) => sideBySide(vocabulary("test", 350, [term("root", 350), ...shared, term("asked", 1, ...parents), term("listed", 1, ...parents)]), ["asked"], ["listed"]).signs[0]!;
  assert.equal(row([term("rare", 27, "root")], "rare").relation, "close");
  assert.equal(row([term("rare", 28, "root")], "rare").relation, "loose");
  assert.equal(row([term("a-wide", 5, "root"), term("z-narrow", 5, "a-wide")], "z-narrow").common, "z-narrow");
  assert.equal(row([term("b", 5, "root"), term("a", 5, "root")], "b", "a").common, "a");
  assert.equal(row([term("a-common", 9, "root"), term("z-rare", 5, "root")], "a-common", "z-rare").common, "z-rare");
});
