import { BROWSER, failed, no } from "./api.js";
import { nextPackage, openTalk, standing } from "./package.js";
import { createStore, shortNames, takeSeat } from "./state.js";

/** @typedef {{ id: string, name: string, plain: string | null }} Sign */
/** @typedef {{ verdict: string, comment: string | null, decided_at: string } | null} Verdict */
/** @typedef {{ id: string, state: "opening" | "talking" | "sending" | "sent" | "closed", close_reason: string | null }} ContactState */
/** @typedef {{ name: string, question_id: string, child_id: string, source: string, received_at: string, same: number, close: number, asked: number, verdict: Verdict, contact: ContactState | null }} Pair */
/** @typedef {{ ref: string, asked: Sign, relation: "same" | "close" | "loose", listed: Sign, common: Sign | null, seen_in: number }} Row */
/** @typedef {{ name: string, question_id: string, child_id: string, question: any, child: any, signs: Row[], only_listed: Sign[], seen_out_of: number, verdict: Verdict, papers: any, contact: ContactState | null }} OpenPair */
/** @typedef {{ registry: { id: string, name: string }, children: number, reference_version: string, rule: any, sealed: number, pairs: Pair[], arrivals: { child_id: string, label: string, arrived_at: string | null }[], review: { decided: number, total: number } | null }} Desk */
/** @typedef {{ home_id: string, agent: string, door: string | null }} Side */
/** @typedef {ContactState & { question_id: string, child_id: string, options: Record<string, string[]>, terms: Record<string, string> | null, asker: Side, listed: Side }} Contact */
/** @typedef {{ text: string, refs: string[] }[]} Note */

