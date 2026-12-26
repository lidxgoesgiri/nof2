// The third room of a family's home: the terms that would suit it for a first contact, the best first.
import { actionBar, picker } from "./home-parts.js";
import { html } from "./html.js";
import { icon } from "./house.js";
import { button, stateBlock, why } from "./parts.js";
import { TERMS } from "./terms.js";

/** @typedef {import("./home-parts.js").Home} Home */

/** One choice. Its number is its place in the order. Whoever wants another order takes it out and puts it in again. @param {Home} home @param {string} term @param {string} value @param {string} words @param {number} at */
const chip = (home, term, value, words, at) => button(`wish-${term}-${value}`, html`${at > 0 && html`<i><span class="vh">Choice </span>${at}</i>`}<span>${words}</span>`, async () => {
  const { terms, sample } = home.get(), list = (terms[sample].draft ?? terms[sample].kept)[term];
  home.draftTerms({ [term]: list.includes(value) ? list.filter(one => one !== value) : [...list, value] });
}, { look: "chip", free: true, also: html`aria-pressed="${String(at > 0)}"` });

/** Why the last wishes were not kept, and which they were. Once they change, it is no longer true. */
let failure = { of: "", words: "" };

/** @param {Home} home */
export const wishesRoom = home => {
  const { samples, sample, terms, open } = home.get(), mine = terms[sample], now = mine?.draft ?? mine?.kept, changed = Boolean(mine?.draft), of = JSON.stringify([sample, mine?.draft]), failed = changed && failure.of === of;
  const top = html`${picker(home)}<h2>Your wishes for a first contact</h2>`, around = (/** @type {any} */ inside) => html`<section class="room-of home last"><div class="mid">${top}${inside}</div></section>`;
  if (samples[sample].source === "published") return around(html`<p>A child from a paper has no family, so there are no wishes to keep here.</p>`);
  if (open && !now) return around(stateBlock("This site did not answer.", "Check your connection, then load the page again."));

  const empty = now && Object.entries(TERMS).find(([term]) => !now[term]?.length)?.[1].label, lacks = `Tick at least one choice under ${empty}.`;
  return html`${around(html`<p>Tick everything that suits you, the best first. No other family ever sees this list. A registry only hears yes or no to what it proposes, and what you would rather have. It carries the letter, so it can also read a name or a country that you allow in it. This demo has filled the list in, because this child is made up.</p>
    <div class="wishes">${Object.entries(TERMS).map(([term, { label, options }]) => html`<fieldset class="wish${changed && label === empty && " missing"}" data-key="${term}"><legend>${label}</legend><div class="chips">${Object.entries(options).map(([value, words]) =>
      now ? chip(home, term, value, words, now[term].indexOf(value) + 1) : html`<i class="still"></i>`)}</div>${changed && label === empty && html`<p class="error">${icon("alert")}<span>${lacks}</span></p>`}</fieldset>`)}</div>`)}
  ${now && actionBar(failed ? failure.words : changed && empty ? lacks : changed ? "These changes are not kept yet." : "Your wishes are kept.", html`${button("keep-wishes", "Keep these wishes", async () => {
    const answer = await home.keepTerms();
    if (answer.ok) return "Your wishes are kept.";
    const words = answer.reason === "offline" ? "Your wishes were not kept. This site did not answer. Press Keep these wishes again." : why(answer);
    failure = { of, words };
    return { words };
  }, { look: changed && !empty ? "main" : "", off: !changed || Boolean(empty), busy: "Keeping your wishes…" })}
    ${changed && button("drop-wishes", "Drop the changes", async () => { home.dropTerms(); return "The changes are gone."; }, { look: "link", free: true })}`, { bad: failed })}`;
};
