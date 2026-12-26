import { BROWSER, no } from "./api.js";
import { searchIn } from "./search.js";
import { createStore, shortNames, takeSeat } from "./state.js";

/** @typedef {{ id: string, name: string, plain: string }} Sign */
/** @typedef {{ source: "fictional" | "published", label: string, pmid: string | null, story: string | null, can_ask: boolean, signs: Sign[] }} Sample */
/** @typedef {{ version: string, language: string, min_signs: number, facts: Record<string, any> }} Policy */
/** @typedef {{ id: string, name: string, origin: string, agent: string, reachable: boolean, policy: Policy | null, before?: Policy }} Registry `before`: what this page showed until the rules changed. */
/** @typedef {{ registry_id: string, state: "waiting" | "sealed" | "refused" | "taking_back" | "taken_back", refusal: string | null, policy_version: string, moved: boolean }} Envelope `moved`: it changed since somebody last looked at it. */
/** @typedef {{ id: string, name: string, sample_id: string, signs: string[], created_at: string, taken_back_at: string | null, envelopes: Envelope[] }} Ask */
/** @typedef {Record<string, string[]>} Wishes */
/** @typedef {"" | "question" | "sent" | "wishes" | "letters"} Room No room is open while somebody reads the front page. */

/**
 * What a family's page shows and does. The buttons and the agents both work through this, so neither can do more than the other.
 * Nothing goes to a registry but what `ask` sends.
 */
