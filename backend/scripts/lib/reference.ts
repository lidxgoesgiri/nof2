import samples from "../../../sites/samples.json" with { type: "json" };
import directory from "../../../sites/directory.json" with { type: "json" };
import { closest, listed, picture } from "../../src/reference/match.ts";
import { askInPlainWords, barOf, deal, dealer, readOntology, readPapers, readTitles, weigh, REGISTRIES, type Case } from "./cohort.ts";

const SEED = 11, REVIEW_PER_KIND = 10;
/** Everything a body shows. Beside it the ontology also has words for death, pregnancy, severity and inheritance. */
const BODY = "HP:0000118", CHILD_HAS_DIED = ["HP:0001645", "HP:0005716", "HP:0006583"];

export const lines = (rows: readonly unknown[]) => `[\n${rows.map(row => JSON.stringify(row)).join(",\n")}\n]`;
const diagnosis = ({ dx, dxName }: Case) => `${dx} ${dxName}`;

const nameOf = (slug: string, n: number) => `${slug}-${String(n).padStart(3, "0")}`;
/** The row of a child from a published paper, the `n`th on its list. */
export const publishedChild = (slug: string, n: number, paper: { pmid: string; title: string; diagnosis: string }, signs: string[], reference_bar: number, reference_version: string) =>
  ({ id: nameOf(slug, n), source: "published", label: `Child ${n}`, signs, pmid: paper.pmid, paper_title: paper.title, published_diagnosis: paper.diagnosis, home_id: null, home_sample_id: null, arrives_later: false, reference_bar, reference_version });

const all = Object.entries(samples), asked = all.flatMap(([, sample]) => sample.pmid ? [sample.pmid] : []);

/** What every child on a list is measured with: the signs, how rare each is, and the reference questions that set its bar. */
export const readReference = () => {
  const ontology = readOntology(), diseases = readPapers(ontology);

  const shuffle = dealer(SEED), home = deal(shuffle, diseases.length);
  const reference = diseases.map((papers, disease) => ({ disease, signs: askInPlainWords(ontology, shuffle, papers[0]!) }))
    .filter(({ disease }) => !asked.includes(diseases[disease]![0]!.pmid));
  const version = `hp-${ontology.release}+panel-${reference.length}+r1`;

  const plainSigns = [...ontology.entries].filter(([, entry]) => entry.lay.length).map(([id]) => id);
  const { words, terms } = weigh(ontology, version, diseases.map(papers => papers[1]!), [...plainSigns, ...diseases.flat().flatMap(paper => paper.yes)]);
  const questions = reference.map(({ disease, signs }) => ({ disease, picture: picture(words, signs) }));
  /** @param own the child's own disease, if it is among the reference questions: that question does not count */
  const bar = (signs: string[], own?: number) => barOf(words, questions.filter(question => question.disease !== own).map(question => question.picture), picture(words, signs));
  return { ontology, diseases, home, version, plainSigns, words, terms, bar, isSign: (id: string) => words.groupsOf(id).has(BODY) };
};

/** Works out every data file from the frozen sources, without writing any. Returns path and text. */
export const buildReference = (): Record<string, string> => {
  const { ontology, diseases, home, version, plainSigns, words, terms, bar, isSign } = readReference(), titles = readTitles();

  const lists = Array.from({ length: REGISTRIES }, (_, r) => {
    const slug = directory.sites[`reg-${r + 1}` as "reg-1"].slug, rows: { id: string; label: string; signs: string[]; pmid: string | null; [column: string]: unknown; reference_bar: number }[] = [];
    diseases.forEach((papers, disease) => {
      if (home[disease] !== r) return;
      const paper = papers[1]!, title = titles[paper.pmid];
      if (!title) throw new Error(`No title for PMID ${paper.pmid}`);
      rows.push(publishedChild(slug, rows.length + 1, { pmid: paper.pmid, title, diagnosis: diagnosis(paper) }, paper.yes, bar(paper.yes, disease), version));
    });
    for (const [id, sample] of all) if (sample.listed_at === `reg-${r + 1}`) {
      rows.push({ id: nameOf(slug, rows.length + 1), source: "fictional", label: sample.label, signs: sample.signs, pmid: null, paper_title: null, published_diagnosis: null, home_id: sample.home, home_sample_id: id, arrives_later: sample.arrives_later, reference_bar: bar(sample.signs), reference_version: version });
    }
    return rows;
  });

  // The blind review: a third paper asks at Aster. It is not in any list and was not used for any bar.
  const aster = listed(words, lists[0]!.map(({ id, signs, reference_bar }) => ({ id, signs, bar: reference_bar }))), right: object[] = [], wrong: object[] = [], reviewed: Case[] = [];
  for (const papers of diseases) {
    const paper = papers[2], signs = paper ? [...new Set(paper.yes)].slice(0, 12) : [];
    if (!paper || signs.length < 4) continue;
    const found = closest(words, picture(words, signs), aster);
    if (!found?.isCandidate) continue;
    const same = lists[0]!.find(row => row.id === found.child.id)!.pmid === papers[1]!.pmid, kind = same ? right : wrong;
    if (kind.length === REVIEW_PER_KIND) continue;
    kind.push({ pmid: paper.pmid, signs, child_id: found.child.id, same_diagnosis: same });
    reviewed.push(paper);
  }

  const papers = [...diseases.flat().filter(paper => asked.includes(paper.pmid)), ...reviewed].map(paper => {
    if (!titles[paper.pmid]) throw new Error(`No title for PMID ${paper.pmid}`);
    return [paper.pmid, { title: titles[paper.pmid], diagnosis: diagnosis(paper) }];
  });

  return {
    "backend/data/reference.json": `{"version":${JSON.stringify(version)},"children":${words.children},"terms":${lines(terms)}}\n`,
    "backend/data/papers.json": `${JSON.stringify(Object.fromEntries(papers), null, 1)}\n`,
    ...Object.fromEntries(lists.map((rows, r) => [`sites/reg-${r + 1}/children.json`, `${lines(rows)}\n`])),
    "sites/reg-1/review.json": `${lines([...right, ...wrong])}\n`,
    // What a parent can search. The registries compare with the whole reference.
    "agents/page/vocabulary.json": `${lines(plainSigns.filter(id => isSign(id) && !CHILD_HAS_DIED.includes(id)).map(id => { const { name, lay } = ontology.entries.get(id)!; return { id, name, plain: lay }; }))}\n`,
  };
};
