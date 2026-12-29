// The parts every page is drawn with, and what happens when somebody presses one of them.
import { LONGEST } from "./api.js";
import { html } from "./html.js";
import { house, icon, wideFlap } from "./house.js";
import { patch } from "./patch.js";

/** @typedef {import("./html.js").Markup} Markup */

/** Which place this page belongs to, such as "dahlia". The build wrote it down. */
export const place = () => document.body.dataset.place ?? "extra";
/** @param {number} n @param {string} one */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const news = () => /** @type {HTMLElement} */ (document.querySelector("#news"));
/** Says what happened, to the eye and to a screen reader. @param {string} words @param {{ bad?: boolean, withPage?: boolean, beside?: boolean }} [as] `withPage`: it is about the page that just opened, not about a press. `beside`: it stands beside the button too, so only a screen reader needs it from here. */
export const tell = (words, { bad = false, withPage = false, beside = false } = {}) => {
  const line = news().closest(".news-line")?.classList;
  news().closest(".news")?.classList.toggle("bad", bad);
  line?.toggle("with-page", withPage);
  line?.toggle("beside", beside);
  news().textContent = words;
};

/** What went wrong and what to do next, by the reason a server or the page itself gives. @type {Record<string, string>} */
const WHY = {
  "no-seat": "This visit is over. Load the page again to open a new one.",
  "already-asked": "This child already has an open question. Take it back under Sent before you ask again.",
  "verdict-needed": "Decide on this pair first. The three buttons are under Your verdict.",
  "already-decided": "You already decided on this pair, and a verdict in this review cannot be changed.",
  "contact-exists": "This pair already has a contact, so the verdict stays as it is. The contact is shown below.",
  "published-child": "A child from a paper has no family to contact here.",
  "terms-not-accepted": "Both homes have to accept the same terms before a letter can go out. Ask them about the next package.",
  "letter-changed": "The letter was already sent. Load the page again to see where it is.",
  "already-sent": "The letter was already sent. Load the page again to see where it is.",
  "contact-closed": "This contact is closed, so nothing more can be sent.",
  "taken-back": "You already took this question back, so it cannot be sent again. Ask a new one under New question.",
  "door-closed": "This home has closed its door for this pair, so it gives no answer any more.",
  "too-many-proposals": "This home has answered as many packages as it takes for one contact. You can end the contact without a letter.",
  no_open_contact: "There is no open contact for this pair any more.",
  no_such_pair: "This pair is no longer on the desk. The family may have taken its question back.",
  not_settled: "Both homes have to accept the same terms before a letter can go out.",
};
/** @param {{ reason?: string, retry_after?: number }} answer @param {"press the button again" | "load the page again"} [again] What there is to try once more. */
export const why = ({ reason = "", retry_after }, again = "press the button again") => {
  if (reason === "offline") return again === "load the page again" ? "This site did not answer. Check your connection, then load the page again." : "Nothing changed on this page. This site did not answer. Check your connection and press the button again.";
  if (reason === "rate-limited") return `Too many requests from here. ${retry_after ? `You can go on in ${count(Math.ceil(retry_after / 60), "minute")}.` : `Wait a few minutes, then ${again}.`}`;
  if (reason === "unavailable") return `This is not available right now. Wait a minute, then ${again}.`;
  return WHY[reason] ?? "Something went wrong on our side. Load the page again to see what was kept, then repeat the step.";
};

/**
 * @typedef {{ busy?: string, first?: () => Promise<boolean>, no?: string, free?: boolean }} Step `busy`: its words while it runs. `first` asks before it runs, and `no` is what the page says when the answer is no.
 *   `free`: it sends nothing that another step could get in the way of, so it waits for none and none waits for it.
 */
