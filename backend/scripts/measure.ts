// Measures how often the matching rule is right and how often it is wrong, and writes the numbers the coordinator is shown.
// Papers ask about papers: two reports of the same disease are a true pair, everything else is a wrong one. With --check it only compares.
import { REFERENCE } from "../src/reference/data.ts";
import { picture, similarity } from "../src/reference/match.ts";
import { askInPlainWords, deal, dealer, readOntology, readPapers, weigh, REGISTRIES, type Case } from "./lib/cohort.ts";
import { keep } from "./lib/keep.ts";

/**
 * An assumption, not a measurement: how many askers really have another child in one of the lists.
 * In one published count, 15% of the genes that a programme submitted led to a collaboration (PMID 34906465).
 */
const HAVE_A_MATCH = 0.15;
const ontology = readOntology(), diseases = readPapers(ontology), n = diseases.length;

/** What else a question could say about a child. A paper's own names are the medical ones, often narrower than any everyday name. */
type Says = (paper: Case, shuffle: ReturnType<typeof dealer>) => string[];
const everyday = (most: number): Says => (paper, shuffle) => askInPlainWords(ontology, shuffle, paper, most), medical = (most: number): Says => ({ yes }, shuffle) => shuffle([...new Set(yes)]).slice(0, most);
const AS_ALWAYS = "at most 8 everyday names", OTHERS: [string, Says][] = [["at most 4 everyday names", everyday(4)], ["at most 12 everyday names", everyday(12)], ["at most 8 medical names", medical(8)], ["at most 12 medical names", medical(12)]];

/**
 * Deals the children over six lists and lets every paper ask in at most eight plain signs.
 * With thirdPaper, the askers are papers that no list and no reference question has seen.
 * The same papers then ask in other words. The reference questions, which every child is measured with, stay as they are.
 */
const measure = (seed: number, thirdPaper: boolean) => {
  const shuffle = dealer(seed), another = dealer(seed + 1), askers = thirdPaper ? "third papers" : "first and second papers";
  const counts = [AS_ALWAYS, ...OTHERS.map(([says]) => says)].map(says => ({ seed, askers, says, questions: 0, right: 0, wrong: 0, wrongAlone: 0 }));
  for (const who of thirdPaper ? [2] : [0, 1]) {
    const children = diseases.map(papers => papers[thirdPaper ? 0 : 1 - who]!), { words } = weigh(ontology, "", children);
    const shown = children.map(child => picture(words, child.yes)), against = (signs: string[]) => { const question = picture(words, signs); return shown.map(child => signs.length ? similarity(words, question, child) : 0); };
    const score = diseases.map(papers => against(askInPlainWords(ontology, shuffle, papers[who] ?? papers[1]!))), list = deal(shuffle, n);
    for (const [at, count] of counts.entries()) {
      const mine = at ? diseases.map(papers => papers[who] ? against(OTHERS[at - 1]![1](papers[who], another)) : []) : score;
      for (let i = 0; i < n; i++) {
        if (!diseases[i]![who]) continue;
        count.questions++;
        for (let j = 0; j < n; j++) {
          const own = mine[i]![j]!;
          if (own <= 0) continue;
          let otherQuestions = 0, closer = 0, closerAlone = 0;
          for (let k = 0; k < n && otherQuestions < 2; k++) if (k !== i && k !== j && score[k]![j]! >= own) otherQuestions++;
          if (otherQuestions > 1) continue;
          for (let k = 0; k < n; k++) if (k !== j && list[k] === list[j] && mine[i]![k]! >= own) { closer++; if (k !== i) closerAlone++; }
          if (i === j) count.right += +(closer === 0); else { count.wrong += +(closer === 0); count.wrongAlone += +(closerAlone === 0); }
        }
      }
    }
  }
  return counts.map(({ questions, right, wrong, wrongAlone, ...run }) => {
    const trueShare = right / questions, wrongEach = wrong / questions, wrongEachAlone = wrongAlone / questions;
    return { ...run, questions, true_pairs_flagged: trueShare, wrong_per_question: wrongEach, wrong_per_question_without_match: wrongEachAlone, wrong_per_right: (HAVE_A_MATCH * wrongEach + (1 - HAVE_A_MATCH) * wrongEachAlone) / (HAVE_A_MATCH * trueShare) };
  });
};