export const createHome = ({ call, file } = BROWSER) => {
  const store = createStore({
    trouble: /** @type {string | null} */ (null), seat: /** @type {import("./api.js").Answer & { is_new: boolean }} */ ({ ok: false, is_new: false }),
    samples: /** @type {Record<string, Sample>} */ ({}), sample: "", tab: /** @type {Room} */ ("question"),
    // Everything was read once, and which of the two lists the server really gave: no questions is something else than questions nobody could read.
    open: false, known: { asks: false, letters: false },
    // `fresh`: the signs were marked just now, and nobody turned away from them since.
    marks: /** @type {Record<string, Record<string, { quote?: string, ticked?: boolean }>>} */ ({}), fresh: false,
    registries: /** @type {Registry[]} */ ([]), choices: /** @type {Record<string, string[]>} */ ({}),
    // `tries`: how often the page asked again for an envelope that is on its way.
    asks: /** @type {Ask[]} */ ([]), tries: 0, seen: /** @type {Record<string, { registry_id: string, answer: string, row: any }[]>} */ ({}),
    terms: /** @type {Record<string, { kept: Wishes, draft: Wishes | null }>} */ ({}), letters: /** @type {any[]} */ ([]), read: /** @type {string[]} */ ([]),
  }), { get, set } = store, nameOf = shortNames("A");
  /** The question that is being sent. Until its answer is seen it keeps its number, so a lost answer never makes two questions out of one. @type {{ id: string, text: string } | undefined} */
  let attempt;
  /** @type {Promise<{ search: (phrase: string) => Sign[], ids: Set<string> }> | undefined} */
  let list;

  /** The question of this child that is still with the registries. Until it is taken back, there can be no other one. */
  const locked = () => get().asks.find(({ sample_id, taken_back_at }) => sample_id === get().sample && !taken_back_at);
  /** The signs that may be ticked for this child, each with the words of the story it was read from. While a question is open, the ticks are what was sent. */
  const signs = () => {
    const { samples, sample, marks } = get(), asked = locked()?.signs;
    return (samples[sample]?.signs ?? []).map(sign => ({ ...sign, quote: /** @type {string | null} */ (null), ticked: false, ...marks[sample]?.[sign.id], ...(asked && { ticked: asked.includes(sign.id) }) }));
  };
  const ticked = () => signs().filter(sign => sign.ticked);
  /** The marks of all children, with a change to some signs of this one. @param {[string, { quote?: string, ticked?: boolean }][]} changes */
  const marksWith = changes => {
    const { marks, sample } = get();
    return { ...marks, [sample]: { ...marks[sample], ...Object.fromEntries(changes.map(([id, change]) => [id, { ...marks[sample]?.[id], ...change }])) } };
  };
  const chosen = () => locked()?.envelopes.map(({ registry_id }) => registry_id) ?? get().choices[get().sample] ?? [];
  /** @param {string[]} ids */
  const chooseOnly = ids => set({ choices: { ...get().choices, [get().sample]: ids } });
  /** A registry that did not answer has no rules to show, so nobody can ask it yet. */
  const rulesMissing = () => !get().registries.length || get().registries.some(({ policy }) => !policy);
  const goingTo = () => get().registries.filter(({ id, policy }) => policy && chosen().includes(id));
  /** The question as it is ticked now: in the words the page shows, and as a server gets it. */
  const question = () => {
    const signs = ticked(), registries = goingTo();
    return {
      signs: signs.map(({ plain }) => plain), registries: registries.map(({ name }) => name),
      body: { sample_id: get().sample, signs: signs.map(({ id }) => id), registries: registries.map(({ id, policy }) => ({ id, policy_version: policy?.version })) },
    };
  };
  /** The letters that a question led to. A child has one question at a time, so a letter belongs to the last one that was sent before it came. @param {Ask} ask */
  const lettersFor = ({ id, sample_id }) => get().letters.filter(one => one.side === "asker" && one.sample_id === sample_id && get().asks.find(ask => ask.sample_id === sample_id && ask.created_at < one.opened_at)?.id === id);
  const onItsWay = () => get().asks.some(({ envelopes }) => envelopes.some(({ state }) => state === "waiting" || state === "taking_back"));
  /** The made-up children whose wishes this page does not have yet. */
  const wishesMissing = () => Object.keys(get().samples).filter(id => get().samples[id].source === "fictional" && !get().terms[id]);
  /** @param {string} id What the registries were seen to hold, without this question. */
  const seenWithout = id => Object.fromEntries(Object.entries(get().seen).filter(([one]) => one !== id));

  /** The oldest question gets the first name. @param {Omit<Ask, "name">[]} asks The newest first. @param {Partial<ReturnType<typeof get>>} [change] What else changes with it. */
  const renew = (asks, change = {}) => {
    const { known } = get(), was = new Map(get().asks.flatMap(({ id, envelopes }) => envelopes.map(one => [id + one.registry_id, one])));
    for (const { id } of [...asks].reverse()) nameOf(id);
    if (asks.some(({ id }) => id === attempt?.id)) attempt = undefined;
    set({ ...change, asks: asks.map(ask => ({ ...ask, name: nameOf(ask.id), envelopes: ask.envelopes.map(one => {
      const before = was.get(ask.id + one.registry_id);
      return { ...one, moved: known.asks && (!before || before.moved || before.state !== one.state) };
    }) })) });
  };
  /** Keeps one question as the server has it now, and turns to it, unless somebody went to another room while it was on its way. @param {import("./api.js").Answer} answer @param {Room} from The room it was sent from. @param {Parameters<typeof renew>[1]} [change] */
  const keep = async ({ ok, status, ...ask }, from, change) => {
    const { asks, tab } = get();
    renew(asks.some(({ id }) => id === ask.id) ? asks.map(old => old.id === ask.id ? /** @type {any} */ (ask) : old) : [/** @type {any} */ (ask), ...asks], { tab: tab === from ? "sent" : tab, ...change });
    await readNewRules();
  };
  const loadRegistries = async (fresh = "") => {
    const answer = await call("GET", `/registries${fresh}`), old = new Map(get().registries.map(one => [one.id, one]));
    if (answer.ok) set({ registries: answer.registries.map((/** @type {Registry} */ one) => {
      const { policy, before } = old.get(one.id) ?? {};
      return { ...one, before: policy && one.policy && policy.version !== one.policy.version ? policy : before };
    }) });
    return answer;
  };
  /** Rules that changed turn a question down. The parent has to see the new ones before saying yes again. */
  const readNewRules = async () => {
    const { asks, registries } = get(), shown = new Map(registries.map(({ id, policy }) => [id, policy?.version]));
    if (asks.some(({ envelopes }) => envelopes.some(({ registry_id, refusal, policy_version }) => refusal === "policy-changed" && shown.get(registry_id) === policy_version))) await loadRegistries("?fresh=1");
  };
  const loadAsks = async () => {
    const answer = await call("GET", "/asks");
    if (answer.ok) { renew(answer.asks, { known: { ...get().known, asks: true } }); await readNewRules(); }
    return answer;
  };
  const loadLetters = async () => {
    const answer = await call("GET", "/letters");
    if (answer.ok) set({ letters: answer.letters, known: { ...get().known, letters: true } });
  };
  /** @param {string} sample */
  const loadTerms = async sample => {
    const answer = await call("GET", `/contact-terms/${sample}`);
    if (answer.ok) set({ terms: { ...get().terms, [sample]: { kept: answer.terms, draft: null } } });
  };
  const refresh = async () => {
    if (onItsWay()) set({ tries: get().tries + 1 });
    const [asks] = await Promise.all([loadAsks(), loadLetters(), rulesMissing() && loadRegistries(), ...wishesMissing().map(loadTerms)]);
    return asks;
  };

  return {
    ...store, signs, locked, chosen, chooseOnly, refresh, loadRegistries, lettersFor,
    /** The envelopes of a question as this page shows them: the one of a registry that wrote is open. @param {Ask} ask @returns {(Omit<Envelope, "state"> & { state: Envelope["state"] | "letter_came" })[]} */
    envelopesOf: ask => {
      const wrote = lettersFor(ask).map(({ registry_id }) => registry_id);
      return ask.envelopes.map(one => one.state === "sealed" && wrote.includes(one.registry_id) ? { ...one, state: "letter_came" } : one);
    },
    /** @param {string} [pass] What the link that led here brought along. */
    start: async pass => {
      const [{ seat, trouble }, samples] = await Promise.all([takeSeat(call, pass), file("samples.json").catch(() => null)]);
      if (!seat.ok || !samples) return set({ seat: seat.ok ? { ...no("offline"), is_new: false } : seat, trouble: seat.reason ?? "offline" });
      set({ trouble, seat, samples, sample: Object.keys(samples)[0] });
      const read = await refresh(), { asks, letters, sample } = get(), oldestFirst = [...asks].reverse();
      // Somebody who comes back finds the child of the newest question or letter, and what was ticked for each child.
      set({
        trouble: trouble ?? read.reason ?? null, open: true, sample: (asks[0] ?? letters[0])?.sample_id ?? sample,
        ...(asks.length && {
          marks: Object.fromEntries(oldestFirst.map(ask => [ask.sample_id, Object.fromEntries(ask.signs.map(id => [id, { ticked: true }]))])),
          choices: Object.fromEntries(oldestFirst.map(ask => [ask.sample_id, ask.envelopes.map(({ registry_id }) => registry_id)])),
        }),
      });
    },
    /** Goes to another room. Whoever leaves one has seen what was in it. @param {Room} tab */
    show: tab => {
      const { tab: from, asks, letters } = get();
      set({
        tab, fresh: false, ...(from === "letters" && { read: letters.map(({ id }) => id) }),
        ...(from === "sent" && { asks: asks.map(ask => ({ ...ask, envelopes: ask.envelopes.map(one => ({ ...one, moved: false })) })) }),
      });
    },
    /** @param {string} sample */
    pick: sample => set({ sample, fresh: false }),
    /** One sign, or several at once. What was ticked before stays. @param {string | string[]} ids @param {boolean} ticked */
    tick: (ids, ticked) => set({ marks: marksWith([ids].flat().map(id => [id, { ticked }])) }),
    /** Marks signs, each with the words it was read from. A tick is the parent's alone. @param {{ id: string, quote: string }[]} found */
    quote: found => set({ marks: marksWith(found.map(({ id, quote }) => [id, { quote }])), tab: "question", fresh: true }),
    /** @param {string} registry @param {boolean} on */
    choose: (registry, on) => chooseOnly([...chosen().filter(id => id !== registry), ...(on ? [registry] : [])]),
    question,
    /** What is ticked now, in words alone. */
    ready: () => { const { signs, registries } = question(); return { signs, registries }; },
    /** The public list of signs. It is large, so it is only fetched when somebody needs it. */
    vocabulary: () => {
      list ??= file("vocabulary.json").then(entries => ({ search: searchIn(entries), ids: new Set(entries.map(({ id }) => id)) }));
      list.catch(() => { list = undefined; });
      return list;
    },
    /** Sends the question that the parent read, whatever has changed on the page since. @param {ReturnType<typeof question>} [read] */
    ask: async ({ body } = question()) => {
      const { tab } = get(), text = JSON.stringify(body);
      if (attempt?.text !== text) attempt = { id: crypto.randomUUID(), text };
      const answer = await call("PUT", `/asks/${attempt.id}`, body);
      if (answer.ok) await keep(answer, tab);
      // An earlier question got through, but its answer never came back here.
      if (answer.reason === "already-asked") await loadAsks();
      return answer;
    },
    /** @param {string} id */
    takeBack: async id => {
      const { tab } = get(), answer = await call("POST", `/asks/${id}/take-back`, {});
      if (answer.ok) await keep(answer, tab, { seen: seenWithout(id) });
      return answer;
    },
    /** Says yes to the rules this page shows now for a registry that turned the question down over older ones. @param {string} id @param {string} registry */
    agree: async (id, registry) => {
      const { tab, registries } = get(), policy_version = registries.find(one => one.id === registry)?.policy?.version, answer = await call("POST", `/asks/${id}/retry`, { confirm: [{ id: registry, policy_version }] });
      if (answer.ok) await keep(answer, tab);
      return answer;
    },
    /** Reads back from the registries what they hold. @param {string} id */
    look: async id => {
      const answer = await call("GET", `/asks/${id}/seen`);
      if (answer.ok) set({ seen: { ...get().seen, [id]: answer.seen } });
      return answer;
    },
    /** @param {string} id */
    forget: id => set({ seen: seenWithout(id) }),
    /** Puts wishes on the page. The parent keeps them, or not. False when there is no family behind this child. @param {Wishes} wishes */
    draftTerms: wishes => {
      const { terms, sample } = get(), mine = terms[sample];
      if (!mine) return false;
      const draft = { ...(mine.draft ?? mine.kept), ...wishes }, differs = Object.keys(draft).some(term => String(draft[term]) !== String(mine.kept[term]));
      set({ tab: "wishes", terms: { ...terms, [sample]: { ...mine, draft: differs ? draft : null } } });
      return true;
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
    unsettled: () => rulesMissing() || !get().known.asks || !get().known.letters || wishesMissing().length > 0 || onItsWay(),
  };
};

export const home = createHome();
