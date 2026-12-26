// The first room of a family's home: the story, the signs that were read from it, and the registries that could be asked.
import { dialogsOf } from "../actions/family-helper.js";
import { sendToAssistant } from "./assistant.js";
import { actionBar, allHaveIt, picker, reading } from "./home-parts.js";
import { html } from "./html.js";
import { house, icon, placeOf } from "./house.js";
import { askFirst, button, count, paper, stateBlock, whenChanged, why } from "./parts.js";
import { patch } from "./patch.js";
import { pieces } from "./story.js";
import { FACTS } from "./words.js";

/** @typedef {import("./home-parts.js").Home} Home */
/** @typedef {import("./home.js").Registry} Registry */
/** @param {number} n @param {string} one */
const are = (n, one, many = `${one}s`) => `${n ? count(n, one, many) : `No ${one}`} ${n > 1 ? "are" : "is"} ticked.`;
const still = (/** @type {number[]} */ widths) => widths.map(width => html`<i class="still" style="width:${width}%"></i>`);

/** A box to tick. @param {string} id @param {boolean} on @param {boolean} off @param {(on: boolean) => void} run */
const tick = (id, on, off, run) => {
  whenChanged(id, ({ checked }) => run(checked));
  return html`<span class="tick"><input type="checkbox" id="${id}"${on && html` checked`}${off && html` disabled`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path pathLength="1" d="M5 12.5l4.6 4.6L19 7.5"/></svg></span>`;
};

/** The child whose whole story stands open on a phone. */
let whole = "";
/** @param {Home} home */
const story = home => {
  const { samples, sample } = home.get(), { story, pmid } = samples[sample];
  if (!story) return html`<div class="card sheet-of"><p>This child is described in a medical paper: ${paper(pmid ?? "")}. The signs below are the ones the paper names.</p></div>`;
  return html`<div class="card sheet-of story${whole !== sample && " folded"}"><p>${pieces(story, home.signs()).map(({ text, of }) => of.length ? html`<q data-of="${of.join(" ")}">${text}</q>` : text)}</p><div class="lines" data-own id="lines-${sample}" aria-hidden="true"></div></div>
    ${button("whole-story", whole === sample ? "Show less" : "Read the whole story", async () => { whole = whole === sample ? "" : sample; }, { look: "link unfold", free: true, also: html`aria-expanded="${String(whole === sample)}"` })}`;
};

/** The signs somebody points at, or stands on with the keyboard. The lines under their words are heavier. */
const hot = { over: "", on: "" };
/** Draws a line under every quoted word, one for each line of text, so that each can grow from its left end. It follows every drawing, and whatever moves the words. */
export const underline = () => {
  const box = document.querySelector(".story .lines"), more = /** @type {HTMLElement | null} */ (document.querySelector(".unfold")), text = box?.previousElementSibling;
  if (!box || !text) return;
  const from = box.getBoundingClientRect();
  patch(box, html`${[...text.querySelectorAll("q")].map((said, n) => [...said.getClientRects()].map(({ left, bottom, width }, line) =>
    html`<i data-key="${n}-${line}" class="${said.dataset.of?.split(" ").some(id => id === hot.over || id === hot.on) && "hot"}" style="--i:${Math.min(n, 6)};left:${left - from.left}px;top:${bottom - from.top - 3}px;width:${width}px"></i>`))}`);
  // A story that is short enough has nothing to unfold.
  if (more) more.hidden = Boolean(text.closest(".folded")) && text.scrollHeight <= text.clientHeight;
};
/** Keeps the lines where their words are, and heavier while somebody points at a sign. */
export const followWords = () => {
  const signOf = (/** @type {EventTarget | null} */ target) => target instanceof Element ? target.closest(".sign.marked")?.getAttribute("data-key") ?? "" : "";
  const point = (/** @type {"over" | "on"} */ how, /** @type {string} */ id) => { if (hot[how] === id) return; hot[how] = id; underline(); };
  addEventListener("pointerover", ({ target }) => point("over", signOf(target)));
  addEventListener("focusin", ({ target }) => point("on", signOf(target)));
  addEventListener("focusout", () => point("on", ""));
  addEventListener("resize", underline);
  document.fonts.addEventListener("loadingdone", underline);
};

/** Lets the assistant read the story, and waits no longer than until the signs are marked. It may go on talking after that. @param {Home} home */
const readStory = async home => {
  const { sample } = home.get(), marked = () => Object.values(home.get().marks[sample] ?? {}).filter(({ quote }) => quote).length;
  let stop = () => {};
  await Promise.race([sendToAssistant("Read my story and find the signs in it."), new Promise(resolve => { stop = home.subscribe(() => { if (marked()) resolve(true); }); })]);
  stop();
  // Somebody who turned to another child meanwhile reads about that one.
  if (home.get().sample !== sample) return;
  return marked() ? `The assistant marked ${count(marked(), "sign")}. Tick the ones that are right.` : { words: "The assistant could not mark the signs. Read the list and tick them yourself." };
};