/** What a coordinator's page shows and does. The buttons and the agents both work through this. */
export const createDesk = ({ call } = BROWSER) => {
  const store = createStore({
    trouble: /** @type {string | null} */ (null), seat: /** @type {import("./api.js").Answer & { is_new: boolean }} */ ({ ok: false, is_new: false }),
    desk: /** @type {Desk | null} */ (null), open: /** @type {OpenPair | null} */ (null), notes: /** @type {Record<string, Note>} */ ({}),
    contact: /** @type {Contact | null} */ (null), talks: /** @type {Record<string, import("./package.js").Talk>} */ ({}),
    // `choosing`: "again" while a verdict is being changed, or the verdict that is not kept yet in a blind review. `seen`: what already stood open here, so that nothing moves a second time.
    choosing: "", seen: /** @type {string[]} */ ([]),
  }), { get, set } = store, nameOf = shortNames("P");

  /** @param {{ question_id: string, child_id: string }} pair */
  const pathOf = ({ question_id, child_id }) => `/desk/pairs/${question_id}/${child_id}`;
  /** @param {string} id */
  const loadContact = async id => {
    const { ok, status, ...contact } = await call("GET", `/desk/contacts/${id}`);
    if (ok) set({ contact: /** @type {any} */ (contact) });
    return { ok, ...contact };
  };
  /** Nothing stands open any more. */
  const away = () => { const { open, contact, seen } = get(); return { open: null, contact: null, choosing: "", seen: [...seen, ...open ? [open.name] : [], ...contact?.state === "sent" ? [contact.id] : []] }; };
  /** @param {import("./api.js").Answer} answer About the open pair, which its family may have taken back. */
  const ofPair = answer => answer.reason === "not-found" ? no("no_such_pair") : answer;
  const refresh = async () => {
    const { ok, status, ...desk } = await call("GET", "/desk");
    if (!ok) return { ok, ...desk };
    for (const pair of [...desk.pairs].sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at))) nameOf(pathOf(pair));
    const pairs = desk.pairs.map(pair => ({ ...pair, name: nameOf(pathOf(pair)) })), { open } = get(), shown = open && pairs.find(({ name }) => name === open.name);
    // A pair whose family took the question back is gone, and so is whatever hung on it.
    set({ desk: /** @type {any} */ ({ ...desk, pairs }), ...(shown ? { open: { ...open, verdict: shown.verdict, contact: shown.contact } } : away()) });
    if (shown?.contact) await loadContact(shown.contact.id);
    return { ok };
  };
  /** One pair, sign by sign. It moves nothing on the page. @param {string} name */
  const read = async name => {
    const pair = get().desk?.pairs.find(one => one.name === name), answer = pair && await call("GET", pathOf(pair));
    return !answer || answer.reason === "not-found" ? no("no_such_pair") : answer.ok ? { ...answer, name } : failed(answer);
  };

  /** The contact that is meant, as the registry has it now: that of the open pair, or else the only one that is talking. */
  const talking = async () => {
    const { open, desk } = get(), candidates = open ? [open] : (desk?.pairs ?? []).filter(({ contact }) => contact?.state === "talking"), id = candidates.length === 1 ? candidates[0].contact?.id : undefined;
    if (!id) return no("no_open_contact");
    const contact = await loadContact(id);
    if (contact.reason === "not-found") await refresh();
    else if (!contact.ok) return failed(contact);
    return contact.state === "talking" ? contact : no("no_open_contact");
  };
  /** The talk about the contact on the page, and how it stands. */
  const talk = () => {
    const { contact, talks } = get(), now = contact?.state === "talking" ? talks[contact.id] : undefined;
    return now ? { ...now, ...standing(now) } : null;
  };
  /** The next package, by the same rules whoever asks. @param {{ asker?: any, listed?: any }} [answers] @param {Record<string, string>} [prefer] */
  const propose = async (answers, prefer) => {
    const contact = await talking();
    if (!contact.ok) return { result: contact };
    const { talk, result } = nextPackage(get().talks[contact.id] ?? openTalk(contact.options), answers, prefer);
    set({ talks: { ...get().talks, [contact.id]: talk } });
    return { contact, result };
  };

  return {
    ...store, refresh, read, talk, propose,
    /** @param {string} [pass] What the link that led here brought along. */
    start: async pass => {
      const { seat, trouble } = await takeSeat(call, pass);
      set({ seat });
      const answer = seat.ok ? await refresh() : seat;
      set({ trouble: answer.ok ? trouble : answer.reason });
    },
    /** Shows a pair on the page. @param {string} name */
    open: async name => {
      const pair = await read(name);
      if (pair.ok) {
        const { ok, status, ...open } = pair;
        set({ ...(get().open?.name !== name && away()), open });
        if (open.contact) await loadContact(open.contact.id);
      } else if (pair.reason === "no_such_pair") await refresh();
      return pair;
    },
    hide: () => set(away()),
    /** @param {string} what See `choosing`. */
    choose: what => set({ choosing: what }),
    close: async reason => {
      const { contact } = get(), answer = contact ? await call("POST", `/desk/contacts/${contact.id}/close`, { reason }) : no("no_open_contact");
      await refresh();
      return answer;
    },
    /** @param {string} verdict @param {string} [comment] */
    decide: async (verdict, comment) => {
      const { open } = get(), answer = open ? await call("PUT", `${pathOf(open)}/verdict`, { verdict, ...(comment && { comment }) }) : no("no_such_pair");
      if (answer.ok) {
        // The note has done its work. One that is written after this is about the verdict as it stands now.
        const { ok, status, ...pair } = answer, { [open.name]: used, ...notes } = get().notes;
        set({ open: /** @type {any} */ ({ ...pair, name: open.name }), notes, choosing: "" });
      }
      await refresh();
      return ofPair(answer);
    },
    /** @param {string} name @param {Note} note */
    setNote: (name, note) => set({ notes: { ...get().notes, [name]: note } }),
    /** When the answer gets lost, the desk shows afterwards whether the talk is there. A pair never gets two. */
    openContact: async () => {
      const { open } = get(), answer = open ? await call("PUT", `/desk/contacts/${crypto.randomUUID()}`, { question_id: open.question_id, child_id: open.child_id }) : no("no_such_pair");
      await refresh();
      return ofPair(answer);
    },
    /** One round without a model: the registry's server takes the package to both homes. @param {Record<string, string>} [prefer] @returns {Promise<import("./package.js").Next>} */
    askHomes: async prefer => {
      const { contact, result } = await propose({}, prefer);
      if (!contact || !result.ok || result.none_left) return result;
      const reply = await call("POST", `/desk/contacts/${contact.id}/ask-homes`, { terms: result.package });
      if (!reply.ok) { await refresh(); return failed(reply); }
      const said = side => reply[side] ? { ...reply[side], proposal: reply.proposal } : { refused: "offline" };
      return (await propose({ asker: said("asker"), listed: said("listed") })).result;
    },
    /** Sends the letter under the terms both families accepted. */
    send: async () => {
      const contact = await talking(), now = talk();
      if (!contact.ok) return contact;
      if (!now?.settled) return no("not_settled");
      const answer = await call("POST", `/desk/contacts/${contact.id}/send`, { terms: now.package });
      // A family changed its mind since. What it said before no longer counts.
      if (answer.reason === "terms-not-accepted") { const { talks } = get(), old = talks[contact.id]; set({ talks: { ...talks, [contact.id]: { ...old, rounds: old.rounds.slice(0, -1) } } }); }
      await refresh();
      return answer;
    },
    /** Lets a child that joins later in the demo join now. @param {string} child */
    letIn: async child => {
      const answer = await call("PUT", `/desk/arrivals/${child}`, {});
      await refresh();
      return answer;
    },
    /** A link into the same demo world at another site. @param {string} to */
    passTo: to => call("POST", "/passes", { to }),
    /** A new demo world. The old one can no longer be reached from this browser. */
    startOver: () => call("POST", "/seats", { fresh: true }),
    /** Something is still on its way to a home, so the page should look again soon. */
    unsettled: () => ["opening", "sending"].includes(get().contact?.state ?? ""),
  };
};

export const desk = createDesk();
