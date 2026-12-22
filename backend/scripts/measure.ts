// Measures how often the matching rule is right and how often it is wrong, and writes the numbers the coordinator is shown.
// Papers ask about papers: two reports of the same disease are a true pair, everything else is a wrong one.
import { writeFileSync } from "node:fs";
import { REFERENCE } from "../src/reference/data.ts";
import { picture, similarity } from "../src/reference/match.ts";
import { askInPlainWords, deal, dealer, readOntology, readPapers, weigh, REGISTRIES } from "./lib/cohort.ts";

/**
 * An assumption, not a measurement: how many askers really have another child in one of the lists.
 * In one published count, 15% of the genes that a programme submitted led to a collaboration (PMID 34906465).
 */
const HAVE_A_MATCH = 0.15;
const ontology = readOntology(), diseases = readPapers(ontology), n = diseases.length;

/**
 * Deals the children over six lists and lets every paper ask in at most eight plain signs.
 * With thirdPaper, the askers are papers that no list and no reference question has seen.
 */
const measure = (seed: number, thirdPaper: boolean) => {
  const shuffle = dealer(seed);
  let questions = 0, right = 0, wrong = 0, wrongAlone = 0;
  for (const who of thirdPaper ? [2] : [0, 1]) {
    const children = diseases.map(papers => papers[thirdPaper ? 0 : 1 - who]!), { words } = weigh(ontology, "", children);
    const asked = diseases.map(papers => picture(words, askInPlainWords(ontology, shuffle, papers[who] ?? papers[1]!)));
    const shown = children.map(child => picture(words, child.yes)), list = deal(shuffle, n);
    const score = asked.map(question => shown.map(child => question.signs.length ? similarity(words, question, child) : 0));
    for (let i = 0; i < n; i++) {
      if (thirdPaper && !diseases[i]![2]) continue;
      questions++;
      for (let j = 0; j < n; j++) {
        const own = score[i]![j]!;
        if (own <= 0) continue;
        let otherQuestions = 0, closer = 0, closerAlone = 0;
        for (let k = 0; k < n; k++) {
          if (k !== i && k !== j && score[k]![j]! >= own) otherQuestions++;
          if (k !== j && list[k] === list[j] && score[i]![k]! >= own) { closer++; if (k !== i) closerAlone++; }
        }
        if (otherQuestions > 1) continue;
        if (i === j) right += +(closer === 0); else { wrong += +(closer === 0); wrongAlone += +(closerAlone === 0); }
      }
    }
  }
  const trueShare = right / questions, wrongEach = wrong / questions, wrongEachAlone = wrongAlone / questions;
  return { seed, askers: thirdPaper ? "third papers" : "first and second papers", questions, true_pairs_flagged: trueShare, wrong_per_question: wrongEach, wrong_per_question_without_match: wrongEachAlone, wrong_per_right: (HAVE_A_MATCH * wrongEach + (1 - HAVE_A_MATCH) * wrongEachAlone) / (HAVE_A_MATCH * trueShare) };
};

const runs = [false, true].flatMap(third => [11, 977, 90001].map(seed => measure(seed, third)));
const main = runs.filter(run => run.askers !== "third papers"), mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
const shares = main.map(run => +run.true_pairs_flagged.toFixed(2)), round = (value: number, digits: number) => +value.toFixed(digits);
const rule = { true_pairs_flagged: [Math.min(...shares), Math.max(...shares)], wrong_per_question: round(mean(main.map(run => run.wrong_per_question)), 1), wrong_per_right: Math.round(mean(main.map(run => run.wrong_per_right))) };

const rounded = runs.map(run => ({ ...run, true_pairs_flagged: round(run.true_pairs_flagged, 3), wrong_per_question: round(run.wrong_per_question, 3), wrong_per_question_without_match: round(run.wrong_per_question_without_match, 3), wrong_per_right: round(run.wrong_per_right, 1) }));
writeFileSync(new URL("../data/measure.json", import.meta.url), `${JSON.stringify({ reference_version: REFERENCE.version, assumed_share_with_a_match: HAVE_A_MATCH, rule, runs: rounded }, null, 1)}\n`);

const percent = (share: number) => `${Math.round(100 * share)}%`;
writeFileSync(new URL("../../evidence/matching.md", import.meta.url), `# How often the matching rule is right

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

Sources: Human Phenotype Ontology ${ontology.release}; phenopacket-store 0.1.28. Both are in \`backend/third_party/\`.
`);
console.log(JSON.stringify(rule));
