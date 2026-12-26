// The second room of a family's home: what became of each question, what comes next, what every registry holds of it, and the guide of this demo.
import { dialogsOf } from "../actions/family-helper.js";
import { goes, guideFor, went } from "./guide.js";
import { actionBar, nameOf, reading, seat } from "./home-parts.js";
import { html } from "./html.js";
import { house, icon, placeOf } from "./house.js";
import { doctorSheet } from "./panel-doctor.js";
import { askFirst, button, count, stateBlock, toNumbers } from "./parts.js";
import { SHORT, STATES, when } from "./words.js";

/** @typedef {import("./home-parts.js").Home} Home */
/** @typedef {import("./home.js").Ask} Ask */

/** The flaps close one after another, a little faster each time. The order is that of the registries, and never says anything about a question. In milliseconds. */
const DELAYS = [0, 50, 95, 135, 170, 200, 225, 245, 260];
/** @param {Home} home @param {ReturnType<Home["envelopesOf"]>[number]} envelope @param {number} n */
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

/** What somebody opened here: a row that a phone shows in part, or the page for the doctor. @type {Set<string>} */
const opened = new Set();
/** @param {string} key */
const turn = key => async () => { if (!opened.delete(key)) opened.add(key); };
/** What the registries answered just now when they were asked what they hold. @param {Home} home @param {Ask} ask @param {{ registry_id: string, answer: string, row: any }[]} rows */
const held = (home, { id, name, sample_id }, rows) => {
  const { signs } = home.get().samples[sample_id], order = signs.map(({ id }) => id);
  const words = (/** @type {any} */ { signs: ids }) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(id => signs.find(sign => sign.id === id)?.plain ?? id).join("; ");
  const row = (/** @type {typeof rows[number]} */ { registry_id, answer, row }) => {
    const registry = nameOf(home, registry_id), key = `more-${id}-${registry_id}`, open = opened.has(key);
    return html`<tr role="row" data-key="${registry_id}" class="${open && "whole"}"><th scope="row" role="rowheader"><a href="${home.get().registries.find(one => one.id === registry_id)?.origin}" target="_blank" rel="noopener">${registry}<span class="vh"> (its rules, in a new tab)</span></a>
      ${answer === "holds" && button(key, html`More<span class="vh"> about what ${registry} holds</span>`, turn(key), { look: "link more", free: true, also: html`aria-expanded="${String(open)}"` })}</th>
      ${answer === "holds" ? html`<td role="cell">${count(row.signs.length, "sign")} and no name</td><td role="cell" class="rest" data-label="Under rules">${row.policy_version}</td><td role="cell" class="rest" data-label="Received">${when(row.received_at, { dateStyle: "medium", timeStyle: "short" })}</td><td role="cell" data-label="Deletes it by">${when(row.expires_at, SHORT)}</td>`
      : answer === "holds_nothing" ? html`<td role="cell" colspan="4">${registry} holds nothing.</td>` : html`<td role="cell" colspan="4" class="says">${icon("alert")}${registry} did not answer. Read it again in a moment.</td>`}</tr>`;
  };
  const holding = rows.filter(({ answer }) => answer === "holds"), same = holding.every(({ row }) => words(row) === words(holding[0].row));
  return html`<div class="held" id="holds-${id}"><p class="held-title" id="held-${id}">What each registry holds of ${name}, read just now</p><table class="holds" role="table" aria-labelledby="held-${id}"><thead role="rowgroup"><tr role="row">${["Registry", "Holds", "Under rules", "Received", "Deletes it by"].map(head => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead><tbody role="rowgroup">${rows.map(row)}</tbody></table>
    ${same ? holding.length > 0 && html`<p class="of">The signs: ${words(holding[0].row)}</p>` : holding.map(({ registry_id, row }) => html`<p class="of">${nameOf(home, registry_id)} has: ${words(row)}</p>`)}</div>`;
};