const all = [false, true].flatMap(third => [11, 977, 90001].flatMap(seed => measure(seed, third))), runs = all.filter(({ says }) => says === AS_ALWAYS);
const main = runs.filter(run => run.askers !== "third papers"), mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
const round = (value: number, digits: number) => +value.toFixed(digits), range = (some: typeof runs) => { const shares = some.map(run => round(run.true_pairs_flagged, 2)); return [Math.min(...shares), Math.max(...shares)] as const; };
const rule = { true_pairs_flagged: range(main), wrong_per_question: round(mean(main.map(run => run.wrong_per_question)), 1), wrong_per_right: Math.round(mean(main.map(run => run.wrong_per_right))) };
const inOtherWords = [OTHERS[0]![0], AS_ALWAYS, ...OTHERS.slice(1).map(([says]) => says)].map(says => {
  const [seen, third] = ["first and second papers", "third papers"].map(askers => all.filter(run => run.says === says && run.askers === askers)) as [typeof runs, typeof runs];
  return { says, true_pairs_flagged: range(seen), third_papers: range(third), wrong_per_question: round(mean(seen.map(run => run.wrong_per_question)), 1), wrong_per_right: Math.round(mean(seen.map(run => run.wrong_per_right))) };
});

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
keep("backend/data/measure.json", `${JSON.stringify({ reference_version: REFERENCE.version, assumed_share_with_a_match: HAVE_A_MATCH, rule, in_other_words: inOtherWords, runs: rounded }, null, 1)}\n`);

const percent = (share: number) => `${Math.round(100 * share)}%`, fromTo = ([low, high]: readonly [number, number]) => `${percent(low)} to ${percent(high)}`;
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

## What the question says matters more than the rule

The same papers ask again in other words. The lists, the rule and the reference questions stay as they are.

| A question holds | True pairs shown | The same with third papers | Wrong pairs per question | Wrong pairs for each right one |
|---|---|---|---|---|
${inOtherWords.map(row => `| ${row.says}${row.says === AS_ALWAYS ? ", as above" : ""} | ${fromTo(row.true_pairs_flagged)} | ${fromTo(row.third_papers)} | ${row.wrong_per_question.toFixed(1)} | ${row.wrong_per_right} |`).join("\n")}

- An everyday name is one that the Human Phenotype Ontology marks as a layperson's. A medical name is the one that the paper itself uses.
- More true pairs come with more wrong ones. In every row a coordinator decides.
- This is why a parent can print one page for the child's doctor, with room for more exact names.

### Signs without an everyday name

Of the ${told.length.toLocaleString("en")} signs in these reports, ${percent(nameless / told.length)} have no everyday name in the ontology. A parent can then only use a wider one. These are missing most often:

| Medical name | Reports | The nearest everyday name |
|---|---|---|
${most.map(([sign, times]) => `| [${ontology.entries.get(sign)!.name}](https://hpo.jax.org/browse/term/${sign}) | ${times} | ${instead(sign)} |`).join("\n")}

### Why absent signs are not used

It seems natural that a sign which the other child does not have speaks against a pair. In these reports it speaks for one: a sign of the question is written down as absent in ${absentIn(absent.same)} of the cases when the other report is about the same disease, and in ${absentIn(absent.other)} when it is about another one.
The likely reason: authors write down what is missing when other patients with that disease have it. A rule that learned from this would look good here, and be wrong for a parent who says what they do not see.

Sources: Human Phenotype Ontology ${ontology.release}; phenopacket-store 0.1.28. Both are in \`backend/third_party/\`.
`);
console.log(JSON.stringify(rule));
