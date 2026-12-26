// The first contact between two families: one package of terms after the other, until both homes say yes to the same one, and then the letter.
import { html } from "./html.js";
import { house, icon } from "./house.js";
import { besideIt } from "./panel-pair.js";
import { askFirst, button, seat, wentWrong } from "./parts.js";
import { inWords, TERMS } from "./terms.js";

/** @typedef {import("./panel-desk.js").Desk} Desk */
/** @typedef {import("./desk.js").OpenPair} OpenPair */
/** @typedef {keyof typeof TERMS} Term */

const STATUS = { opening: "The two homes are being asked to open a door.", talking: "Both doors are open. Each home answers by the wishes its family kept. No letter was sent yet.", sending: "The letter is on its way to both homes.", sent: "The letter is with both families.", closed: "This contact is closed." };
/** @type {Record<string, string>} */
const CLOSED = { coordinator: "You ended it.", no_common_terms: "The two families had no terms in common.", taken_back: "The asking family took its question back." };
/** @param {string} term @param {string} value */
const optionOf = (term, value) => /** @type {Record<string, string>} */ (TERMS[/** @type {Term} */ (term)].options)[value] ?? value;
const labelOf = (/** @type {string} */ term) => TERMS[/** @type {Term} */ (term)].label;
/** A room of the asking family, whose home this browser came from. It has a seat there already, so its address is enough. @param {string} room */
const atHome = room => new URL(room, /** @type {HTMLAnchorElement} */ (document.querySelector(".brand")).href).href;

/** A child from a paper has no family that anybody could write to. @param {OpenPair} pair */
export const hasFamilies = ({ question, child }) => question.source === "fictional" && child.source === "fictional";

/** @param {string} term @param {{ ok: boolean, rather: string | null }} answer */
const answerOf = (term, { ok, rather }) => ok ? html`<span class="yes">${icon("check")}<span>yes</span></span>` : html`<span class="no">${icon("x")}<span>no${rather && `, rather: ${optionOf(term, rather)}`}</span></span>`;
/** What was proposed, and what each home said to it. The last round stands open. @param {import("./package.js").Round} round @param {number} n @param {boolean} last */
const roundOf = ({ package: proposed, asker, listed }, n, last) => {
  const table = html`<table class="round" role="table" aria-label="Round ${n}"><thead role="rowgroup"><tr role="row">${["Term", "Proposed", "The asking family", "The listed family"].map(head => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead>
    <tbody role="rowgroup">${Object.entries(proposed).map(([term, value]) => html`<tr role="row" class="${!(asker[term].ok && listed[term].ok) && "refused"}"><th scope="row" role="rowheader">${labelOf(term)}</th><td role="cell" class="proposed"><span>${optionOf(term, value)}</span></td><td role="cell" data-label="Asking family">${answerOf(term, asker[term])}</td><td role="cell" data-label="Listed family">${answerOf(term, listed[term])}</td></tr>`)}</tbody></table>`;
  return last ? html`<div class="round-of" data-key="last-${n}"><h4>Round ${n}</h4>${table}</div>` : html`<details class="round-of" data-key="round-${n}"><summary class="link">Round ${n}${icon("down")}</summary>${table}</details>`;
};

/** What the coordinator can do while both doors are open. @param {Desk} desk @param {OpenPair} pair */
const talking = (desk, { name }) => {
  const talk = desk.talk(), rounds = talk?.rounds ?? [], stuck = talk?.none_left, nothing = stuck && `The two families have nothing in common under "${labelOf(stuck)}", so no letter can go out.`;
  const says = talk?.settled ? "These terms suit both families." : nothing || (rounds.length ? "Not everything suited both families. The next package is ready." : "");
  const failed = wentWrong(...["ask-homes", "send", "end"].map(step => `${step}-${name}`));
  return html`${rounds.map((round, n) => roundOf(round, n + 1, n === rounds.length - 1))}${failed || (says && html`<p class="says">${says}</p>`)}
    <div class="do">${talk?.settled ? button(`send-${name}`, "Send the letter to both families", async () => besideIt(desk, await desk.send(), "The letter is on its way to both homes."), { look: "main", busy: "Sending…" })
      : !stuck && button(`ask-homes-${name}`, `Ask both homes about the ${rounds.length ? "next" : "first"} package`, async () => {
        const step = await desk.askHomes(), words = step.none_left ? `The two families have nothing in common under "${labelOf(step.none_left)}", so no letter can go out.` : step.settled ? "These terms suit both families." : "Not everything suited both families. The next package is ready.";
        return besideIt(desk, !step.ok ? step : step.waiting_for?.length ? { ok: false, words: "One home did not answer. Ask again in a moment." } : { ok: true, words });
      }, { look: "main", busy: "Asking both homes…" })}
    ${button(`end-${name}`, "End this contact without a letter", async () => besideIt(desk, await desk.close(stuck ? "no_common_terms" : "coordinator"), "This contact is closed."), stuck ? { look: "main" } : { look: "link", no: "Nothing changed.", first: () => askFirst({
      title: "End this contact?", sentence: "No letter goes out, and this pair gets no second contact. Neither family learns that there was one.", confirm: "End the contact", decline: "Keep it open",
    }) })}</div>`;
};

/** @param {Desk} desk @param {OpenPair} pair */
export const contactCard = (desk, pair) => {
  const { name } = pair, { contact, seen } = desk.get(), now = contact ?? pair.contact, around = (/** @type {any} */ inside) => html`<section class="card contact" aria-labelledby="contact-${name}"><h3 id="contact-${name}">First contact</h3>${inside}</section>`;
  if (!hasFamilies(pair)) return around(html`<p>A child from a paper has no family to contact here.</p>`);
  if (!now) return around(html`<p>Opening a contact asks both homes for a door. Neither family learns anything about the other yet.</p>${wentWrong(`open-contact-${name}`)}
    <div class="do">${button(`open-contact-${name}`, "Open a contact", async () => besideIt(desk, await desk.openContact(), "Both homes were asked to open a door."), { look: "main", busy: "Asking both homes…" })}</div>`);
  const { state, close_reason } = now, fold = state === "opening" || state === "closed" ? 1 : 0, small = () => house("home-a", { size: "xs", fold: 1, cls: "mail" });
  return around(html`<div class="doors">${[["home-a", "The asking family"], ["home-b", "The listed family"]].map(([home, words]) => html`<span>${house(home, { size: "s", fold })}<b>${words}</b></span>`)}${state === "sent" && !seen.includes(now.id) && html`<i class="leaving" aria-hidden="true">${small()}${small()}</i>`}</div>
    <p class="status">${STATUS[state]}${state === "closed" && ` ${CLOSED[close_reason ?? ""] ?? ""}`}</p>
    ${state === "closed" && close_reason !== "taken_back" && html`<p>This pair gets no second contact. If the asking family takes its question back and asks again, a new pair comes to this desk.</p>
      <div class="do"><a class="link" href="${atHome("#sent")}">Go to the asking family's page</a></div>`}
    ${state === "talking" && contact && talking(desk, pair)}
    ${state === "sent" && html`<div class="do">${seat(async () => ({ ok: true, url: atHome("#letters") }), "home-a", "home-a", "Read the letter as the parent", { look: "main" })}${seat(desk.passTo, "home-b", "home-b", "Open the other family's page")}</div>`}
    ${contact?.terms && html`<h4>Terms that suit both families</h4><dl class="terms">${inWords(contact.terms).map(([label, words]) => html`<div><dt>${label}</dt><dd>${words}</dd></div>`)}</dl>`}`);
};