/** What the list says about itself, and the one button that fits it. @param {Home} home @param {boolean} off @param {string} look */
const listTop = (home, off, look) => {
  const { samples, sample } = home.get(), signs = home.signs(), told = samples[sample].story, on = signs.filter(({ ticked }) => ticked), marked = signs.filter(({ quote }) => quote), right = told ? marked : signs, id = `signs-of-${sample}`;
  const all = (/** @type {typeof signs} */ which, /** @type {boolean} */ yes) => async () => { home.tick(which.map(({ id }) => id), yes); return are(home.ready().signs.length, "sign"); };
  return html`<div class="list-top"><p>${on.length ? are(on.length, "sign") : marked.length ? `${count(marked.length, "sign")} ${marked.length === 1 ? "is" : "are"} marked. Tick the ones that are right.` : "Tick the signs that are right. Nothing goes to a registry before you ask."}</p>
    ${off ? "" : !right.length ? button(id, "Find the signs in this story", () => readStory(home), { look, free: true, busy: "Reading the story…" })
      : right.every(({ ticked }) => ticked) ? button(id, html`Untick all<span class="vh"> signs</span>`, all(on, false), { free: true })
      : button(id, told ? `Tick the ${count(right.length, "marked sign")}` : `Tick all ${count(right.length, "sign")}`, all(right, true), { look, free: true })}</div>`;
};
/** @param {Home} home @param {ReturnType<Home["signs"]>} signs @param {boolean} off */
const list = (home, signs, off) => html`<ul class="signs-of">${signs.map(({ id, plain, quote, ticked }) => html`<li class="sign${quote && " marked"}" data-key="${id}"><label>${tick(`sign-${id}`, ticked, off, on => home.tick(id, on))}<span><b>${plain}</b>${quote && html` <span class="from">from <q>${quote}</q></span>`}</span></label></li>`)}</ul>`;

/** Enough signs are ticked, and no registry yet. @param {Home} home */
const wantsRegistries = home => { const { signs: { length: n }, registries } = home.ready(); return n >= 4 && n <= 12 && !registries.length; };
/** The child whose page led somebody down to the registries. From there on the table asks for a choice, and no longer the bar. */
let led = "";
/** Several registries with one press. @param {Home} home @param {Registry[]} near Those that answer. @param {boolean} off */
const quick = (home, near, off) => {
  const inside = near.filter(({ policy }) => policy?.facts.shares_outside === "never");
  const only = (/** @type {Registry[]} */ which) => async () => { home.chooseOnly(which.map(({ id }) => id)); return are(which.length, "registry", "registries"); };
  return html`${button("all-registries", html`Tick all ${near.length}<span class="vh"> registries</span>`, only(near), { look: wantsRegistries(home) && led === home.get().sample ? "main" : "", free: true, off })}
    ${inside.length > 0 && inside.length < near.length && button("inside-registries", `Tick the ${inside.length} that share${inside.length === 1 ? "s" : ""} with nobody outside`, only(inside), { free: true, off })}
    ${button("no-registries", html`Untick all<span class="vh"> registries</span>`, only([]), { free: true, off: off || !home.chosen().length })}`;
};

/** What more than half of the registries have in common, fact by fact. Whoever differs from that is marked. @param {Registry[]} near */
const usual = near => FACTS.map(([, words]) => { const all = near.map(({ policy }) => words(policy)); return all.find(one => all.filter(other => other === one).length > all.length / 2); });
/** @param {Home} home @param {Registry} registry @param {ReturnType<typeof usual>} common @param {boolean} off */
const row = (home, { id, name, origin, policy, before }, common, off) => html`<tr role="row" data-key="${id}" class="${!policy && "away"}"><th scope="row" role="rowheader"><label>${policy ? tick(`registry-${id}`, home.chosen().includes(id), off, on => home.choose(id, on)) : html`<span class="tick"></span>`}${house(placeOf(name), { size: "s" })}<b>${name}</b></label>
  ${policy && html`<a class="link small" href="${origin}" target="_blank" rel="noopener">Read all rules<span class="vh"> of ${name} (opens in a new tab)</span>${icon("out")}</a>`}</th>
  ${!policy ? html`<td role="cell" colspan="${FACTS.length}" class="says">${icon("alert")}<span>${name} does not answer right now.</span></td>` : FACTS.map(([head, words], n) => {
    const value = words(policy), was = before && words(before), odd = common[n] && value !== common[n], changed = was && was !== value;
    return html`<td role="cell" data-label="${head}" class="${odd && "odd"}${changed && " changed"}"><span>${odd && icon("alert")}<span>${value}${odd && html`<span class="vh">, different from the others</span>`}${changed && html` <span class="was-rule">was ${was}</span>`}</span></span></td>`;
  })}</tr>`;