/** Asks before it takes a question back. The guide has a button for this too. @param {Home} home @param {Ask} ask @param {string} id @param {string} [look] */
const takeBack = (home, ask, id, look) => button(id, `Take ${ask.name} back`, async () => {
  const answer = await home.takeBack(ask.id);
  return answer.ok ? `${ask.name} is being taken back. A letter that was already sent stays.` : answer;
}, { look, busy: "Taking it back…", no: "Nothing changed.", first: () => askFirst(dialogsOf(home).take_back({ ask: ask.name, registries: ask.envelopes.map(({ registry_id }) => nameOf(home, registry_id)) })) });

/** Whether this child comes from a paper. Nobody can write to such a family. @param {Home} home @param {Ask} ask */
const fromPaper = (home, { sample_id }) => home.get().samples[sample_id].source === "published";
/** What a parent can expect now. Until a letter comes it is the same for every question: this page does not learn whether a child is close, so it must not look as if it did. @param {Home} home @param {Ask} ask */
const next = (home, ask) => {
  const { id } = ask, letters = home.lettersFor(ask), paper = fromPaper(home, ask);
  return html`<section class="next" aria-labelledby="next-${id}"><h4 id="next-${id}">What happens next</h4>${letters.length ? html`
    ${letters.map(({ registry_name }) => html`<p><b>${registry_name} wrote to you.</b> A coordinator there read your signs beside those of another child, and the wishes of both families allow a first contact. The letter is under <a href="#letters">Letters</a>.</p>`)}
    ${home.envelopesOf(ask).some(({ state }) => state === "sealed") && html`<p>The other registries keep your question sealed, and compare it whenever a child joins.</p>`}` : html`
    <ol><li><b>Each registry compares</b> your signs with the children on its list, now and whenever a child joins.</li>
    <li><b>A coordinator there reads them</b> only when a child is close, and decides. You are not told, because that would say something about another child.</li>
    <li>${paper ? html`<b>No letter comes here.</b> This child is from a paper, so there is no family to write to. A real family would find it under Letters.`
      : html`<b>A letter comes here,</b> under <a href="#letters">Letters</a>, if it leads to a first contact. This page settles its terms by your <a href="#wishes">Wishes</a>, and does not ask you again.`}</li></ol>
    <p>${!paper && "Until a letter comes, "}“Received” is all that a registry says, whether a child is close or not.</p>`}</section>`;
};

/** @param {Home} home @param {Ask} ask @param {boolean} newest Of the questions that are still with the registries. */
const card = (home, ask, newest) => {
  const { samples, seen, tries } = home.get(), { id, name, sample_id, envelopes } = ask, { label, signs } = samples[sample_id], open = seen[id], gone = envelopes.every(({ state }) => state === "taken_back");
  // A child from a paper has no doctor to visit.
  const sheet = `doctor-of-${id}`, forDoctor = newest && !fromPaper(home, ask), shown = forDoctor && opened.has(sheet);
  return html`<article class="card question${gone && " gone"}" data-key="${id}" aria-labelledby="ask-${id}"><header><h3 id="ask-${id}">${name}</h3><p>${label}</p><p class="when">Sent ${when(ask.created_at)}</p></header>
    <ul class="envs" data-step="${tries && tries % 2 + 1}">${home.envelopesOf(ask).map((one, n) => envelope(home, one, n))}</ul>
    ${envelopes.filter(({ state }) => state === "refused").map(one => refusal(home, ask, one))}
    ${newest && next(home, ask)}
    <p class="of">${count(ask.signs.length, "sign")}: ${ask.signs.map(one => signs.find(({ id }) => id === one)?.plain ?? one).join("; ")}</p>
    <div class="do">${open ? button(`look-${id}`, "Hide what they hold", async () => { home.forget(id); }, { free: true, also: html`aria-expanded="true" aria-controls="holds-${id}"` })
      : button(`look-${id}`, `See what each registry holds of ${name}`, async () => { const answer = await home.look(id); return answer.ok ? undefined : answer; }, { busy: `Reading from ${count(envelopes.length, "registry", "registries")}…`, also: html`aria-expanded="false"` })}
    ${forDoctor && button(sheet, shown ? "Hide the page for the doctor" : "Show a page for the doctor", turn(sheet), { free: true, also: shown ? html`aria-expanded="true" aria-controls="sheet-${id}"` : html`aria-expanded="false"` })}
    ${!ask.taken_back_at && takeBack(home, ask, `take-back-${id}`, "link")}</div>${open && held(home, ask, open)}${shown && doctorSheet(home, ask)}</article>`;
};

