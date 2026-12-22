import type { Vocabulary } from "./hpo.ts";

/** Signs together with every group they belong to. */
export type Picture = { signs: readonly string[]; groups: ReadonlySet<string> };
export const picture = (words: Vocabulary, signs: readonly string[]): Picture => ({ signs, groups: new Set(signs.flatMap(sign => [...words.groupsOf(sign)])) });

/** For each sign, the rarest group it shares with the other side; then the mean. */
const oneWay = (words: Vocabulary, from: Picture, to: Picture): number => {
  let sum = 0;
  for (const sign of from.signs) {
    let rarest = 0;
    for (const group of words.groupsOf(sign)) if (to.groups.has(group)) rarest = Math.max(rarest, words.weight(group));
    sum += rarest;
  }
  return sum / from.signs.length;
};
export const similarity = (words: Vocabulary, a: Picture, b: Picture): number => (oneWay(words, a, b) + oneWay(words, b, a)) / 2;

export type ListedChild = { id: string; bar: number; picture: Picture };
export const listed = (words: Vocabulary, children: readonly { id: string; signs: readonly string[]; bar: number }[]): ListedChild[] =>
  children.map(({ id, signs, bar }) => ({ id, bar, picture: picture(words, signs) }));

/**
 * The child in one list that looks most like the question.
 * It is a candidate only when no other child in the list is as close, and when it is closer than its own bar:
 * at most one of the reference questions, which all belong to other diseases, comes that close to it.
 */
export const closest = (words: Vocabulary, question: Picture, children: readonly ListedChild[]) => {
  let child: ListedChild | undefined, score = -1, next = -1;
  for (const candidate of children) {
    const value = similarity(words, question, candidate.picture);
    if (value > score) { next = score; score = value; child = candidate; } else if (value > next) next = value;
  }
  return child && { child, score, next, isCandidate: score > next && score > child.bar };
};

/** "Close" means that the shared group holds at most this many of the 350 published children. */
export const CLOSE_AT_MOST = 27;

export type Relation = "same" | "close" | "loose";
export type SignRow = { ref: string; asked: string; relation: Relation; listed: string; common: string | null; seen_in: number };

/** What a coordinator reads instead of a score: every asked sign next to the listed sign it meets. */
export const sideBySide = (words: Vocabulary, asked: readonly string[], listed: readonly string[]) => {
  const { groups } = picture(words, listed);
  const signs = asked.map((sign, i): SignRow => {
    const ref = `S${i + 1}`;
    if (listed.includes(sign)) return { ref, asked: sign, relation: "same", listed: sign, common: null, seen_in: words.seenIn(sign) };
    // The rarest shared group; then the most specific one; then the smallest code.
    const common = [...words.groupsOf(sign)].filter(group => groups.has(group))
      .sort((a, b) => words.weight(b) - words.weight(a) || words.groupsOf(b).size - words.groupsOf(a).size || (a < b ? -1 : 1))[0]!;
    return { ref, asked: sign, relation: words.seenIn(common) <= CLOSE_AT_MOST ? "close" : "loose", listed: listed.filter(other => words.groupsOf(other).has(common)).sort()[0]!, common, seen_in: words.seenIn(common) };
  });
  const met = signs.filter(row => row.relation !== "loose"), used = new Set(met.map(row => row.listed));
  return {
    same: signs.filter(row => row.relation === "same").length,
    close: signs.filter(row => row.relation === "close").length,
    asked: asked.length,
    signs,
    only_listed: listed.filter(sign => !used.has(sign)),
    /** what a letter may say: never the other child's narrower sign, only the group both belong to */
    shared_signs: [...new Set(met.map(row => row.common ?? row.asked))],
  };
};
