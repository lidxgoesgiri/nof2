import { z } from "@hono/zod-openapi";
import { listOf } from "./shapes.ts";

/** The six things two families settle before their first contact, and every answer a term can have. */
export const TERMS = {
  language: ["en", "es", "fr", "id", "interpreter"],
  channel: ["letters", "voice", "video"],
  companion: ["coordinator_present", "coordinator_on_call", "families_alone"],
  first_share: ["shared_signs", "first_names", "first_names_and_country"],
  photos: ["never", "after_first_contact", "from_the_start"],
  pace: ["no_deadline", "within_a_month", "within_a_week"],
} as const;
export type TermName = keyof typeof TERMS;
/** The six in the one order that tables and proposals spell them. */
export const TERM_NAMES = Object.keys(TERMS) as TermName[];
export const TERM_COLUMNS = TERM_NAMES.join(", ");

/** What one side accepts for each term, the most wanted first. */
export const TermListsShape = z.strictObject({
  language: listOf(z.enum(TERMS.language), 1, 5), channel: listOf(z.enum(TERMS.channel), 1, 3), companion: listOf(z.enum(TERMS.companion), 1, 3),
  first_share: listOf(z.enum(TERMS.first_share), 1, 3), photos: listOf(z.enum(TERMS.photos), 1, 3), pace: listOf(z.enum(TERMS.pace), 1, 3),
}).openapi("TermLists");
export type TermLists = z.infer<typeof TermListsShape>;

/** One package: a single answer to each of the six. */
export const TermsShape = z.strictObject({
  language: z.enum(TERMS.language), channel: z.enum(TERMS.channel), companion: z.enum(TERMS.companion),
  first_share: z.enum(TERMS.first_share), photos: z.enum(TERMS.photos), pace: z.enum(TERMS.pace),
}).openapi("Terms");
export type Terms = z.infer<typeof TermsShape>;

export const AnswersShape = z.record(z.enum(TERM_NAMES), z.object({ ok: z.boolean(), rather: z.string().optional() })).openapi("Answers");

export const termsOf = <Row extends Record<TermName, unknown>>(row: Row) => Object.fromEntries(TERM_NAMES.map(term => [term, row[term]])) as Pick<Row, TermName>;
export const sameTerms = (a: Terms, b: Terms): boolean => TERM_NAMES.every(term => a[term] === b[term]);
/** The terms of a package that are not among what somebody accepts. */
export const notAmong = (lists: TermLists, terms: Terms): TermName[] => TERM_NAMES.filter(term => !(lists[term] as readonly string[]).includes(terms[term]));
