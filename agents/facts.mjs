// What the front page says about this demo, read from the files that prove it while the page is built.
// When a file no longer bears a sentence out, the build stops here: the page never says more than the evidence does.
import { readFileSync } from "node:fs";
import measure from "../backend/data/measure.json" with { type: "json" };
import reference from "../backend/data/reference.json" with { type: "json" };
import leak from "../evidence/leak-online.json" with { type: "json" };
import directory from "../sites/directory.json" with { type: "json" };
import policies from "../sites/policies.js";
import samples from "../sites/samples.json" with { type: "json" };
import { placeOf } from "./page/house.js";
import { nextPackage, openTalk } from "./page/package.js";
import { TERMS } from "./page/terms.js";
import vocabulary from "./page/vocabulary.json" with { type: "json" };
import { FACTS } from "./page/words.js";

export const SOURCES = { directory, policies, samples, measure, leak, matching: readFileSync(new URL("../evidence/matching.md", import.meta.url), "utf8") };

/** The parent's own words for each sign, in the order of the story. A test holds them against what the assistant marks. */
const QUOTES = [
  ["On warm days she goes red and floppy within minutes", "HP:0002046"], ["her skin stays dry when the other children are dripping", "HP:0000966"], ["Her eyelids have always hung low", "HP:0000508"],
  ["her hands shake when she reaches for a cup", "HP:0001337"], ["She walks as if the floor were moving", "HP:0002317"], ["Her voice comes through her nose", "HP:0001611"], ["she is awake until two, and again at four", "HP:0002360"],
];
/** The terms of a first contact as one sentence: what stands before a term, the term, and the sign that ends it. */
const SENTENCE = [["Two families will write", "channel", ","], ["in", "language", "."], ["", "companion", "."], ["They share", "first_share", ""], ["and", "photos", "."], ["Each answers", "pace", "."]];
/** How that sentence says an option. @type {Record<string, string>} */
const SAID = {
  letters: "letters", en: "English", interpreter: "any language, through an interpreter", coordinator_present: "A coordinator joins", first_names: "the parents' first names",
  shared_signs: "only the signs the children share", after_first_contact: "photos after the first contact", never: "no photos", within_a_month: "within a month",
};

/** @param {any} holds @param {string} words @param {string} file */
const must = (holds, words, file) => { if (!holds) throw new Error(`The front page says: ${words} ${file} does not bear that out any more.`); };
/** @param {string} id */
const signOf = id => { const { name, plain } = vocabulary.find(one => one.id === id) ?? { name: "", plain: [] }; must(name, `the name of the sign ${id}.`, "agents/page/vocabulary.json"); return plain[0] ?? name; };

/** The story line by line, around the words that lead to a sign, and the last lines, which lead to none. @param {string} story */
const linesOf = story => {
  const at = QUOTES.map(([quote]) => story.indexOf(quote));
  QUOTES.forEach(([quote], n) => must(at[n] > (at[n - 1] ?? -1), `"${quote}".`, "The story in sites/samples.json"));
  let before = story.slice(0, at[0]);
  const told = QUOTES.map(([quote, id], n) => {
    // Up to the end of the sentence, or a comma right behind the quote. What follows begins the next line.
    const [, after, next] = /^([^]*?\.|,) ([^]*)$/.exec(story.slice(at[n] + quote.length, at[n + 1])) ?? [], line = { before, quote, after: after ?? "", sign: signOf(id) };
    before = next ?? "";
    return line;
  });
  return { told, stays: before };
};

/** What a coordinator sees of the two children. @param {typeof samples} children */
const insideOf = ({ f1: { signs: hers, also_ok }, b1: { signs: theirs, label } }) => {
  const same = hers.filter(id => theirs.includes(id)), left = hers.filter(id => !theirs.includes(id)), near = theirs.filter(id => !hers.includes(id) && also_ok.includes(id));
  must(same.length === 6 && left.length === 1 && near.length === 1, "Six signs are the same. One is close.", "sites/samples.json");
  return {
    label, only: theirs.filter(id => !hers.includes(id) && !near.includes(id)).map(signOf),
    signs: [...same.map(id => ({ asked: signOf(id), listed: signOf(id), relation: "same" })), { asked: signOf(left[0]), listed: signOf(near[0]), relation: "close" }],
  };
};

