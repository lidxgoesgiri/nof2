// Other ways to say how close two children are, from the literature on comparing signs. The product uses none of them:
// `npm run measure` puts them beside its own rule, with the same papers, lists and bar.
import type { Vocabulary } from "../../src/reference/hpo.ts";
import { similarity, type Picture } from "../../src/reference/match.ts";

/** `absent`: the signs that the listed report calls absent. */
export type Near = (words: Vocabulary, question: Picture, child: Picture, absent: ReadonlySet<string>) => number;

/** The groups that both children fall into, each counted by how rare it is. */
const shared = (words: Vocabulary, a: Picture, b: Picture, power = 1): number => { let sum = 0; for (const group of a.groups) if (b.groups.has(group)) sum += words.weight(group) ** power; return sum; };
const outOf = (part: number, whole: number) => whole ? part / whole : 0;

/** For each sign of one child, the most similar sign of the other one; then the mean. */
const lin = (words: Vocabulary, from: Picture, to: Picture): number => {
  let sum = 0;
  for (const sign of from.signs) {
    let best = 0;
    for (const other of to.signs) {
      let rarest = 0;
      for (const group of words.groupsOf(sign)) if (words.groupsOf(other).has(group)) rarest = Math.max(rarest, words.weight(group));
      best = Math.max(best, outOf(2 * rarest, words.weight(sign) + words.weight(other)));
    }
    sum += best;
  }
  return sum / from.signs.length;
};
/** What the signs that both children have add, when each counts one and a half times. A sign is also there when the other child has a narrower one. */
const extra = (words: Vocabulary, from: Picture, to: Picture) => from.signs.reduce((sum, sign) => sum + (to.groups.has(sign) ? words.weight(sign) / 2 : 0), 0) / from.signs.length;
/** The share of the question's signs that the listed report calls absent. */
const missing = (words: Vocabulary, { signs }: Picture, absent: ReadonlySet<string>) => signs.filter(sign => [...words.groupsOf(sign)].some(group => absent.has(group))).length / signs.length;

export const OTHER_RULES: [says: string, near: Near][] = [
  ["Lin's measure, the best match for each sign in both directions", (words, a, b) => (lin(words, a, b) + lin(words, b, a)) / 2],
  ["all shared groups, the rare ones counting more (simGIC)", (words, a, b) => { const both = shared(words, a, b); return outOf(both, shared(words, a, a) + shared(words, b, b) - both); }],
  ["the same groups, as a cosine", (words, a, b) => outOf(shared(words, a, b, 2), Math.sqrt(shared(words, a, a, 2) * shared(words, b, b, 2)))],
  ["only signs with exactly the same name (Jaccard)", (_, a, b) => { const both = a.signs.filter(sign => b.signs.includes(sign)).length; return outOf(both, a.signs.length + b.signs.length - both); }],
  ["this product's, and a sign that both children have counts one and a half times", (words, a, b) => similarity(words, a, b) + (extra(words, a, b) + extra(words, b, a)) / 2],
  ["this product's, and an absent sign counts against the pair", (words, a, b, absent) => similarity(words, a, b) * (1 - missing(words, a, absent))],
  ["this product's, and an absent sign counts for the pair", (words, a, b, absent) => similarity(words, a, b) * (1 + missing(words, a, absent))],
];
