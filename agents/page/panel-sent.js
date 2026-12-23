// The second room of a family's home: what became of each question, what every registry holds of it, and the guide of this demo.
import { dialogsOf } from "../actions/family-helper.js";
import { guideFor } from "./guide.js";
import { nameOf, reading, seat } from "./home-parts.js";
import { html } from "./html.js";
import { house, icon, placeOf } from "./house.js";
import { askFirst, button, count, stateBlock } from "./parts.js";
import { STATES, when } from "./words.js";

/** @typedef {import("./home-parts.js").Home} Home */
/** @typedef {import("./home.js").Ask} Ask */

/** The flaps close one after another, a little faster each time. The order is that of the registries, and never says anything about a question. In milliseconds. */
const DELAYS = [0, 50, 95, 135, 170, 200, 225, 245, 260];
/** @param {Home} home @param {Ask["envelopes"][number]} envelope @param {number} n */
const envelope = (home, { registry_id, state, moved }, n) => {
  const name = nameOf(home, registry_id), [word, sign, says] = STATES[state];
  // The eye gets a name and a word on the picture, a screen reader one sentence.
  return html`<li class="env${moved && " moved"}" data-key="${registry_id}" data-state="${state}" style="--d:${DELAYS[n] ?? 260}ms">${house(placeOf(name), { cls: "mail" })}<b class="name" aria-hidden="true">${name}</b><span class="state" data-key="${state}" aria-hidden="true">${sign && icon(sign)}<span>${word}</span></span><span class="vh">${says(name)}</span></li>`;
};

/** Why a registry turned a question down, and what there is to do. @param {Home} home @param {Ask} ask @param {Ask["envelopes"][number]} envelope */
const refusal = (home, ask, { registry_id, refusal }) => {
  const name = nameOf(home, registry_id), changed = refusal === "policy-changed";
  return html`<div class="refusal" data-key="no-${registry_id}"><p>${icon("alert")}<span>${changed ? `${name} changed its rules after you read them. Read the new rules, then agree or leave it.` : `${name} needs more signs than you sent. Take the question back, tick more signs, and ask again.`}</span></p>
    ${changed && html`<div class="do"><a class="link" href="${home.get().registries.find(({ id }) => id === registry_id)?.origin}" target="_blank" rel="noopener">Read all rules of ${name}<span class="vh"> (opens in a new tab)</span>${icon("out")}</a>
    ${button(`agree-${ask.id}-${registry_id}`, `Agree to the new rules of ${name}`, async () => { const answer = await home.agree(ask.id, registry_id); return answer.ok ? `${name} was asked again.` : answer; })}</div>`}</div>`;
};

