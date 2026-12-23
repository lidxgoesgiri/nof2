// Which words of a story led to which signs.

/** Where a quote stands. Capitals, extra spaces and the shape of a quotation mark do not matter, as they did not matter when the quote was let through. @param {string} story @param {string} quote */
const spot = (story, quote) => {
  const pattern = quote.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['‘’‚`´]/g, "['‘’‚`´]").replace(/["“”„«»]/g, '["“”„«»]').replace(/\s+/g, "\\s+");
  const found = new RegExp(pattern, "i").exec(story);
  return found && { from: found.index, to: found.index + found[0].length };
};

/**
 * The story in pieces, each with the signs that were read from it. Two quotes may share words.
 * @param {string} story @param {{ id: string, quote: string | null }[]} signs @returns {{ text: string, of: string[] }[]}
 */
export const pieces = (story, signs) => {
  const spots = signs.flatMap(({ id, quote }) => { const at = quote && spot(story, quote); return at ? [{ id, ...at }] : []; });
  const cuts = [...new Set([0, story.length, ...spots.flatMap(({ from, to }) => [from, to])])].sort((a, b) => a - b);
  return cuts.slice(1).map((to, n) => ({ text: story.slice(cuts[n], to), of: spots.filter(one => one.from <= cuts[n] && one.to >= to).map(({ id }) => id) }));
};
