// Counts how many signs are found in what parents say, by the page's search alone and by language models: npm run words
// The texts and their answers are in texts.json. README.md says where they come from, and how to try another reader on them.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { searchIn } from "../../agents/page/search.js";
import vocabulary from "../../agents/page/vocabulary.json" with { type: "json" };
import reference from "../../backend/data/reference.json" with { type: "json" };
import { keep } from "../../backend/scripts/lib/keep.ts";
import texts from "./texts.json" with { type: "json" };

export const LANGUAGES = { en: "English", id: "Indonesian", es: "Spanish", fr: "French" };
export type Language = keyof typeof LANGUAGES;
/** A sign that somebody marked, with the words of the text it was read from. */
export type Mark = { id: string, quote: string };
/** What one model marked in each text, in the order of texts.json. */
export type Run = { model: string, date: string, commit: string, marks: Record<Language, Mark[][]> };

const ALL = Object.keys(LANGUAGES) as Language[], NAMES = new Map(reference.terms.map(({ id, name }) => [id, name])), ABOVE = new Map(reference.terms.map(({ id, parents }) => [id, parents]));
/** Every text: its sentences, each with the sign it tells, if any, and the one sign that it says the child does not have. */
export const TEXTS = ALL.flatMap(language => texts.map(({ child, of, ...told }, n) => ({
  child, language, n, sentences: told[language].map((text, at) => ({ text, sign: of[at]!.startsWith("HP:") ? of[at]! : undefined })),
  signs: of.filter(id => id.startsWith("HP:")), not: of.find(id => id.startsWith("not "))!.slice("not ".length),
})));
const textsIn = (language: Language) => TEXTS.filter(one => one.language === language);

/** The same sign, or one directly above or below the other in the Human Phenotype Ontology. */
const near = (a: string, b: string) => a === b || !!ABOVE.get(a)?.includes(b) || !!ABOVE.get(b)?.includes(a);
/** What became of one text: how many of its signs were found, and how many of them exactly, whether the sign that the child does not have was marked, and what else. */
export const count = ({ signs, not }: { signs: string[], not: string }, marks: Mark[]) => {
  const ids = [...new Set(marks.map(({ id }) => id))], wrong = ids.filter(id => !signs.some(sign => near(id, sign)));
  return { found: signs.filter(sign => ids.some(id => near(id, sign))).length, exact: signs.filter(sign => ids.includes(sign)).length, denied: +wrong.some(id => near(id, not)), others: wrong.filter(id => !near(id, not)) };
};

const search = searchIn(vocabulary), offered = new Map<string, string[]>();
/** The signs that the search offers for these words, at most five. */
export const asTold = (text: string): string[] => offered.get(text) ?? offered.set(text, search(text).map(({ id }) => id)).get(text)!;
/** Everything it offers for any one to five words in a row. */
export const inPieces = (text: string): string[] => {
  const words = text.split(/\s+/), reaches = words.map(word => asTold(word).length > 0), found = new Set<string>();
  for (let from = 0; from < words.length; from++) for (let to = from + 1; to <= Math.min(from + 5, words.length); to++) if (reaches.slice(from, to).includes(true)) for (const id of asTold(words.slice(from, to).join(" "))) found.add(id);
  return [...found];
};
/** One row for a language: how many of its sentences bring up their own sign, both ways, and how many names somebody has to look through in the second one. */
const alone = (language: Language) => {
  const told = textsIn(language).flatMap(({ sentences }) => sentences).filter(({ sign }) => sign), reach = (offers: typeof asTold) => told.filter(({ text, sign }) => offers(text).some(id => near(id, sign!))).length;
  return `| ${LANGUAGES[language]} | ${reach(asTold)} of ${told.length} | ${reach(inPieces)} of ${told.length} | ${Math.round(told.reduce((all, { text }) => all + inPieces(text).length, 0) / told.length)} |`;
};

/** The part of the report about language models. */
export const report = (runs: Run[]): string => !runs.length ? "No model has read these texts yet." : [
  ["| Model | Language | Signs found | Exactly this sign | Marked, though the child does not have it | Other marks |", "|---|---|---|---|---|---|", ...runs.flatMap(({ model, marks }) => ALL.map(language => {
    const told = textsIn(language), of = told.map(text => count(text, marks[language][text.n]!)), sum = (what: "found" | "exact" | "denied") => of.reduce((all, one) => all + one[what], 0);
    return `| ${model} | ${LANGUAGES[language]} | ${sum("found")} of ${told.flatMap(({ signs }) => signs).length} | ${sum("exact")} | ${sum("denied")} of ${told.length} | ${of.flatMap(({ others }) => others).length} |`;
  }))].join("\n"),
  ...runs.flatMap(({ model, date, commit, marks }) => {
    const each = TEXTS.map(text => ({ ...text, where: `${text.child}, in ${LANGUAGES[text.language]}`, marks: marks[text.language][text.n]! })), empty = each.filter(({ marks }) => !marks.length).map(({ where }) => where);
    const others = each.flatMap(text => count(text, text.marks).others.map(id => `- ${text.where}: ${NAMES.get(id) ?? "a sign that is not in the list"} (${id}), from “${text.marks.find(mark => mark.id === id)!.quote}”`));
    return [`${model} read them on ${date}, at commit ${commit}.${empty.length ? ` It marked nothing in these texts: ${empty.join("; ")}.` : ""}${others.length ? " Its other marks:" : ""}`, ...others.length ? [others.join("\n")] : []];
  }),
].join("\n\n");

/** Writes evidence/parents-words.md, from the search and from what the models in evidence/parents-words marked. */
export const keepReport = (): void => {
  const folder = new URL("../../evidence/parents-words/", import.meta.url), runs: Run[] = existsSync(folder) ? readdirSync(folder).sort().map(file => JSON.parse(readFileSync(new URL(file, folder), "utf8"))) : [];
  keep("evidence/parents-words.md", `${[
    "# How many signs are found in what parents say", "Written by `npm run words`. Do not edit.",
    "Eight made-up children, each told in four languages. A text tells five signs in everyday words, one sentence for each. One more sentence is about a sign that the child does not have, and one says nothing about any sign. [Where the texts come from](../tools/parents-words/README.md).",
    "A sign counts as found when it is the same one, or the one directly above or below it in the Human Phenotype Ontology.",
    "## With the search alone", `This is the search that the assistant uses on a family's page. It knows the official and the everyday English names of ${vocabulary.length.toLocaleString("en-US")} signs.`,
    ["| Language | Each sentence typed as it is | Every piece of it tried | Names to look through then, for one sentence |", "|---|---|---|---|", ...ALL.map(alone)].join("\n"),
    ["- **Typed as it is:** the sign is among the five that the search offers for the whole sentence.", "- **Every piece of it tried:** the sign is among those that it offers for any one to five words in a row. Nobody types all of them and then knows the right name when it comes by, so this is the most that a search can do."].join("\n"),
    "## With a language model", report(runs),
  ].join("\n\n")}\n`);
};
if (process.argv[1] === fileURLToPath(import.meta.url)) keepReport();
