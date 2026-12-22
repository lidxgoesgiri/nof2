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

/** What one side accepts for each term, the most wanted first. */
export const TermListsShape = z.strictObject({
  language: listOf(z.enum(TERMS.language), 1, 5), channel: listOf(z.enum(TERMS.channel), 1, 3), companion: listOf(z.enum(TERMS.companion), 1, 3),
  first_share: listOf(z.enum(TERMS.first_share), 1, 3), photos: listOf(z.enum(TERMS.photos), 1, 3), pace: listOf(z.enum(TERMS.pace), 1, 3),
}).openapi("TermLists");
export type TermLists = z.infer<typeof TermListsShape>;
