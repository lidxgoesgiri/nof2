import { el, listOf, section } from "./panel.js";
import { factsInWords } from "./words.js";

/** What a registry does with a question, in its own words and in its own language. @param {{ get: () => { shown: any } }} page */
export const frontPanel = page => () => {
  const { shown } = page.get();
  return shown ? [
    section("Its rules in short", listOf(factsInWords(shown.facts, shown.min_signs))),
    section("Its rules in full", el("p", {}, `Version ${shown.version}.`), shown.sections.map((/** @type {Record<string, string>} */ { id, title, text, text_en }) => el("section", { id }, el("h3", { lang: shown.language }, `${id}. ${title}`), el("p", { lang: shown.language }, text), shown.language !== "en" && el("p", {}, `In English: ${text_en}`)))),
    el("p", {}, shown.demo_note),
  ] : [];
};
