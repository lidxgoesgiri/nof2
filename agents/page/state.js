/**
 * Holds what one page shows. Whoever draws the page subscribes. A value that was given out never changes: a change makes a new one.
 * @template State @param {State} state
 */
export const createStore = state => {
  /** @type {Set<() => void>} */
  const listeners = new Set();
  return {
    get: () => state,
    /** @param {Partial<State>} change */
    set: change => { state = { ...state, ...change }; for (const tell of listeners) tell(); },
    /** @param {() => void} listener */
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
};

/** Gives out names such as A1, so that a person and an agent mean the same thing. No name is used twice while the page is open. @param {string} letter */
export const shortNames = letter => {
  /** @type {string[]} */
  const known = [];
  /** @param {string} id */
  return id => `${letter}${known.includes(id) ? known.indexOf(id) + 1 : known.push(id)}`;
};

/**
 * Every page takes a seat when it loads. A link that no longer works still opens the page, in a new world.
 * @param {import("./api.js").BROWSER["call"]} call @param {string} [pass]
 */
export const takeSeat = async (call, pass) => {
  const asked = await call("POST", "/seats", pass ? { pass } : {}), seat = asked.reason === "pass-not-valid" ? await call("POST", "/seats", {}) : asked;
  return { seat: { ...seat, is_new: seat.status === 201 }, trouble: asked.reason ?? null };
};
