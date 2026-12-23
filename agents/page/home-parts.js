// What several rooms of a family's home are drawn with.
import { html } from "./html.js";
import { house, icon, placeOf } from "./house.js";
import { button, whenChanged } from "./parts.js";

/** @typedef {ReturnType<typeof import("./home.js").createHome>} Home */

/** Somebody who was here before has questions or letters that are still being read. A new visitor has none, so nothing has to wait for them. @param {Home} home */
export const reading = home => !home.get().open && !home.get().seat.is_new;

/** Whose page this is. It is one choice for all rooms. @param {Home} home */
export const picker = home => {
  const { samples, sample } = home.get();
  whenChanged("child", ({ value }) => home.pick(value));
  return html`<label class="field pick-child"><span>Whose page is this?</span><select id="child"${reading(home) && html` disabled`}>${Object.entries(samples).map(([id, { label }]) => html`<option value="${id}"${id === sample && html` selected`}>${label}</option>`)}</select>${icon("down")}</label>`;
};

/**
 * The bar at the end of a room: what is missing or was done, and what comes next.
 * @param {string} words @param {any} buttons @param {{ bad?: boolean, shy?: boolean }} [as] `bad`: something failed. The news says so to a screen reader, so here it is only written. `shy`: a phone leaves it out.
 */
export const actionBar = (words, buttons, { bad = false, shy = false } = {}) => html`<div class="act${bad && " bad"}${shy && " shy"}"><div class="mid"><p${bad ? html` aria-hidden="true"` : html` role="status"`}>${bad && icon("alert")}<span>${words}</span></p>${buttons}</div></div>`;

/** What a registry is called here. @param {Home} home @param {string} id */
export const nameOf = (home, id) => home.get().registries.find(one => one.id === id)?.name ?? id;

/** @param {Home} home @param {import("./home.js").Ask} ask Every registry has it. */
export const allHaveIt = (home, { envelopes }) => envelopes.length === 1 ? `${nameOf(home, envelopes[0].registry_id)} has it, sealed.` : `All ${envelopes.length} registries have it, sealed.`;

/** A button that changes seats carries the house it leads to. @param {Home} home @param {string} to @param {string} words @param {{ look?: string, off?: boolean }} [as] */
export const seat = (home, to, words, { look = "", off = false } = {}) => button(`desk-${to}`, words, async () => {
  const answer = await home.passTo(to);
  if (answer.ok) { location.assign(answer.url); return "Opening the other page…"; }
  return answer.reason === "no-seat" || answer.reason === "rate-limited" ? answer : { words: "This link could not be made. Press again." };
}, { look: `${look} seat`, off, busy: "Opening the other page…", pre: house(placeOf(nameOf(home, to)), { size: "xs" }) });
