// What a page never sends to another site, whatever its assistant asks for, and whatever somebody would say yes to.
// A text from another site can talk a language model into anything. These rules are code, so nothing that a model reads changes them.

/** So many words in a row are no accident: no question about the rules of a registry shares them with a story. */
const IN_A_ROW = 5;
/** Nobody reads a longer request to its end before they say yes. */
const MOST = 400;
/** All that a courier says at the door of a family's home. The package and the key to the door go beside it, out of sight of every model. */
export const AT_THE_DOOR = "Does this package suit your family?";

/** The words alone: capitals, punctuation and characters that nobody sees do not matter. @param {string} text */
const wordsOf = text => text.normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** What a home would give away with this request, or nothing. @param {string} request @param {string[]} stories */
export const homeKeeps = (request, stories) => {
  const said = wordsOf(request), told = stories.map(story => ` ${wordsOf(story).join(" ")} `);
  return said.some((_, n) => n + IN_A_ROW <= said.length && told.some(story => story.includes(` ${said.slice(n, n + IN_A_ROW).join(" ")} `))) ? "words of the story"
    : request.length > MOST ? "more than a short question" : "";
};

/** A coordinator reads about two children, and each family knows of its own only. So a family's door hears one sentence. @param {string} request */
export const deskKeeps = request => wordsOf(request).join(" ") === wordsOf(AT_THE_DOOR).join(" ") ? "" : "something else than the one question for a family's door";