/** What stands there until the registries have answered. Six of them belong to this demo. */
const empty = Array.from({ length: 6 }, (_, n) => html`<tr role="row" class="loading"><th scope="row" role="rowheader"><label><span class="tick"></span>${house("extra", { size: "s" })}<i class="still"></i></label></th>${FACTS.map(([head]) => html`<td role="cell" data-label="${head}"><i class="still"></i></td>`)}</tr>`);
/** @param {Home} home @param {boolean} off */
const registriesOf = (home, off) => {
  const { registries, open } = home.get(), near = registries.filter(({ policy }) => policy), common = usual(near);
  if (!registries.length && open) return stateBlock("This site did not answer.", "Check your connection, then load the page again.", "");
  if (registries.length && !near.length) return stateBlock("The registries do not answer right now.", "This page keeps trying.", "");
  return html`<div class="quick">${near.length > 0 && quick(home, near, off)}</div>
    <div class="card regs-card"><table class="regs" role="table" aria-label="The rules of each registry"${!registries.length && html` aria-busy="true"`}><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Registry</th>${FACTS.map(([head]) => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead>
    <tbody role="rowgroup">${registries.length ? registries.map(one => row(home, one, common, off)) : empty}</tbody></table></div>`;
};

/** What is still missing before the question can be sent, or nothing. @param {Home} home */
const missing = home => {
  const { signs: { length: n } } = home.ready(), going = home.get().registries.flatMap(({ id, name, policy }) => policy && home.chosen().includes(id) ? [{ name, needs: policy.min_signs }] : []), most = going.toSorted((a, b) => b.needs - a.needs)[0];
  return n > 12 ? `A question holds at most 12 signs. You ticked ${n}.`
    : n >= 4 && !most ? `${n} signs ticked. Tick at least one registry.`
    : !n || !most ? "Tick at least 4 signs and one registry first."
    : most.needs > n ? `${most.name} needs ${most.needs} signs. You ticked ${n}.` : "";
};
/** The registries stand below the signs, out of sight for whoever has just ticked them. @param {Home} home */
const toRegistries = home => async () => {
  led = home.get().sample;
  const heading = /** @type {HTMLElement} */ (document.getElementById("the-registries"));
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView();
};
/** Why the last question did not leave, and which ticks it was about. Once they change, it is no longer true. */
let failure = { of: "", words: "" };
/** @param {Home} home */
const bar = home => {
  const asked = home.locked(), question = home.question(), { signs: { length: n }, registries: { length: m } } = question, many = count(m, "registry", "registries"), of = JSON.stringify(question), lacks = missing(home), failed = !lacks && failure.of === of;
  if (asked) return actionBar(`${asked.name} is with ${count(asked.envelopes.length, "registry", "registries")}. Take it back before you ask again.`, html`<a class="link" href="#sent">See ${asked.name}</a>`);
  if (wantsRegistries(home) && home.get().registries.some(({ policy }) => policy)) return actionBar(lacks, button("to-registries", "Choose the registries", toRegistries(home), { look: led === home.get().sample ? "" : "main", free: true }));
  return actionBar(lacks || (failed ? failure.words : `${count(n, "sign")} to ${many}`), button("ask", lacks ? "Ask the registries" : `Ask ${many} about ${count(n, "sign")}`, async () => {
    const answer = await home.ask(question), ask = home.get().asks.find(({ id }) => id === answer.id);
    if (!ask) { failure = { of, words: why(answer) }; return answer; }
    // The envelopes close before the parent's eyes, so only a screen reader has to hear it.
    return ask.envelopes.every(({ state }) => state === "sealed") ? { ok: true, beside: true, words: allHaveIt(home, ask) } : "Your question is on its way. Its state is under Sent.";
  }, { look: lacks ? "" : "main", off: Boolean(lacks), busy: "Sending…", no: "Nothing was sent. Your ticks are still here.", first: () => { failure = { of: "", words: "" }; return askFirst(dialogsOf(home).ask_registries(question)); } }), { bad: failed, shy: !n && !home.chosen().length });
};

/** @param {Home} home */
export const questionRoom = home => {
  const waits = reading(home), off = Boolean(home.locked()), signs = home.signs(), marked = signs.filter(({ quote }) => quote), rest = signs.filter(({ quote }) => !quote);
  return html`<section class="room-of home"><div class="mid">${picker(home)}
    <div class="cols${home.get().fresh && " fresh"}"><div class="tale"><h2>The story</h2>${waits ? html`<div class="card sheet-of story" aria-busy="true">${still([96, 88, 93, 70, 90, 84, 40])}</div>` : story(home)}</div>
    <div><h2>The signs</h2>${waits ? html`<div class="list-top" aria-busy="true">${still([80, 60, 72, 54, 66])}</div>` : [listTop(home, off, home.ready().signs.length < 4 ? "main" : ""), marked.length > 0 && [list(home, marked, off), rest.length > 0 && html`<h3>Other signs you can tick</h3>`], rest.length > 0 && list(home, rest, off)]}</div></div></div></section>
  <section class="room-of reg last"><div class="mid"><h2 id="the-registries">The registries</h2>${registriesOf(home, off)}</div></section>${!waits && bar(home)}`;
};
