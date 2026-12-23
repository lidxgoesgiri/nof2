import { count } from "./parts.js";

/** A registry's rules in short, so that several can be compared. @param {Record<string, any>} facts @param {number} min_signs */
export const factsInWords = ({ keeps_question_days, readers, research_use, shares_outside }, min_signs) => [
  `Needs at least ${min_signs} signs`,
  `Keeps a question for ${keeps_question_days} days`,
  readers.includes("researchers") ? "Read by its coordinators and its researchers" : "Read by its coordinators only",
  { never: "Does no research with it", asks_first: "Asks you before any research", included: "Uses it in its own research" }[/** @type {"never" | "asks_first" | "included"} */ (research_use)],
  shares_outside === "companies" ? "Shares it with companies" : "Shares it with nobody outside",
];

/** What a family reads about one envelope. None of these says whether a child was close: the page never learns that. */
export const STATES = {
  waiting: "did not get it yet. This page keeps trying.",
  sealed: "has it, sealed.",
  refused: "turned it down.",
  taking_back: "was asked to delete it, but did not answer yet. This page keeps trying.",
  taken_back: "deleted it.",
};
/** @type {Record<string, string>} */
export const REFUSALS = {
  "policy-changed": "It changed its rules after you read them. Read them again above. Then you can agree, or leave it.",
  "not-accepted": "It needs more signs than you sent.",
};
/** @type {Record<string, string>} */
export const VERDICTS = { look_closer: "Look closer", not_related: "Not related", cannot_tell: "Cannot tell" };

/** What sets the registries apart, in a few words each: the head of a column, and what one registry has under it. @type {[string, (policy: any) => string][]} */
export const FACTS = [
  ["Needs", ({ min_signs }) => count(min_signs, "sign")],
  ["Keeps it", ({ facts: { keeps_question_days: days } }) => days % 365 ? count(days, "day") : count(days / 365, "year")],
  ["Who reads it", ({ facts }) => facts.readers.includes("researchers") ? "Coordinators and researchers" : "Coordinators only"],
  ["Research", ({ facts }) => ({ included: "Uses it", asks_first: "Asks you first", never: "None" })[/** @type {"included" | "asks_first" | "never"} */ (facts.research_use)]],
  ["Shares it", ({ facts }) => facts.shares_outside === "never" ? "With nobody" : "With companies"],
];
