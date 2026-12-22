// Works out what a coordinator proposes next to two families. These are fixed rules, not a model:
// the agents and the button on the page use the same ones, so both always propose the same thing.

/** @typedef {Record<string, string>} Package One answer to each term. */
/** @typedef {{ proposal?: Package | null, answers?: Record<string, { ok: boolean, rather?: string }>, refused?: string } | null | undefined} HomeAnswer */
/** @typedef {{ ok: boolean, reason?: string, round?: number, package?: Package | null, settled?: boolean, none_left?: string | null, waiting_for?: string[] }} Next */
/** @typedef {Record<string, { ok: boolean, rather: string | null }>} Heard What one home said, term by term. */
/** @typedef {{ package: Package, asker: Heard, listed: Heard }} Round */
/** @typedef {{ options: Record<string, readonly string[]>, package: Package | null, round: number, rounds: Round[], crossed: Record<string, string[]>, rather: Record<string, string[]>, prefer: Record<string, string> }} Talk */

const SIDES = /** @type {const} */ (["asker", "listed"]);
/** The refusals that asking again does not change. Whatever else a home says only means that it has not answered yet. */
const FINAL = new Set(["door-closed", "too-many-proposals", "not-found", "invalid-request"]);

/** @param {Talk["options"]} options What the registry offers for each term, the most wanted first. @returns {Talk} */
export const openTalk = options => ({ options, package: null, round: 0, rounds: [], crossed: {}, rather: {}, prefer: {} });

/**
 * How a talk stands: settled once both homes said yes to this very package, or stuck at a term with nothing left to offer.
 * @param {Talk} talk
 */
export const standing = talk => {
  const last = talk.rounds[talk.round - 1];
  return { settled: Boolean(last) && SIDES.every(side => Object.values(last[side]).every(({ ok }) => ok)), none_left: nextPackage(talk).result.none_left ?? null };
};

/**
 * @param {Talk} before
 * @param {{ asker?: HomeAnswer, listed?: HomeAnswer }} answers What each home said about the last package.
 * @param {Record<string, string>} prefer What the coordinator would like.
 * @returns {{ talk: Talk, result: Next }}
 */
export const nextPackage = (before, answers = {}, prefer = {}) => {
  const talk = { ...before, prefer: { ...before.prefer, ...prefer } }, { options } = talk, terms = Object.keys(options);
  /** @param {string} term */
  const left = term => options[term].filter(option => !talk.crossed[term]?.includes(option));
  /** @param {string} term */
  const best = term => [...talk.rather[term] ?? [], talk.prefer[term], ...options[term]].find(option => left(term).includes(option));
  const nothingLeft = () => terms.find(term => !left(term).length) ?? null;
  const end = (/** @type {{ settled?: boolean, none_left?: string | null, waiting_for?: string[] }} */ more = {}) => ({ talk, result: { ok: true, round: talk.round, package: talk.package, settled: false, none_left: null, waiting_for: [], ...more } });

  if (nothingLeft()) return end({ none_left: nothingLeft() });
  if (!talk.package) {
    talk.package = Object.fromEntries(terms.map(term => [term, best(term)]));
    talk.round = 1;
    return end();
  }
  const proposal = talk.package, final = SIDES.map(side => answers[side]?.refused).find(kind => FINAL.has(kind));
  if (final) return { talk, result: { ok: false, reason: final } };
  const waiting_for = SIDES.filter(side => !answers[side]?.answers || terms.some(term => answers[side].proposal?.[term] !== proposal[term]));
  if (waiting_for.length) return end({ waiting_for });

  // Only the registry's own words are kept. Whatever else another site wrote into its answer ends here.
  const heard = side => Object.fromEntries(terms.map(term => { const { ok, rather } = answers[side].answers[term] ?? {}; return [term, { ok: ok === true, rather: ok !== true && options[term].includes(rather) ? rather : null }]; }));
  const round = { package: proposal, asker: heard("asker"), listed: heard("listed") }, refused = terms.filter(term => SIDES.some(side => !round[side][term].ok));
  talk.rounds = [...talk.rounds.slice(0, talk.round - 1), round];
  if (!refused.length) return end({ settled: true });
  const wished = term => SIDES.map(side => round[side][term].rather).filter(Boolean);
  talk.crossed = { ...talk.crossed, ...Object.fromEntries(refused.map(term => [term, [...talk.crossed[term] ?? [], proposal[term]]])) };
  talk.rather = { ...talk.rather, ...Object.fromEntries(refused.map(term => [term, [...talk.rather[term] ?? [], ...wished(term)]])) };
  if (nothingLeft()) return end({ none_left: nothingLeft() });
  talk.package = { ...proposal, ...Object.fromEntries(refused.map(term => [term, best(term)])) };
  talk.round++;
  return end();
};
