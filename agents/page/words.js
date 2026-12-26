import { html } from "./html.js";
import { count } from "./parts.js";

/** What a family reads about one envelope: a word on it, the icon beside that word, and a sentence. Before a letter none of these says whether a child was close: the page never learns that. @type {Record<"waiting" | "sealed" | "letter_came" | "refused" | "taking_back" | "taken_back", [string, "" | "clock" | "alert" | "undo", (name: string) => string]>} */
export const STATES = {
  waiting: ["On its way", "clock", name => `${name} did not get it yet. This page keeps trying.`],
  sealed: ["Received", "", name => `${name} has it, sealed.`],
  letter_came: ["Wrote to you", "", name => `${name} wrote to you. The letter is under Letters.`],
  refused: ["Turned down", "alert", name => `${name} turned it down.`],
  taking_back: ["Being deleted", "undo", name => `${name} was asked to delete it, but did not answer yet. This page keeps trying.`],
  taken_back: ["Deleted", "", name => `${name} deleted it.`],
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

/** The day and the hour, where there is little room. @type {Intl.DateTimeFormatOptions} */
export const SHORT = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
/** A moment, by the clock of whoever reads it. @param {string} iso @param {Intl.DateTimeFormatOptions} [as] */
export const when = (iso, as = { dateStyle: "long", timeStyle: "short" }) => html`<time datetime="${iso}">${new Date(iso).toLocaleString("en-GB", as)}</time>`;