const ONLY = "Only this guide knows that. A real family's page never does.";
/** Where the story of this demo goes on. It stands outside the question, because a real family's page could not know it. @param {Home} home @param {Ask} ask */
const guide = (home, ask) => {
  const { samples, registries } = home.get(), child = samples[ask.sample_id], { desk, signs, follows } = guideFor(ask, child), name = nameOf(home, desk), paper = fromPaper(home, ask), over = paper && went().includes(ask.id), asked = ask.envelopes.some(({ registry_id }) => registry_id === desk), [letter] = home.lettersFor(ask);
  const words = letter ? `This story came to its end with the letter from ${letter.registry_name}. At that desk you can still see both children side by side, and open the other family's page.`
    : over ? `The story of this child ends at ${name}'s desk. Behind a paper there is no family here, so no letter can come.`
    : !follows ? `This story is made to go on at ${name}'s desk, with ${paper ? `all ${signs} signs` : `exactly the ${signs} marked signs`}. ${asked ? "With other signs, that desk may only show one more sealed question." : `${name} was not asked.`} To follow the story, take ${ask.name} back and ask again. ${ONLY}`
    : paper ? `This child comes from a published paper, so there is no family to write to. At ${name}'s desk you can read the two lists side by side and decide. After that the desk shows what the papers say.`
    : ask.sample_id === "f2" ? `A real family would now wait. In this demo you can change seats. This boy's question stays sealed everywhere until one more child joins a list, and at ${name}'s desk you can let that happen. ${ONLY}`
    : `A real family would now wait. In this demo you can change seats and see the other side: this made-up girl's story goes on at ${name}'s desk. ${ONLY}`;
  return html`<aside class="guide" data-key="guide" aria-label="Demo guide"><p><b>Demo guide.</b> ${words}</p><div class="do">${!letter && !follows && takeBack(home, ask, `guide-${ask.id}`)}
    <details><summary class="link">${letter || over ? "All desks" : "Other desks"}${icon("down")}</summary>${follows && ask.sample_id === "f1" && html`<p>At every other desk her question stays sealed. A pair you see there belongs to another question.</p>`}<div class="desks">${registries.filter(({ id }) => letter || over || !follows || id !== desk).map(one => seat(home, one.id, `${one.name}'s desk`))}</div></details></div></aside>`;
};
/** Six envelopes that all say "Received" look like the end. So the next step stays in sight, wherever somebody reads: in the demo the other side, and then the letter. @param {Home} home @param {Ask} ask */
const goOn = (home, ask) => {
  const [letter] = home.lettersFor(ask);
  if (letter) return actionBar(`${letter.registry_name} wrote to you.`, button("read-letter", "Read the letter", async () => { home.show("letters"); }, { look: "main", free: true }));
  if (fromPaper(home, ask) && went().includes(ask.id)) return actionBar("You have seen the other side.", toNumbers());
  const { desk, follows, waits } = guideFor(ask, home.get().samples[ask.sample_id]), name = nameOf(home, desk), late = ask.envelopes.some(({ registry_id, state }) => registry_id === desk && state === "waiting");
  return follows && actionBar(waits ? `${name} does not have the question yet.${late ? " This page keeps trying." : ""}` : "Demo guide: now see the other side.", seat(home, desk, `Sit at ${name}'s desk`, { look: "main", off: waits }, () => goes(ask.id)));
};

/** @param {Home} home */
export const sentRoom = home => {
  const { asks, known, open } = home.get(), newest = asks.find(({ taken_back_at }) => !taken_back_at);
  return html`<section class="room-of home last"><div class="mid"><h2>Your questions</h2>${reading(home) ? html`<p>Reading your questions…</p>`
    : asks.length ? asks.map(ask => [card(home, ask, ask === newest), ask === newest && guide(home, ask)])
    : open && !known.asks ? stateBlock("This site did not answer.", "Check your connection, then load the page again.")
    : html`<p>No question sent yet. Tick signs and registries under <a href="#question">New question</a>.</p>`}</div></section>${!reading(home) && newest && goOn(home, newest)}`;
};