/** The rows a phone shows in full. @type {Set<string>} */
const whole = new Set();
/** What the registries answered just now when they were asked what they hold. @param {Home} home @param {Ask} ask @param {{ registry_id: string, answer: string, row: any }[]} rows */
const held = (home, { id, name, sample_id }, rows) => {
  const { signs } = home.get().samples[sample_id], order = signs.map(({ id }) => id), short = /** @type {const} */ ({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const words = (/** @type {any} */ { signs: ids }) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(id => signs.find(sign => sign.id === id)?.plain ?? id).join("; ");
  const row = (/** @type {typeof rows[number]} */ { registry_id, answer, row }) => {
    const registry = nameOf(home, registry_id), key = `more-${id}-${registry_id}`, open = whole.has(key);
    return html`<tr role="row" data-key="${registry_id}" class="${open && "whole"}"><th scope="row" role="rowheader"><a href="${home.get().registries.find(one => one.id === registry_id)?.origin}" target="_blank" rel="noopener">${registry}<span class="vh"> (its rules, in a new tab)</span></a>
      ${answer === "holds" && button(key, html`More<span class="vh"> about what ${registry} holds</span>`, async () => { if (!whole.delete(key)) whole.add(key); }, { look: "link more", free: true, also: html`aria-expanded="${String(open)}"` })}</th>
      ${answer === "holds" ? html`<td role="cell">${count(row.signs.length, "sign")} and no name</td><td role="cell" class="rest" data-label="Under rules">${row.policy_version}</td><td role="cell" class="rest" data-label="Received">${when(row.received_at, { dateStyle: "medium", timeStyle: "short" })}</td><td role="cell" data-label="Deletes it by">${when(row.expires_at, short)}</td>`
      : answer === "holds_nothing" ? html`<td role="cell" colspan="4">${registry} holds nothing.</td>` : html`<td role="cell" colspan="4" class="says">${icon("alert")}${registry} did not answer. Read it again in a moment.</td>`}</tr>`;
  };
  const holding = rows.filter(({ answer }) => answer === "holds"), same = holding.every(({ row }) => words(row) === words(holding[0].row));
  return html`<div class="held"><p class="held-title" id="held-${id}">What each registry holds of ${name}, read just now</p><table class="holds" role="table" aria-labelledby="held-${id}"><thead role="rowgroup"><tr role="row">${["Registry", "Holds", "Under rules", "Received", "Deletes it by"].map(head => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead><tbody role="rowgroup">${rows.map(row)}</tbody></table>
    ${same ? holding.length > 0 && html`<p class="of">The signs: ${words(holding[0].row)}</p>` : holding.map(({ registry_id, row }) => html`<p class="of">${nameOf(home, registry_id)} has: ${words(row)}</p>`)}</div>`;
};

/** Asks before it takes a question back. The guide has a button for this too. @param {Home} home @param {Ask} ask @param {string} id @param {string} [look] */
const takeBack = (home, ask, id, look) => button(id, `Take ${ask.name} back`, async () => {
  const answer = await home.takeBack(ask.id);
  return answer.ok ? `${ask.name} is being taken back. A letter that was already sent stays.` : answer;
}, { look, busy: "Taking it back…", no: "Nothing changed.", first: () => askFirst(dialogsOf(home).take_back({ ask: ask.name, registries: ask.envelopes.map(({ registry_id }) => nameOf(home, registry_id)) })) });

/** @param {Home} home @param {Ask} ask @param {boolean} newest Of the questions that are still with the registries. */
const card = (home, ask, newest) => {
  const { samples, seen, tries } = home.get(), { id, name, sample_id, envelopes } = ask, { label, signs } = samples[sample_id], open = seen[id], gone = envelopes.every(({ state }) => state === "taken_back");
  return html`<article class="card question${gone && " gone"}" data-key="${id}" aria-labelledby="ask-${id}"><header><h3 id="ask-${id}">${name}</h3><p>${label}</p><p class="when">Sent ${when(ask.created_at)}</p></header>
    <ul class="envs" data-step="${tries && tries % 2 + 1}">${envelopes.map((one, n) => envelope(home, one, n))}</ul>
    ${envelopes.filter(({ state }) => state === "refused").map(one => refusal(home, ask, one))}
    ${newest && html`<p class="means">Sealed means that a registry keeps the question to itself. A coordinator only gets to read it when a child on its list is close, and it is compared again whenever a child joins. This page never learns which of the two it is.</p>`}
    <p class="of">${count(ask.signs.length, "sign")}: ${ask.signs.map(one => signs.find(({ id }) => id === one)?.plain ?? one).join("; ")}</p>
    <div class="do">${open ? button(`look-${id}`, "Hide what they hold", async () => { home.forget(id); }, { free: true, also: html`aria-expanded="true"` })
      : button(`look-${id}`, `See what each registry holds of ${name}`, async () => { const answer = await home.look(id); return answer.ok ? undefined : answer; }, { busy: `Reading from ${count(envelopes.length, "registry", "registries")}…`, also: html`aria-expanded="false"` })}
    ${!ask.taken_back_at && takeBack(home, ask, `take-back-${id}`, "link")}</div>${open && held(home, ask, open)}</article>`;
};

const ONLY = "Only this guide knows that. A real family's page never does.";
/** Where the story of this demo goes on. It stands outside the question, because a real family's page could not know it. @param {Home} home @param {Ask} ask */
const guide = (home, ask) => {
  const { samples, registries } = home.get(), child = samples[ask.sample_id], { desk, signs, follows, waits } = guideFor(ask, child), name = nameOf(home, desk), paper = child.source === "published", at = ask.envelopes.find(({ registry_id }) => registry_id === desk);
  const words = !follows ? `This story is made to go on at ${name}'s desk, with ${paper ? `all ${signs} signs` : `exactly the ${signs} marked signs`}. ${at ? "With other signs, that desk may only show one more sealed question." : `${name} was not asked.`} To follow the story, take ${ask.name} back and ask again. ${ONLY}`
    : paper ? `This child comes from a published paper, so there is no family to write to. Sit at ${name}'s desk, read the two lists side by side and decide. After that the desk shows what the papers say.`
    : ask.sample_id === "f2" ? `This boy's question stays sealed everywhere. Sit at ${name}'s desk and let one more child join its list: then every sealed question is compared again. ${ONLY}`
    : `This made-up girl's story goes on at ${name}'s desk. At every other desk her question stays sealed, and a pair you see there belongs to another question. ${ONLY}`;
  return html`<aside class="guide" data-key="guide" aria-label="Demo guide"><p><b>Demo guide.</b> ${words}</p><div class="do">${follows ? seat(home, desk, `Sit at ${name}'s desk`, { look: "main", off: waits }) : takeBack(home, ask, `guide-${ask.id}`)}
    <details><summary class="link">Other desks${icon("down")}</summary><div class="desks">${registries.filter(({ id }) => !follows || id !== desk).map(one => seat(home, one.id, `${one.name}'s desk`))}</div></details></div>
    ${follows && waits && html`<p class="why">${name} does not have the question yet.${at?.state === "waiting" && " This page keeps trying."}</p>`}</aside>`;
};

/** @param {Home} home */
export const sentRoom = home => {
  const { asks, known, open } = home.get(), newest = asks.find(({ taken_back_at }) => !taken_back_at);
  return html`<section class="room-of home last"><div class="mid"><h2>Your questions</h2>${reading(home) ? html`<p>Reading your questions…</p>`
    : asks.length ? asks.map(ask => [card(home, ask, ask === newest), ask === newest && guide(home, ask)])
    : open && !known.asks ? stateBlock("This site did not answer.", "Check your connection, then load the page again.")
    : html`<p>No question sent yet. Tick signs and registries under <a href="#question">New question</a>.</p>`}</div></section>`;
};
