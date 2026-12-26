// Measures how often the matching rule is right and how often it is wrong, and writes the numbers the coordinator is shown.
// Papers ask about papers: two reports of the same disease are a true pair, everything else is a wrong one. With --check it only compares.
import { REFERENCE } from "../src/reference/data.ts";
import { picture, similarity } from "../src/reference/match.ts";
import { askInPlainWords, deal, dealer, readOntology, readPapers, weigh, REGISTRIES, type Case } from "./lib/cohort.ts";
import { keep } from "./lib/keep.ts";
import { OTHER_RULES, type Near } from "./lib/rules.ts";

/**
 * An assumption, not a measurement: how many askers really have another child in one of the lists.
 * In one published count, 15% of the genes that a programme submitted led to a collaboration (PMID 34906465).
 */
const HAVE_A_MATCH = 0.15;
const ontology = readOntology(), diseases = readPapers(ontology), n = diseases.length, SEEDS = [11, 977, 90001];

/** What else a question could say about a child. A paper's own names are the medical ones, often narrower than any everyday name. */
type Says = (paper: Case, shuffle: ReturnType<typeof dealer>) => string[];
const everyday = (most: number): Says => (paper, shuffle) => askInPlainWords(ontology, shuffle, paper, most), medical = (most: number): Says => ({ yes }, shuffle) => shuffle([...new Set(yes)]).slice(0, most);
const AS_ALWAYS = "at most 8 everyday names", OTHER_WORDS: [string, Says][] = [["at most 4 everyday names", everyday(4)], ["at most 12 everyday names", everyday(12)], ["at most 8 medical names", medical(8)], ["at most 12 medical names", medical(12)]];
/** How many questions about other diseases may come as close to a child as this one. The product allows one. */
const OTHER_BARS: [string, number][] = [["this product's, but no other question may come as close", 0], ["this product's, but two may", 2], ["this product's, but three may", 3]];

/**
 * What one question brings to all desks together: whether the child with the same disease is shown, and how many others. A child is shown when it is
 * the closest of its list and at most `bar` questions about other diseases come as close to it. `disease` and `list`: what each listed child has, and where it is.
 */
const brings = (asker: number, own: number[], reference: number[][], disease: number[], list: number[], bar: number) => {
  const found = { right: 0, wrong: 0, wrongAlone: 0 };
  for (const [j, score] of own.entries()) {
    if (score <= 0) continue;
    let otherQuestions = 0, closer = 0, closerAlone = 0;
    for (let k = 0; k < n && otherQuestions <= bar; k++) if (k !== asker && k !== disease[j] && reference[k]![j]! >= score) otherQuestions++;
    if (otherQuestions > bar) continue;
    for (let k = 0; k < own.length; k++) if (k !== j && list[k] === list[j] && own[k]! >= score) { closer++; if (disease[k] !== asker) closerAlone++; }
    if (disease[j] !== asker) { found.wrong += +(closer === 0); found.wrongAlone += +(closerAlone === 0); } else if (closer === 0) found.right = 1;
  }
  return found;
};
type Count = ReturnType<typeof brings> & { questions: number };
const add = (count: Count, { right, wrong, wrongAlone }: ReturnType<typeof brings>) => { count.questions++; count.right += right; count.wrong += wrong; count.wrongAlone += wrongAlone; };
const shares = ({ questions, right, wrong, wrongAlone }: Count) => {
  const trueShare = right / questions, wrongEach = wrong / questions, wrongEachAlone = wrongAlone / questions;
  return { questions, true_pairs_flagged: trueShare, wrong_per_question: wrongEach, wrong_per_question_without_match: wrongEachAlone, wrong_per_right: (HAVE_A_MATCH * wrongEach + (1 - HAVE_A_MATCH) * wrongEachAlone) / (HAVE_A_MATCH * trueShare) };
};

/**
 * Deals the children over six lists and lets every paper ask in at most eight plain signs.
 * With thirdPaper, the askers are papers that no list and no reference question has seen.
 * The same papers then ask in other words. The reference questions, which every child is measured with, stay as they are.
 * After that the same questions are compared by other rules.
 */