/** The two packages that the registry's rules lead to, and what each home says to the first. @param {Record<string, string[]>} options @param {typeof samples} children */
const dealOf = (options, { f1, b1 }) => {
  const wishes = /** @type {Record<"asker" | "listed", Record<string, string[]>>} */ ({ asker: f1.contact_terms, listed: b1.contact_terms });
  const says = (/** @type {"asker" | "listed"} */ side, /** @type {Record<string, string>} */ proposal) => ({ proposal, answers: Object.fromEntries(Object.entries(proposal).map(([term, option]) => [term, wishes[side][term].includes(option) ? { ok: true } : { ok: false, rather: wishes[side][term][0] }])) });
  const ask = (/** @type {import("./page/package.js").Talk} */ talk) => nextPackage(talk, { asker: says("asker", talk.package ?? {}), listed: says("listed", talk.package ?? {}) });
  const { talk: opened } = nextPackage(openTalk(options)), { talk: again } = ask(opened), { result } = ask(again), first = opened.package ?? {}, second = again.package ?? {}, [round] = again.rounds;
  must(result.settled, "Both homes say yes.", "The wishes in sites/samples.json");
  const words = (/** @type {string} */ option) => { must(SAID[option], `a sentence that has no words for "${option}".`, "agents/facts.mjs"); return SAID[option]; };
  return SENTENCE.map(([before, term, end]) => {
    const [asker, listed] = [round.asker[term].ok, round.listed[term].ok], { label, options: named } = TERMS[/** @type {"channel"} */ (term)];
    must(asker || listed, "one home at a time turns a term down.", "The wishes in sites/samples.json");
    return { before, end, first: words(first[term]), second: words(second[term]), by: asker && listed ? undefined : asker ? "home-b" : "home-a", label, was: named[/** @type {"letters"} */ (first[term])], now: named[/** @type {"letters"} */ (second[term])] };
  });
};

/** @param {Pick<typeof SOURCES, "measure" | "leak" | "matching">} from */
const numbersOf = ({ measure, leak, matching }) => {
  const [low, high] = measure.rule.true_pairs_flagged.map(share => Math.round(share * 100)), [, diseases, lists] = /^(\d+) diseases, each described by at least two published case reports, were dealt over (\d+) lists\.\r?$/m.exec(matching) ?? [];
  const [real] = leak.checks, control = leak.checks.find(({ control }) => control), added = /with (\d+) ms added/.exec(control?.name ?? "")?.[1];
  must([low, high].every(found => found >= 28 && found <= 40), "About two of three real pairs are missed on the first question.", "backend/data/measure.json");
  const [least, most] = (measure.in_other_words.find(({ says }) => says === "at most 8 medical names")?.true_pairs_flagged ?? [0, 0]).map(share => Math.round(share * 100));
  must(least > high, "With names as exact as in a doctor's report it is more.", "backend/data/measure.json");
  const [one, two] = measure.growing_lists, grown = [one, two].map(({ true_pairs_flagged }) => Math.round(true_pairs_flagged * 100));
  must(one.reports_listed === 1 && two.reports_listed === 2 && one.questions === two.questions && grown[1] > grown[0], "With a second child with the same disease on the lists, the same questions found more.", "backend/data/measure.json");
  must(diseases && lists === "6", "each with at least two published case reports, dealt over six lists.", "evidence/matching.md");
  must(/^the six registries on the internet/.test(leak.where), "questions to the six live registries.", "evidence/leak-online.json");
  must(!real.leak && !real.differences.length, "The words were the same, and we measured no difference in time.", "evidence/leak-online.json");
  must(added && control?.leak, "A delay that we added on purpose was found.", "evidence/leak-online.json");
  return { low, high, exact: [least, most], grown, wrong: measure.rule.wrong_per_right, share: Math.round(measure.assumed_share_with_a_match * 100), diseases: Number(diseases), asked: real.requests, added: Number(added) };
};

/** @param {typeof SOURCES & { directory: { source?: string | null } }} [sources] */
export const factsOf = ({ directory, policies, samples, ...evidence } = SOURCES) => {
  // The scenes are drawn for six. A registry that somebody adds shows up in the demo itself.
  const six = Object.entries(directory.sites).filter(([, { kind }]) => kind === "registry").slice(0, 6), [, keeps] = FACTS.find(([head]) => head === "Keeps it") ?? [], at = samples.b1.listed_at, rules = /** @type {Record<string, any>} */ (policies);
  must(six.length === 6 && six.some(([id]) => id === at), "Six registries.", "sites/directory.json");
  return {
    ...linesOf(samples.f1.story), registries: six.map(([id, { name }]) => ({ name, place: placeOf(name), keeps: keeps?.(rules[id]) ?? "", listed: id === at })), inside: insideOf(samples), deal: dealOf(rules[at].contact_options, samples), numbers: numbersOf(evidence),
    release: reference.version.slice(3, 13), source: directory.source ?? null,
  };
};
/** @typedef {ReturnType<typeof factsOf>} Facts */
