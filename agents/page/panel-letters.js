// The last room of a family's home: the letters. Both families read the same one.
import { reading } from "./home-parts.js";
import { html } from "./html.js";
import { placeOf, wideFlap } from "./house.js";
import { doctorSheet } from "./panel-doctor.js";
import { button, place, stateBlock } from "./parts.js";
import { inWords } from "./terms.js";
import { when } from "./words.js";

/** @typedef {import("./home-parts.js").Home} Home */

/** @param {Home} home @param {any} letter */
const letter = (home, { id, registry_name, side, sample_id, terms, shared_signs, other, opened_at }) => {
  const { samples, read } = home.get();
  return html`<article class="letter${!read.includes(id) && " opens"}" data-key="${id}" aria-labelledby="letter-${id}">${wideFlap(placeOf(registry_name), "l")}<div class="page"><h3 id="letter-${id}">A letter from the ${registry_name} registry</h3>
    <p class="when">Opened ${when(opened_at)}</p><p class="when">Child on this page: ${samples[sample_id]?.label ?? sample_id}</p>
    <h4>Another family's child has these signs too:</h4><ul>${shared_signs.map((/** @type {any} */ { plain, name }) => html`<li>${plain ?? name}</li>`)}</ul>
    <p>${other.first_name ? `The other parent's first name is ${other.first_name}${other.country ? `, and the family lives in ${other.country}` : ""}.` : "These terms share only the signs, so there is no name of the other family here."}</p>
    <h4>Terms that suit both families</h4><dl class="terms">${inWords(terms).map(([label, words]) => html`<div><dt>${label}</dt><dd>${words}</dd></div>`)}</dl>
    <p>This page said yes for you, and the other family's page for them, because all of this is among the wishes of both. This demo filled in your <a href="#wishes">Wishes</a> to begin with${side === "asker" && ", and the question showed them when you sent it"}.</p></div></article>`;
};

/** What follows the newest letter: for the parent who asked a page to take along, and in both homes the end of the demo. @param {Home} home @param {any} letter */
const after = (home, { registry_id, registry_name, sample_id }) => {
  const { asks, registries } = home.get(), ask = asks.find(one => one.sample_id === sample_id), first = /** @type {HTMLAnchorElement | null} */ (document.querySelector(".brand"))?.href;
  return html`${ask && doctorSheet(home, ask, registry_name)}<aside class="guide" aria-label="Demo guide"><p><b>Demo guide.</b> This story ends here. In real life ${registry_name} would now set up the first contact on these terms.</p>
    <p>${place() === "home-b" ? html`<a class="link" href="${new URL("#letters", first)}">See the same letter in the first home</a>` : html`The other family has the same letter. You can open their page from <a href="${registries.find(({ id }) => id === registry_id)?.origin}/desk/">${registry_name}'s desk</a>.`}</p>
    ${place() !== "home-b" && html`<p>Both children in this story are made up. The next pair is real.</p><div class="do">${button("real-pair", "Ask as a girl from a paper", async () => { home.pick("p1"); home.show("question"); }, { look: "main", free: true })}</div>`}</aside>`;
};

/** @param {Home} home */
export const lettersRoom = home => {
  const { letters, known, open } = home.get();
  return html`<section class="room-of home last"><div class="mid"><h2>Letters</h2>${reading(home) ? html`<p>Looking for letters…</p>`
    : letters.length ? letters.map((one, n) => [letter(home, one), n === 0 && after(home, one)])
    : open && !known.letters ? stateBlock("This site did not answer.", "Check your connection, then load the page again.")
    : html`<p>No letter yet. A letter comes only after a coordinator has decided and both homes have agreed on the terms.</p>`}</div></section>`;
};