const measure = (seed: number, thirdPaper: boolean) => {
  const shuffle = dealer(seed), another = dealer(seed + 1), counts = new Map<string, Count>(), here = [...Array(n).keys()];
  for (const who of thirdPaper ? [2] : [0, 1]) {
    const children = diseases.map(papers => papers[thirdPaper ? 0 : 1 - who]!), { words } = weigh(ontology, "", children), shown = children.map(({ yes, no }) => ({ child: picture(words, yes), absent: new Set(no) }));
    const against = (near: Near, asked: string[][]) => asked.map(signs => { const question = picture(words, signs); return shown.map(({ child, absent }) => signs.length ? near(words, question, child, absent) : 0); });
    const asked = diseases.map(papers => askInPlainWords(ontology, shuffle, papers[who] ?? papers[1]!)), score = against(similarity, asked), list = deal(shuffle, n);
    const count = (says: string, mine: number[][], reference = score, bar = 1) => {
      const sum = counts.get(says) ?? { questions: 0, right: 0, wrong: 0, wrongAlone: 0 };
      counts.set(says, sum);
      for (const i of here) if (diseases[i]![who]) add(sum, brings(i, mine[i]!, reference, here, list, bar));
    };
    count(AS_ALWAYS, score);
    for (const [says, signs] of OTHER_WORDS) count(says, against(similarity, diseases.map(papers => papers[who] ? signs(papers[who], another) : [])));
    for (const [says, bar] of OTHER_BARS) count(says, score, score, bar);
    for (const [says, near] of OTHER_RULES) { const own = against(near, asked); count(says, own, own); }
  }
  return [...counts].map(([says, count]) => ({ seed, askers: thirdPaper ? "third papers" : "first and second papers", says, ...shares(count) }));
};

/** The last of so many papers asks. Of the ones before it, `reports` are on the lists, each on one that chance picks, so the lists also grow. */
const grown = (papers: number, reports: number) => {
  const sum: Count = { questions: 0, right: 0, wrong: 0, wrongAlone: 0 }, disease = [...Array(n).keys()], asking = disease.filter(i => diseases[i]!.length >= papers), who = papers - 1;
  for (let more = 1; more < reports; more++) disease.push(...asking);
  for (const seed of SEEDS) {
    const shuffle = dealer(seed), another = dealer(seed + 1), { words } = weigh(ontology, "", diseases.map(([first]) => first!));
    const asked = diseases.map(papers => askInPlainWords(ontology, shuffle, papers[who] ?? papers[1]!)), list = deal(shuffle, n);
    while (list.length < disease.length) list.push(another([...Array(REGISTRIES).keys()])[0]!);
    const shown = disease.map((i, at) => picture(words, diseases[i]![at < n ? 0 : 1 + Math.floor((at - n) / asking.length)]!.yes));
    const score = asked.map(signs => { const question = picture(words, signs); return shown.map(child => signs.length ? similarity(words, question, child) : 0); });
    for (const i of asking) add(sum, brings(i, score[i]!, score, disease, list, 1));
  }
  const { true_pairs_flagged, wrong_per_question, wrong_per_right } = shares(sum);
  return { reports_listed: reports, children: disease.length, questions: asking.length, true_pairs_flagged: round(true_pairs_flagged, 2), wrong_per_question: round(wrong_per_question, 1), wrong_per_right: Math.round(wrong_per_right) };
};

const round = (value: number, digits: number) => +value.toFixed(digits);
const all = [false, true].flatMap(third => SEEDS.flatMap(seed => measure(seed, third))), runs = all.filter(({ says }) => says === AS_ALWAYS);
const main = runs.filter(run => run.askers !== "third papers"), mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
const range = (some: typeof runs) => { const shares = some.map(run => round(run.true_pairs_flagged, 2)); return [Math.min(...shares), Math.max(...shares)] as const; };
const rule = { true_pairs_flagged: range(main), wrong_per_question: round(mean(main.map(run => run.wrong_per_question)), 1), wrong_per_right: Math.round(mean(main.map(run => run.wrong_per_right))) };
const over = (says: string) => {
  const [seen, third] = ["first and second papers", "third papers"].map(askers => all.filter(run => run.says === says && run.askers === askers)) as [typeof runs, typeof runs];
  return { says, true_pairs_flagged: range(seen), third_papers: range(third), wrong_per_question: round(mean(seen.map(run => run.wrong_per_question)), 1), wrong_per_right: Math.round(mean(seen.map(run => run.wrong_per_right))) };
};
const inOtherWords = [OTHER_WORDS[0]![0], AS_ALWAYS, ...OTHER_WORDS.slice(1).map(([says]) => says)].map(over), otherRules = [...OTHER_RULES, ...OTHER_BARS].map(([says]) => over(says));
const growing = [[3, 1], [3, 2], [4, 1], [4, 2], [4, 3]].map(([papers, reports]) => grown(papers!, reports!));

