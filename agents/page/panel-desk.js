// The desk of a coordinator: what it keeps sealed, the pairs that wait for a person, and how far to trust this list.
import { html } from "./html.js";
import { house } from "./house.js";
import { contactCard, hasFamilies } from "./panel-contact.js";
import { besideIt, keepDrafts, pairCard } from "./panel-pair.js";
import { button, count, place, room, stuck } from "./parts.js";
import { SHORT, VERDICTS, when } from "./words.js";

/** @typedef {ReturnType<typeof import("./desk.js").createDesk>} Desk */
const CONTACTS = { opening: "A contact is open.", talking: "A contact is open.", sending: "The letter is on its way.", sent: "The letter was sent.", closed: "The contact is closed." };
const percent = (/** @type {number} */ share) => `${Math.round(share * 100)}%`;

/** How many questions this desk holds without having read them. Their envelopes tell nothing else. @param {number} sealed @param {boolean} compared Whether they were all compared again just now. */
const pile = (sealed, compared) => html`<div class="stack">${sealed > 0 && html`<div class="pile${compared && " again"}" aria-hidden="true">${Array.from({ length: Math.min(sealed, 12) }, (_, n) => html`<i style="--i:${Math.min(n, 7)}">${house(place(), { size: "s", fold: 1, cls: "mail" })}</i>`)}${sealed > 12 && html`<b>+ ${sealed - 12}</b>`}</div>`}
  <p>${sealed ? `${sealed === 1 ? "1 question stays" : `${sealed} questions stay`} sealed. No child on the list is close, so nobody here has read ${sealed === 1 ? "it" : "them"}.` : "No question is sealed here."}</p></div>`;

/** @param {Desk} desk @param {import("./desk.js").Pair} pair @param {{ next: boolean, blind: boolean, last: boolean }} as `next`: it is the one that waits for the coordinator. `last`: nothing waits any more. */
const row = (desk, { name, same, close, asked, source, received_at, verdict, contact }, { next, blind, last }) => {
  const { open } = desk.get(), shown = open?.name === name && open;
  return html`<li data-key="${name}"><div class="card pair-row${shown && " open"}"><h3>${name}</h3><p class="near"><b>${same} same, ${close} close, of ${asked} asked</b>${!blind && html`<span>${source === "fictional" ? "From a made-up family" : "From a published paper"}</span>`}</p>
    <p class="when"><span>Received ${when(received_at, SHORT)}</span><span>${verdict ? `You decided: ${VERDICTS[verdict.verdict]}.` : "No verdict yet"}${contact && ` ${CONTACTS[contact.state]}`}</span></p>
    ${shown ? button(`open-${name}`, `Hide ${name}`, async () => desk.hide(), { also: html`aria-expanded="true"` }) : button(`open-${name}`, `Open ${name}`, async () => {
      const answer = await desk.open(name);
      if (!answer.ok) return answer;
      document.getElementById(`open-${name}`)?.closest("li")?.scrollIntoView({ block: "nearest" });
      return besideIt(desk, answer, `${name} is open below.`);
    }, { look: next ? "main" : "", busy: `Opening ${name}…`, also: html`aria-expanded="false"` })}</div>
    ${shown && [pairCard(desk, shown, { blind, last }), !blind && shown.verdict?.verdict === "look_closer" && !desk.get().choosing && contactCard(desk, shown)]}</li>`;
};

/** Everything a coordinator can see and do without an assistant. @param {Desk} desk */
export const deskPanel = desk => {
  let compared = false;
  return () => {
    keepDrafts();
    const { desk: now, open, choosing, trouble } = desk.get();
    if (!now) return trouble ? stuck({ reason: trouble }) : room(html`<p>Opening the desk…</p>`);
    const { children, rule, sealed, pairs, arrivals, review } = now;
    // One thing at a time waits for a person: what stands open, or else the first pair without a verdict, or else the child who joins next.
    const busy = open && (!open.verdict || choosing || (!review && open.verdict.verdict === "look_closer" && hasFamilies(open) && open.contact?.state !== "closed")), next = busy ? undefined : pairs.find(({ verdict }) => !verdict), last = !busy && !next && arrivals.every(({ arrived_at }) => arrived_at);
    // Half of the pairs in a blind review are right, and this would push whoever decides on them.
    const trust = !review && html`<section class="trust"><h3>How far to trust this list</h3><p>In a test with published cases, one question to six registries found ${percent(rule.true_pairs_flagged[0])} to ${percent(rule.true_pairs_flagged[1])} of the real pairs, and brought about ${rule.wrong_per_question} wrong ones to all six desks together. If 15% of the families who ask have a match on one of the six lists, that is ${rule.wrong_per_right} wrong pairs for each right one.</p></section>`;
    const later = arrivals.length > 0 && html`<section class="trust"><h3>Later in this demo</h3><div>${arrivals.some(({ arrived_at }) => !arrived_at) && html`<p>In real life a child joins a list months after a question came in. Here you decide when.</p>`}${arrivals.map(({ child_id, label, arrived_at }) => arrived_at ? html`<p>${label} joined the list ${when(arrived_at, { dateStyle: "long" })}.</p>`
      : html`<div class="do">${button(`arrive-${child_id}`, `Let this child join the list: ${label}`, async () => {
        const answer = await desk.letIn(child_id);
        if (!answer.ok) return answer;
        compared = true;
        return "The child is on the list now. Every sealed question was compared again.";
      }, { look: busy || next ? "" : "main", busy: "Joining the list…" })}</div>`)}</div></section>`;
    return room(review ? html`<p class="sum">${review.decided < review.total ? `You decided on ${review.decided} of ${review.total} pairs.` : `You decided on all ${review.total} pairs. Thank you. You can close this page.`}</p>`
      : html`<p class="sum">${count(children, "child is", "children are")} on this list.</p>${pile(sealed, compared)}`,
    html`<h2>${pairs.length ? "Pairs with close signs" : "No pair waits for you."}</h2>${pairs.length > 0 && html`<ul class="pairs">${pairs.map(pair => row(desk, pair, { next: pair === next, blind: Boolean(review), last }))}</ul>`}`,
    // Without a pair the next child is all there is to do here.
    pairs.length ? [trust, later] : [later, trust]);
  };
};
