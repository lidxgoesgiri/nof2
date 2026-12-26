// The script of this demo: every child who can ask has one desk where its story goes on, if exactly these signs were sent there.
// A real family's page could never know that. This one did not learn it from a registry either: it stands here, and a test holds it against the data.

/** By child: the desk, and how many signs belong to the story. They are the first ones on the child's list. @type {Record<string, { desk: string, signs: number }>} */
export const GUIDE = { f1: { desk: "reg-4", signs: 7 }, f2: { desk: "reg-5", signs: 7 }, p1: { desk: "reg-6", signs: 9 }, p2: { desk: "reg-3", signs: 6 }, p3: { desk: "reg-2", signs: 8 } };

/** The questions whose desk somebody went to from this tab. A desk is another site and tells this one nothing, so the tab remembers it. */
const WENT = "nof2-went";
/** @returns {string[]} */
export const went = () => { try { return JSON.parse(sessionStorage.getItem(WENT) ?? "[]"); } catch { return []; } };
/** @param {string} id */
export const goes = id => { try { sessionStorage.setItem(WENT, JSON.stringify([...went(), id])); } catch {} };

/**
 * Whether a question `follows` the script, and whether it still `waits` to reach the desk.
 * @param {Pick<import("./home.js").Ask, "sample_id" | "signs" | "envelopes">} ask @param {import("./home.js").Sample} child
 */
export const guideFor = ({ sample_id, signs, envelopes }, child) => {
  const { desk, signs: many } = GUIDE[sample_id], there = envelopes.find(({ registry_id }) => registry_id === desk);
  return { desk, signs: many, follows: Boolean(there) && signs.length === many && child.signs.slice(0, many).every(({ id }) => signs.includes(id)), waits: Boolean(there) && there?.state !== "sealed" };
};
