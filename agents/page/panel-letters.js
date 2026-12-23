// The last room of a family's home: the letters. Both families read the same one.
import { reading } from "./home-parts.js";
import { html } from "./html.js";
import { placeOf, wideFlap } from "./house.js";
import { place, stateBlock } from "./parts.js";
import { TERMS } from "./terms.js";
import { when } from "./words.js";

/** @typedef {import("./home-parts.js").Home} Home */

/** @param {Home} home @param {any} letter */
const letter = (home, { id, registry_name, sample_id, terms, shared_signs, other, opened_at }) => {
  const { samples, read } = home.get();
  return html`<article class="letter${!read.includes(id) && " opens"}" data-key="${id}" aria-labelledby="letter-${id}">${wideFlap(placeOf(registry_name), "l")}<div class="page"><h3 id="letter-${id}">A letter from the ${registry_name} registry</h3>
    <p class="when">Opened ${when(opened_at)}</p><p class="when">Child on this page: ${samples[sample_id]?.label ?? sample_id}</p>
    <h4>Another family's child has these signs too:</h4><ul>${shared_signs.map((/** @type {any} */ { plain, name }) => html`<li>${plain ?? name}</li>`)}</ul>
    <p>${other.first_name ? `The other parent's first name is ${other.first_name}${other.country ? `, and the family lives in ${other.country}` : ""}.` : "The other family did not tell a name, as you both agreed."}</p>
    <h4>What you both agreed on</h4><dl class="terms">${Object.entries(TERMS).map(([term, { label, options }]) => html`<div><dt>${label}</dt><dd>${/** @type {Record<string, string>} */ (options)[terms[term]]}</dd></div>`)}</dl></div></article>`;
};

/** @param {Home} home */
export const lettersRoom = home => {
  const { letters, known, open } = home.get(), first = /** @type {HTMLAnchorElement | null} */ (document.querySelector(".brand"))?.href;
  return html`<section class="room-of home last"><div class="mid"><h2>Letters</h2>${reading(home) ? html`<p>Looking for letters…</p>`
    : letters.length ? letters.map((one, n) => [letter(home, one), n === 0 && html`<div class="after-letter"><p>This demo ends here. In real life ${one.registry_name} would now set up the first contact on these terms.</p>${place() === "home-b" && html`<p><a class="link" href="${new URL("#letters", first)}">See the same letter in the first home</a></p>`}</div>`])
    : open && !known.letters ? stateBlock("This site did not answer.", "Check your connection, then load the page again.")
    : html`<p>No letter yet. A letter comes only after a coordinator has decided and both homes have agreed on the terms.</p>`}</div></section>`;
};