// How often a sign of the question is written down as absent in the other report: of the same disease, and of another one.
const absent = { same: [0, 0], other: [0, 0] }, groups = weigh(ontology, "", diseases.map(papers => papers[1]!)).words;
for (const [first] of diseases) for (const [, second] of diseases) {
  if (!second!.no.length) continue;
  const no = new Set(second!.no), count = first!.dx === second!.dx ? absent.same : absent.other;
  for (const sign of new Set(first!.yes)) { count[1]!++; if ([...groups.groupsOf(sign)].some(group => no.has(group))) count[0]!++; }
}
const absentIn = ([found, of]: number[]) => `${(100 * found! / of!).toFixed(1)}%`;

// The signs in these papers that the ontology has no everyday name for, and the nearest name that a parent could use instead.
const missing = new Map<string, number>(), told = diseases.flatMap(papers => papers.slice(0, 2)).flatMap(paper => [...new Set(paper.yes)]);
for (const sign of told) if (!ontology.entries.get(sign)!.lay.length) missing.set(sign, (missing.get(sign) ?? 0) + 1);
const nameless = [...missing.values()].reduce((a, b) => a + b), most = [...missing].sort(([a, m], [b, k]) => k - m || (a < b ? -1 : 1)).slice(0, 15);
const instead = (sign: string) => ontology.entries.get(askInPlainWords(ontology, one => one, { yes: [sign] } as Case)[0]!)!.lay[0];

const rounded = runs.map(({ says, ...run }) => ({ ...run, true_pairs_flagged: round(run.true_pairs_flagged, 3), wrong_per_question: round(run.wrong_per_question, 3), wrong_per_question_without_match: round(run.wrong_per_question_without_match, 3), wrong_per_right: round(run.wrong_per_right, 1) }));
keep("backend/data/measure.json", `${JSON.stringify({ reference_version: REFERENCE.version, assumed_share_with_a_match: HAVE_A_MATCH, rule, in_other_words: inOtherWords, other_rules: otherRules, growing_lists: growing, runs: rounded }, null, 1)}\n`);