/** What each button does, by its id: a page is drawn as text, which cannot hold a function. @type {Map<string, Step & { run: () => Promise<any> }>} */
const STEPS = new Map();
/** What each box and each list does when somebody chooses in it. @type {Map<string, (at: any) => void>} */
const CHOICES = new Map();
/** @param {string} id Names what the button is about too, such as a pair. A press that waited must not land on the next one. @param {() => Promise<any>} run Returns what to say, or an answer: `words` in it say why, instead of the usual ones, and `beside` puts them beside the button. @param {Step} [step] */
export const whenPressed = (id, run, step = {}) => { STEPS.set(id, { ...step, run }); };
/** @param {string} id @param {(at: any) => void} run Gets the box or the list, as it stands now. */
export const whenChanged = (id, run) => { CHOICES.set(id, run); };

/** What went wrong with the last step, when the page says it beside the button. */
let wrong = { id: "", words: "" };
/** Written for the eye, because the news already told a screen reader. @param {...string} ids The buttons it stands beside. */
export const wentWrong = (...ids) => ids.includes(wrong.id) && html`<p class="error" aria-hidden="true">${icon("alert")}<span>${wrong.words}</span></p>`;

/** Whether at least this many pixels of something can be seen, or all of it: neither the header nor a bar covers that. @param {Element} one */
const shows = (one, least = Infinity) => {
  const { top, bottom } = one.getBoundingClientRect(), { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(document.documentElement);
  return Math.min(bottom, innerHeight - parseFloat(scrollPaddingBottom)) - Math.max(top, parseFloat(scrollPaddingTop)) >= Math.min(least, bottom - top) - 1;
};
/**
 * A step can take the pressed button away, and much of what stood above it. Then the page shows what came of it: the next button of that part, under as
 * much of the answer as there is room for, or else that part from its heading on. What a button only opened comes into sight from its beginning.
 * @param {string} id @param {Element | null} part The pair or the question that the button belonged to.
 */
const showWhatCame = (id, part) => {
  const button = document.getElementById(id), opened = document.getElementById(button?.getAttribute("aria-controls") ?? ""), next = (part?.isConnected ? part : document.getElementById("panel"))?.querySelector(".btn.main");
  if (opened) { if (!shows(opened, 200)) opened.scrollIntoView(); return; }
  const at = next ?? (part?.contains(document.activeElement) ? document.activeElement : null);
  // What stands in the bar of a room is in sight already. The pressed button can also be the next one: then the answer came above it, and moved it down.
  if ((!button || button === next) && at && !at.closest(".act") && !shows(at)) at.scrollIntoView({ block: next ? "end" : "start" });
};

/** The steps that run now, by their button. @type {Map<string, { over: Promise<any>, free?: boolean }>} */
const running = new Map();
/** The buttons whose press waits for another step, or for a yes. @type {Set<string>} */
const waiting = new Set();
/** How often somebody went on with Tab. */
let tabs = 0;
let redraw = () => {};
/** What the page says while somebody waits. Afterwards it is no longer true. */
const SLOW = `Still working. This can take up to ${LONGEST / 1_000} seconds.`, NEXT = "The page is still busy with the last step. This one comes next.";
/**
 * One thing at a time: a second press on the same button does nothing. A press on another one says that it waits for its turn,
 * because the page can show the next button before the last step is over.
 * @param {string} id
 */
const press = async id => {
  const step = STEPS.get(id);
  if (!step || running.has(id) || waiting.has(id)) return;
  const before = !step.free && [...running.values()].find(({ free }) => !free);
  waiting.add(id);
  if (before) { tell(NEXT); await before.over; waiting.delete(id); document.getElementById(id)?.click(); return; }
  const yes = !step.first || await step.first();
  waiting.delete(id);
  if (!yes) { if (step.no) tell(step.no); return; }
  const part = document.getElementById(id)?.closest("li, article") ?? null, { promise: over, resolve: end } = Promise.withResolvers(), here = tabs, slow = step.free ? undefined : setTimeout(() => tell(SLOW), 3_000);
  running.set(id, { over, free: step.free });
  wrong = { id: "", words: "" };
  tell("");
  if (step.busy) redraw();
  try {
    const said = await step.run();
    if (said) {
      const { ok = false, beside = false, words = why(said) } = typeof said === "string" ? { ok: true, words: said } : said;
      if (!ok && beside) wrong = { id, words };
      tell(words, { bad: !ok, beside });
    }
  } finally {
    clearTimeout(slow);
    if ([SLOW, NEXT].includes(news().textContent ?? "")) tell("");
    running.delete(id);
    end(undefined);
    redraw();
    // The page can show the answer before the step is over. Who has gone on with Tab by then keeps in sight what they reached.
    if (tabs === here) showWhatCame(id, part);
  }
};
/** Lets the buttons and the boxes of this page work. @param {() => void} show Draws the page again. */
export const listen = show => {
  redraw = show;
  document.addEventListener("click", event => {
    // The second click of a double click is no second wish. By then another button can stand in the same place.
    const at = event.detail < 2 && event.target instanceof Element ? event.target.closest("button[id]") : null;
    if (at) press(at.id);
  });
  document.addEventListener("keydown", ({ key }) => { if (key === "Tab") tabs += 1; });
  document.addEventListener("change", ({ target }) => {
    const run = target instanceof Element && CHOICES.get(target.id);
    if (!run) return;
    tell("");
    run(target);
  });
};

/**
 * A button and what it does. While it runs, its words say so, and it keeps its width.
 * @param {string} id @param {string | Markup} words @param {() => Promise<any>} run
 * @param {Step & { look?: string, off?: boolean, pre?: Markup, also?: Markup }} [as] `look`: "main" is marigold, "link" is only words. `off`: it cannot be used now, and the page says why beside it. `also`: more of its attributes.
 */
export const button = (id, words, run, { look = "", off = false, pre, also, ...step } = {}) => {
  whenPressed(id, run, step);
  const busy = step.busy && running.has(id);
  return html`<button type="button" id="${id}" class="${look.startsWith("link") ? look : `btn ${look}`}"${off && html` disabled`}${busy && html` aria-busy="true"`}${also && html` ${also}`}>${busy ? html`<span class="was" aria-hidden="true">${pre}${words}</span><span>${step.busy}</span>` : [pre, words]}</button>`;
};

/** A button that changes seats carries the house it leads to. @param {(to: string) => Promise<import("./api.js").Answer>} pass Makes the link into the same demo world. @param {string} to @param {string} at The place whose house it is. @param {string} words @param {{ look?: string, off?: boolean }} [as] */
export const seat = (pass, to, at, words, { look = "", off = false } = {}) => button(`seat-${to}`, words, async () => {
  const answer = await pass(to);
  if (answer.ok) { location.assign(answer.url); return "Opening the other page…"; }
  return answer.reason === "no-seat" || answer.reason === "rate-limited" ? answer : { words: "This link could not be made. Press again." };
}, { look: `${look} seat`, off, busy: "Opening the other page…", pre: house(at, { size: "xs" }) });

/** A part of the asking family's page, where the demo began. This browser has a seat there already, so the address is enough. @param {string} part */
export const atHome = part => new URL(part, /** @type {HTMLAnchorElement} */ (document.querySelector(".brand")).href).href;
/** Where the demo ends: on the front page, where the numbers stand. */
export const toNumbers = (look = "main") => html`<a class="btn ${look}" href="${atHome("#measured")}">See what we measured</a>`;

/** A link to a paper. It opens beside this page, because Back would bring the page without what somebody ticked or wrote. @param {string} pmid */
export const paper = pmid => html`<a href="https://pubmed.ncbi.nlm.nih.gov/${pmid}/" target="_blank" rel="noopener">PubMed ${pmid}<span class="vh"> (opens in a new tab)</span>${icon("out")}</a>`;

/** What stands where a page's content cannot. @param {string} title @param {string} [words] @param {string} [look] Whether its button is the one that waits for somebody. */
export const stateBlock = (title, words, look = "main") => html`<section class="state-block">${house(place(), { fold: .3 })}<div><h2>${title}</h2>${words && html`<p>${words}</p>`}${button("load-again", "Load the page again", async () => { location.reload(); }, { look })}</div></section>`;
/** @param {...any} inside */
export const room = (...inside) => html`<section class="room-of ${place().startsWith("home-") ? "home" : "reg"} last"><div class="mid">${inside}</div></section>`;
/** What a page shows when it could not even begin. @param {Parameters<typeof why>[0]} answer */
export const stuck = answer => { const [title, ...words] = why(answer, "load the page again").split(/(?<=\.) /); return room(stateBlock(title, words.join(" "))); };

/**
 * Asks before something that cannot be undone. It starts on the heading, which Enter cannot press, so a stray Enter confirms nothing.
 * @typedef {{ title: string, sentence: string, lists?: [string, string[]][], to?: string, about?: [title: string, words: string, lead: string], details?: Record<string, string>, warning?: string, confirm?: string, decline: string }} Asking `about`: the details are a part of their own, with a title and what they are for. Where a window has no room for them, the button first leads there, and says so. Without `confirm` there is only something to read.
 * @param {Asking & { exact?: string }} content @returns {Promise<boolean>}
 */
export const askFirst = ({ title, sentence, lists = [], to, about, details = {}, warning, confirm, decline, exact }) => new Promise(resolve => {
  // One that is still fading away has had its answer.
  document.querySelectorAll(".ask:not([open])").forEach(one => one.remove());
  const dialog = document.createElement("dialog"), list = Object.entries(details), rows = list.length > 0 && html`<dl>${list.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
  dialog.className = `ask${about ? " spread" : ""}`;
  dialog.setAttribute("aria-label", title);
  patch(dialog, html`${wideFlap(place())}<div class="page"><div class="roll"><div class="leaves"><h2 tabindex="-1" autofocus>${title}</h2><p>${sentence}</p>${to && html`<p>${to}</p>`}
    ${lists.length > 0 && html`<div class="two">${lists.map(([head, items]) => html`<div><h3>${head}</h3><ul>${items.map(item => html`<li>${item}</li>`)}</ul></div>`)}</div>`}${!about && rows}</div>
    ${about && html`<div class="answers"><h3 tabindex="-1">${about[0]}</h3><p>${about[1]}</p>${rows}</div>`}
    ${warning && html`<p class="error">${icon("alert")}<span>Please note: ${warning}</span></p>`}
    ${exact && html`<details><summary class="link">Technical details</summary><pre>${exact}</pre></details>`}</div>
    <form method="dialog" class="feet">${confirm && html`<button value="confirm" class="btn main">${confirm}</button>`}<button value="decline" class="${confirm ? "link" : "btn"}">${decline}</button></form></div>`);
  dialog.addEventListener("close", async () => {
    resolve(dialog.returnValue === "confirm");
    await Promise.allSettled(dialog.getAnimations().map(({ finished }) => finished));
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  if (about && confirm) leadTo(dialog, about[2], confirm);
});

/** How much of a part has to be in sight to count as shown. */
const SHOWN = .6;
/** Nobody says yes to what the window did not show: the button leads there first. @param {HTMLDialogElement} dialog @param {string} lead @param {string} confirm */
const leadTo = (dialog, lead, confirm) => {
  const [yes, part, roll] = [".main", ".answers", ".roll"].map(one => /** @type {HTMLElement} */ (dialog.querySelector(one))), { top, height } = part.getBoundingClientRect();
  if (roll.getBoundingClientRect().bottom - top >= SHOWN * height) return;
  const say = (/** @type {string} */ words, /** @type {(() => void) | null} */ run) => { yes.textContent = words; yes.setAttribute("type", run ? "button" : "submit"); yes.onclick = run; };
  // Not at once: the second tap of a double tap would land on it.
  const shown = () => { watch.disconnect(); setTimeout(say, 600, confirm, null); };
  const watch = new IntersectionObserver(seen => { if (seen.some(({ intersectionRatio }) => intersectionRatio >= SHOWN)) shown(); }, { root: roll, threshold: SHOWN });
  say(lead, () => { part.scrollIntoView(); /** @type {HTMLElement} */ (part.firstElementChild).focus({ preventScroll: true }); shown(); });
  watch.observe(part);
};
