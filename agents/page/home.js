import { BROWSER, no } from "./api.js";
import { searchIn } from "./search.js";
import { createStore, shortNames, takeSeat } from "./state.js";

/** @typedef {{ id: string, name: string, plain: string }} Sign */
/** @typedef {{ source: "fictional" | "published", label: string, pmid: string | null, story: string | null, can_ask: boolean, signs: Sign[] }} Sample */
/** @typedef {{ id: string, name: string, origin: string, agent: string, reachable: boolean, policy: { version: string, language: string, min_signs: number, facts: Record<string, any> } | null }} Registry */
/** @typedef {{ registry_id: string, state: "waiting" | "sealed" | "refused" | "taking_back" | "taken_back", refusal: string | null, policy_version: string }} Envelope */
/** @typedef {{ id: string, name: string, sample_id: string, signs: string[], created_at: string, taken_back_at: string | null, envelopes: Envelope[] }} Ask */
/** @typedef {Record<string, string[]>} Wishes */

/**
 * What a family's page shows and does. The buttons and the agents both work through this, so neither can do more than the other.
 * Nothing goes to a registry but what `ask` sends.
 */
export const createHome = ({ call, file } = BROWSER) => {
  const store = createStore({
    trouble: /** @type {string | null} */ (null), seat: /** @type {import("./api.js").Answer & { is_new: boolean }} */ ({ ok: false, is_new: false }),
    samples: /** @type {Record<string, Sample>} */ ({}), sample: "",
    marks: /** @type {Record<string, Record<string, { quote?: string, ticked?: boolean }>>} */ ({}),
    registries: /** @type {Registry[]} */ ([]), chosen: /** @type {string[]} */ ([]),
    asks: /** @type {Ask[]} */ ([]), seen: /** @type {Record<string, { registry_id: string, answer: string, row: any }[]>} */ ({}),
    terms: /** @type {Record<string, { kept: Wishes, draft: Wishes | null }>} */ ({}), letters: /** @type {any[]} */ ([]),
  }), { get, set } = store, nameOf = shortNames("A");
  /** The question that is being sent. Until its answer is seen it keeps its number, so a lost answer never makes two questions out of one. @type {{ id: string, text: string } | undefined} */
  let attempt;
  /** @type {Promise<{ search: (phrase: string) => Sign[], ids: Set<string> }> | undefined} */
  let list;

  /** The signs that may be ticked for this child, each with the words of the story it was read from. */
  const signs = () => {
    const { samples, sample, marks } = get();
    return (samples[sample]?.signs ?? []).map(sign => ({ ...sign, quote: /** @type {string | null} */ (null), ticked: false, ...marks[sample]?.[sign.id] }));
  };
  const ticked = () => signs().filter(sign => sign.ticked);
  /** @param {string} id @param {{ quote?: string, ticked?: boolean }} change */
  const mark = (id, change) => {
    const { marks, sample } = get();
    set({ marks: { ...marks, [sample]: { ...marks[sample], [id]: { ...marks[sample]?.[id], ...change } } } });
  };
  /** A registry that did not answer has no rules to show, so nobody can ask it yet. */
  const rulesMissing = () => !get().registries.length || get().registries.some(({ policy }) => !policy);
  const goingTo = () => get().registries.filter(({ id, policy }) => policy && get().chosen.includes(id));

  /** The oldest question gets the first name. @param {Omit<Ask, "name">[]} asks The newest first. */
  const show = asks => {
    for (const { id } of [...asks].reverse()) nameOf(id);
    if (asks.some(({ id }) => id === attempt?.id)) attempt = undefined;
    set({ asks: asks.map(ask => ({ ...ask, name: nameOf(ask.id) })) });
  };
  /** @param {import("./api.js").Answer} answer One question, as the server has it now. */
  const keep = async ({ ok, status, ...ask }) => {
    const { asks } = get();
    show(asks.some(({ id }) => id === ask.id) ? asks.map(old => old.id === ask.id ? /** @type {any} */ (ask) : old) : [/** @type {any} */ (ask), ...asks]);
    await readNewRules();
  };
  const loadRegistries = async (fresh = "") => {
    const answer = await call("GET", `/registries${fresh}`);
    if (answer.ok) set({ registries: answer.registries });
    return answer;
  };
  /** Rules that changed turn a question down. The parent has to see the new ones before saying yes again. */
  const readNewRules = async () => {
    const { asks, registries } = get(), shown = new Map(registries.map(({ id, policy }) => [id, policy?.version]));
    if (asks.some(({ envelopes }) => envelopes.some(({ registry_id, refusal, policy_version }) => refusal === "policy-changed" && shown.get(registry_id) === policy_version))) await loadRegistries("?fresh=1");
  };
  const loadAsks = async () => {
    const answer = await call("GET", "/asks");
    if (answer.ok) { show(answer.asks); await readNewRules(); }
    return answer;
  };
  const refresh = async () => {
    const [asks, letters] = await Promise.all([loadAsks(), call("GET", "/letters"), rulesMissing() && loadRegistries()]);
    if (letters.ok) set({ letters: letters.letters });
    return asks;
  };
  /** @param {string} sample */
  const loadTerms = async sample => {
    const answer = await call("GET", `/contact-terms/${sample}`);
    if (answer.ok) set({ terms: { ...get().terms, [sample]: { kept: answer.terms, draft: null } } });
  };

  return {
    ...store, signs, refresh, loadRegistries,
    /** @param {string} [pass] What the link that led here brought along. */
    start: async pass => {
      const [{ seat, trouble }, samples] = await Promise.all([takeSeat(call, pass), file("samples.json").catch(() => null)]);
      if (!seat.ok || !samples) return set({ seat: seat.ok ? { ...no("offline"), is_new: false } : seat, trouble: seat.reason ?? "offline" });
      set({ trouble, seat, samples, sample: Object.keys(samples)[0] });
      const [read] = await Promise.all([refresh(), ...Object.keys(samples).filter(id => samples[id].source === "fictional").map(loadTerms)]);
      const { asks, registries } = get(), [newest] = asks;
      set({
        trouble: trouble ?? read.reason ?? null,
        chosen: newest ? newest.envelopes.map(({ registry_id }) => registry_id) : registries.filter(({ reachable }) => reachable).map(({ id }) => id),
        ...(newest && { sample: newest.sample_id, marks: Object.fromEntries([...asks].reverse().map(ask => [ask.sample_id, Object.fromEntries(ask.signs.map(id => [id, { ticked: true }]))])) }),
      });
    },
    /** @param {string} sample */
    pick: sample => set({ sample }),
    /** @param {string} id @param {boolean} ticked */
    tick: (id, ticked) => mark(id, { ticked }),
    /** Marks a sign with the words it was read from. A tick is the parent's alone. @param {string} id @param {string} quote */
    quote: (id, quote) => mark(id, { quote }),
    /** @param {string} registry @param {boolean} on */
    choose: (registry, on) => set({ chosen: [...get().chosen.filter(id => id !== registry), ...(on ? [registry] : [])] }),
    /** Exactly what `ask` would send, in the words the page shows. */
    ready: () => ({ signs: ticked().map(({ plain }) => plain), registries: goingTo().map(({ name }) => name) }),
    /** The public list of signs. It is large, so it is only fetched when somebody needs it. */
    vocabulary: () => {
      list ??= file("vocabulary.json").then(entries => ({ search: searchIn(entries), ids: new Set(entries.map(({ id }) => id)) }));
      list.catch(() => { list = undefined; });
      return list;
    },
    ask: async () => {
      const body = { sample_id: get().sample, signs: ticked().map(({ id }) => id), registries: goingTo().map(({ id, policy }) => ({ id, policy_version: policy?.version })) }, text = JSON.stringify(body);
      if (attempt?.text !== text) attempt = { id: crypto.randomUUID(), text };
      const answer = await call("PUT", `/asks/${attempt.id}`, body);
      if (answer.ok) await keep(answer);
      // An earlier question got through, but its answer never came back here.
      if (answer.reason === "already-asked") await loadAsks();
      return answer;
    },
    /** @param {string} id */
    takeBack: async id => {
      const answer = await call("POST", `/asks/${id}/take-back`, {});
      if (answer.ok) await keep(answer);
      return answer;
    },
    /** Says yes to the rules this page shows now for a registry that turned the question down over older ones. @param {string} id @param {string} registry */
    agree: async (id, registry) => {
      const policy_version = get().registries.find(one => one.id === registry)?.policy?.version, answer = await call("POST", `/asks/${id}/retry`, { confirm: [{ id: registry, policy_version }] });
      if (answer.ok) await keep(answer);
      return answer;
    },
    /** Reads back from the registries what they hold. @param {string} id */
    look: async id => {
      const answer = await call("GET", `/asks/${id}/seen`);
      if (answer.ok) set({ seen: { ...get().seen, [id]: answer.seen } });
      return answer;
    },
    /** Puts wishes on the page. The parent keeps them, or not. False when there is no family behind this child. @param {Wishes} wishes */
    draftTerms: wishes => {
      const { terms, sample } = get(), mine = terms[sample];
      if (mine) set({ terms: { ...terms, [sample]: { ...mine, draft: { ...(mine.draft ?? mine.kept), ...wishes } } } });
      return Boolean(mine);
    },
    keepTerms: async () => {
      const { terms, sample } = get(), answer = await call("PUT", `/contact-terms/${sample}`, { terms: terms[sample].draft ?? terms[sample].kept });
      if (answer.ok) set({ terms: { ...get().terms, [sample]: { kept: answer.terms, draft: null } } });
      return answer;
    },
    dropTerms: () => { const { terms, sample } = get(); set({ terms: { ...terms, [sample]: { ...terms[sample], draft: null } } }); },
    /** A link into the same demo world at another site. @param {string} to */
    passTo: to => call("POST", "/passes", { to }),
    /** A new demo world. The old one can no longer be reached from this browser. */
    startOver: () => call("POST", "/seats", { fresh: true }),
    /** Something is still on its way, so the page should look again soon. */
    unsettled: () => rulesMissing() || get().asks.some(({ envelopes }) => envelopes.some(({ state }) => state === "waiting" || state === "taking_back")),
  };
};

export const home = createHome();
