/** The six things two families settle before their first contact, in the words a person reads. */
export const TERMS = {
  language: { label: "Language", options: { en: "English", es: "Spanish", fr: "French", id: "Indonesian", interpreter: "Any, through an interpreter" } },
  channel: { label: "How", options: { letters: "Letters", voice: "Voice call", video: "Video call" } },
  companion: { label: "Who is with them", options: { coordinator_present: "A coordinator joins", coordinator_on_call: "A coordinator can be called", families_alone: "The families alone" } },
  first_share: { label: "What they tell first", options: { shared_signs: "Only the signs the children share", first_names: "Parents' first names too", first_names_and_country: "Parents' first names and country too" } },
  photos: { label: "Photos", options: { never: "No photos", after_first_contact: "After the first contact", from_the_start: "From the start" } },
  pace: { label: "When to answer", options: { no_deadline: "No deadline", within_a_month: "Within a month", within_a_week: "Within a week" } },
};
/** What was settled for each term, or everything that would suit, as a person reads it. @param {Record<string, string | string[]>} chosen @returns {[label: string, words: string][]} */
export const inWords = chosen => Object.entries(TERMS).map(([term, { label, options }]) => [label, [chosen[term]].flat().map(value => /** @type {Record<string, string>} */ (options)[value]).join("; ")]);
