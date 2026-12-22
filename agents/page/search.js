// Finds signs in the public list by the words people use. It runs in the visitor's browser: no phrase leaves the page.

/** @typedef {{ id: string, name: string, plain: string[] }} Entry A sign with its official name and every everyday name. */

const STOP = new Set("a an the of or and in on to is are be with for from by at as that this it its her his she he they their when while who which not no does do has have had very too due".split(" "));
/** Cuts endings off, so that sweating, sweats and sweat meet, and so do droopy and drooping. @param {string} word */
const stem = word => {
  let cut = word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
  const ending = ["ing", "ness", "ity", "ed", "ly", "y", "e"].find(end => cut.length - end.length >= 4 && cut.endsWith(end));
  if (ending) cut = cut.slice(0, -ending.length);
  return cut.length > 4 && cut.at(-1) === cut.at(-2) ? cut.slice(0, -1) : cut;
};
/** @param {string} text */
const wordsOf = text => new Set(text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(word => word && !STOP.has(word)).map(stem));

/** @param {readonly Entry[]} vocabulary */
export const searchIn = vocabulary => {
  const signs = vocabulary.map(({ id, name, plain }) => ({ id, name, plain: plain[0], names: [name, ...plain].map(text => ({ words: wordsOf(text), length: text.length })) }));
  /** The five nearest signs. A name counts as near when it shares many of all the words in it and in the phrase. @param {string} phrase */
  return phrase => {
    const asked = wordsOf(phrase);
    return signs.map(({ names, ...sign }) => {
      let near = 0, length = Infinity;
      for (const name of names) {
        const shared = [...name.words].filter(word => asked.has(word)).length, now = shared / (name.words.size + asked.size - shared);
        if (now > near || (now === near && name.length < length)) [near, length] = [now, name.length];
      }
      return { sign, near, length };
    }).filter(({ near }) => near > 0).sort((a, b) => b.near - a.near || a.length - b.length || (a.sign.id < b.sign.id ? -1 : 1)).slice(0, 5).map(({ sign }) => sign);
  };
};
