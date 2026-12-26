// Turns the frozen sources in third_party/ into children, lists and reference questions.
// The order of every step decides which child lands where, so none of it may change.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { vocabulary, type Term, type Vocabulary } from "../../src/reference/hpo.ts";
import { picture, similarity, type Picture } from "../../src/reference/match.ts";

const SOURCES = {
  "hp.obo": "af1b95a96840e915d9560005d736443c106d3fc6274f1e88b4536e8089ea53b4",
  "cases/cases.json": "44528f21738ecc4e3f3752cb94c5a6501ad546225274e9eeca22fc583efbe16c",
  "cases/titles.json": "1a54fdde53bed27a4a9b5d696aa2a512fc50854c78ec375e265e12f8108f09c7",
};
const readSource = (name: keyof typeof SOURCES): string => {
  const bytes = readFileSync(new URL(`../../third_party/${name}`, import.meta.url)), found = createHash("sha256").update(bytes).digest("hex");
  if (found !== SOURCES[name]) throw new Error(`third_party/${name} is not the frozen file: ${found}`);
  return bytes.toString("utf8");
};

export type Entry = { name: string; parents: string[]; lay: string[] };
export type Case = { pmid: string; dx: string; dxName: string; yes: string[]; no: string[] };

export const readOntology = () => {
  const entries = new Map<string, Entry>(), renamed = new Map<string, string>(), text = readSource("hp.obo");
  for (const block of text.split("\n[Term]\n").slice(1)) {
    const id = block.match(/^id: (HP:\d+)/m)?.[1];
    if (!id || /^is_obsolete: true/m.test(block)) continue;
    entries.set(id, { name: block.match(/^name: (.*)$/m)![1]!, parents: [...block.matchAll(/^is_a: (HP:\d+)/gm)].map(m => m[1]!), lay: [...block.matchAll(/^synonym: "([^"]+)" \w+ layperson/gm)].map(m => m[1]!) });
    for (const old of block.matchAll(/^alt_id: (HP:\d+)/gm)) renamed.set(old[1]!, id);
  }
  return { entries, renamed, release: text.match(/^data-version: hp\/releases\/(\S+)$/m)![1]! };
};
export type Ontology = ReturnType<typeof readOntology>;

/** One group per disease, in the order the diseases first appear: first paper, second paper, and a third where there is one. */
export const readPapers = ({ entries, renamed }: Ontology): Case[][] => {
  const known = (id: string) => entries.has(id) ? id : renamed.get(id), byDisease = new Map<string, Case[]>();
  for (const found of JSON.parse(readSource("cases/cases.json")) as (Case & { dx?: string })[]) {
    const yes = found.yes.map(known).filter(id => id !== undefined);
    if (!found.dx || yes.length < 3) continue;
    const papers = byDisease.get(found.dx) ?? byDisease.set(found.dx, []).get(found.dx)!;
    if (!papers.some(paper => paper.pmid === found.pmid)) papers.push({ ...found, yes, no: found.no.map(known).filter(id => id !== undefined) });
  }
  return [...byDisease.values()].filter(papers => papers.length >= 2);
};

export const readTitles = (): Record<string, string> => JSON.parse(readSource("cases/titles.json"));

/** The same numbers on every computer. The product passes 2^53, and that rounding is part of the sequence. */
export const dealer = (seed: number) => {
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  return <T>(items: T[]): T[] => {
    for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [items[i], items[j]] = [items[j]!, items[i]!]; }
    return items;
  };
};

export const REGISTRIES = 6;
/** Which registry holds each disease: 0 to 5, by disease. */
export const deal = (shuffle: ReturnType<typeof dealer>, diseases: number): number[] => {
  const home = Array<number>(diseases);
  shuffle([...Array(diseases).keys()]).forEach((disease, i) => { home[disease] = i % REGISTRIES; });
  return home;
};

/** A paper as a parent would tell it: each sign, or the nearest wider sign that has a plain name, at most eight unless it says otherwise. */
export const askInPlainWords = ({ entries }: Ontology, shuffle: ReturnType<typeof dealer>, { yes }: Case, most = 8): string[] => {
  const plain = (id: string): string | undefined => {
    for (let level = [id]; level.length; level = level.flatMap(at => entries.get(at)!.parents)) { const found = level.find(at => entries.get(at)!.lay.length); if (found) return found; }
    return undefined;
  };
  return shuffle([...new Set(yes.map(plain).filter(id => id !== undefined))]).slice(0, most);
};

/** Counts every sign and its groups among the given children, and keeps the terms that are asked for. */
export const weigh = ({ entries }: Ontology, version: string, children: Case[], keep: Iterable<string> = entries.keys()): { words: Vocabulary; terms: Term[] } => {
  const plainTerm = (id: string, df: number): Term => { const { name, parents, lay } = entries.get(id)!; return { id, name, plain: lay[0] ?? null, parents, df }; };
  const unweighed = vocabulary(version, children.length, [...entries.keys()].map(id => plainTerm(id, 0))), df = new Map<string, number>();
  for (const child of children) for (const group of picture(unweighed, child.yes).groups) df.set(group, (df.get(group) ?? 0) + 1);
  const terms = [...new Set([...keep].flatMap(id => [...unweighed.groupsOf(id)]))].sort().map(id => plainTerm(id, df.get(id) ?? 0));
  return { words: vocabulary(version, children.length, terms), terms };
};

/** The second highest score among reference questions that belong to other diseases. */
export const barOf = (words: Vocabulary, questions: Iterable<Picture>, child: Picture): number => {
  let first = 0, second = 0;
  for (const question of questions) {
    const score = similarity(words, question, child);
    if (score > first) { second = first; first = score; } else if (score > second) second = score;
  }
  return second;
};