const percent = (share: number) => `${Math.round(100 * share)}%`, fromTo = ([low, high]: readonly [number, number]) => low === high ? percent(low) : `${percent(low)} to ${percent(high)}`;
const row = (one: ReturnType<typeof over>) => `| ${one.says} | ${fromTo(one.true_pairs_flagged)} | ${fromTo(one.third_papers)} | ${one.wrong_per_question.toFixed(1)} | ${one.wrong_per_right} |`;
keep("evidence/matching.md", `# How often the matching rule is right

Written by \`npm run measure\`. Do not edit.

${n} diseases, each described by at least two published case reports, were dealt over ${REGISTRIES} lists.
One report asks, in at most eight plain signs. The other report of the same disease is the true match.
A registry shows a pair to its coordinator only if the child is the closest in that list, and at most one question about another disease comes as close to that child.

| Shuffle | Who asks | Questions | True pairs shown | Wrong pairs per question, all ${REGISTRIES} registries together | Wrong pairs for each right one |
|---|---|---|---|---|---|
${runs.map(run => `| ${run.seed} | ${run.askers} | ${run.questions} | ${percent(run.true_pairs_flagged)} | ${run.wrong_per_question.toFixed(2)} | ${Math.round(run.wrong_per_right)} |`).join("\n")}

- The last column assumes that ${percent(HAVE_A_MATCH)} of the askers have a match in one of the lists. That is an assumption, not a measurement. It is the share of submitted genes that led to a collaboration in [two years of Care4Rare Canada](https://pubmed.ncbi.nlm.nih.gov/34906465/).
- The third papers played no part in choosing this rule.
- About two of three true pairs are missed on the first question. That is why the product never tells a family that nobody matches.
- Most pairs that are shown are wrong. That is why a coordinator decides, and why no family hears about a pair before that.

## Other rules find little more

The same questions and lists, compared in other ways. The bar is the same, unless a row says otherwise.

| Rule | True pairs shown | The same with third papers | Wrong pairs per question | Wrong pairs for each right one |
|---|---|---|---|---|
${[{ ...inOtherWords.find(({ says }) => says === AS_ALWAYS)!, says: "this product's: the rarest group that each sign shares, both directions (Resnik)" }, ...otherRules].map(row).join("\n")}

- The well-known ways to compare signs find about as many. Looking only for the same names finds a third fewer.
- A looser bar shows more true pairs, and many more wrong ones.
- Two rows are better at the same price. In one, a sign that both children have counts one and a half times. We found it after this rule was fixed. The reference questions, the bar of each child and [the blind review](../docs/data.md#the-blind-review) were all made with the rule in the first row, so a better one waits for the next version of the reference.
- In the other one, an absent sign counts for a pair. [It is not used, and this is why](#why-absent-signs-are-not-used).

## What the question says matters more

The same papers ask again in other words. The lists, the rule and the reference questions stay as they are.

| A question holds | True pairs shown | The same with third papers | Wrong pairs per question | Wrong pairs for each right one |
|---|---|---|---|---|
${inOtherWords.map(one => row({ ...one, says: one.says + (one.says === AS_ALWAYS ? ", as above" : "") })).join("\n")}

- An everyday name is one that the Human Phenotype Ontology marks as a layperson's. A medical name is the one that the paper itself uses.
- More true pairs come with more wrong ones. In every row a coordinator decides.
- This is why a parent can print one page for the child's doctor, with room for more exact names.

### Signs without an everyday name

Of the ${told.length.toLocaleString("en")} signs in these reports, ${percent(nameless / told.length)} have no everyday name in the ontology. A parent can then only use a wider one. These are missing most often:

| Medical name | Reports | The nearest everyday name |
|---|---|---|
${most.map(([sign, times]) => `| [${ontology.entries.get(sign)!.name}](https://hpo.jax.org/browse/term/${sign}) | ${times} | ${instead(sign)} |`).join("\n")}

## A question that stays finds more

So far only one other child with the same disease was on the lists. Here the third or fourth paper of a disease asks, and more of the earlier ones are listed. The lists grow longer with them.

| Reports of the same disease on the lists | Children on all lists | Questions | True pairs shown | Wrong pairs per question | Wrong pairs for each right one |
|---|---|---|---|---|---|
${growing.map(one => `| ${one.reports_listed} | ${one.children} | ${one.questions} | ${percent(one.true_pairs_flagged)} | ${one.wrong_per_question.toFixed(1)} | ${one.wrong_per_right} |`).join("\n")}

- A question counts once, whichever of these children is shown. Each row is the mean of three shuffles.
- This is why a registry keeps a sealed question, and compares it again whenever a child joins.

## What a question leaves out

### Why absent signs are not used

It seems natural that a sign which the other child does not have speaks against a pair. In these reports it speaks for one: a sign of the question is written down as absent in ${absentIn(absent.same)} of the cases when the other report is about the same disease, and in ${absentIn(absent.other)} when it is about another one.
The likely reason: authors write down what is missing when other patients with that disease have it. A rule that learned from this would look good here, and be wrong for a parent who says what they do not see.

### Why age and sex are not used

The age at which a disease begins can tell two diseases apart. Our frozen copy of these reports holds no ages, so we could not measure what they would add.
A question holds neither the age nor the sex of a child. Every further fact makes a child easier to recognise, and the signs are what a coordinator needs to begin with.

Sources: Human Phenotype Ontology ${ontology.release}; phenopacket-store 0.1.28. Both are in \`backend/third_party/\`.
`);
console.log(JSON.stringify(rule));
