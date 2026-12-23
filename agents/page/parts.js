// The parts every page is drawn with, and what happens when somebody presses one of them.
import { html } from "./html.js";
import { house, wideFlap } from "./house.js";
import { patch } from "./patch.js";

/** @typedef {import("./html.js").Markup} Markup */

/** Which place this page belongs to, such as "dahlia". The build wrote it down. */
export const place = () => document.body.dataset.place ?? "extra";
/** @param {number} n @param {string} one */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Says what happened, to the eye and to a screen reader. @param {string} words @param {{ bad?: boolean, withPage?: boolean }} [as] `withPage`: it is about the page that just opened, not about a press. */
export const tell = (words, { bad = false, withPage = false } = {}) => {
  const news = /** @type {HTMLElement} */ (document.querySelector("#news"));
  news.closest(".news")?.classList.toggle("bad", bad);
  news.closest(".news-line")?.classList.toggle("with-page", withPage);
  news.textContent = words;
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

/** @typedef {{ busy?: string, first?: () => Promise<boolean>, no?: string }} Step `busy`: its words while it runs. `first` asks before it runs, and `no` is what the page says when the answer is no. */
/** What each button does, by its id: a page is drawn as text, which cannot hold a function. @type {Map<string, Step & { run: () => Promise<any> }>} */
const STEPS = new Map();
/** @param {string} id Names what the button is about too, such as a pair. A press that waited must not land on the next one. @param {() => Promise<any>} run Returns what to say, or an answer that says no. @param {Step} [step] */
export const whenPressed = (id, run, step = {}) => { STEPS.set(id, { ...step, run }); };

/** The step that runs now. @type {{ id: string, over: Promise<any> } | null} */
let running = null;
let redraw = () => {};
/**
 * One thing at a time: a second press on the same button does nothing. A press on another one waits for its turn,
 * because the page can show the next button before the last step is over.
 * @param {string} id
 */
const press = async id => {
  const step = STEPS.get(id);
  if (!step || running?.id === id) return;
  if (running) { await running.over; document.getElementById(id)?.click(); return; }
  if (step.first && !await step.first()) { if (step.no) tell(step.no); return; }
  const { promise: over, resolve: end } = Promise.withResolvers(), slow = setTimeout(() => tell("Still working. This can take up to 10 seconds."), 3_000);
  running = { id, over };
  tell("");
  if (step.busy) redraw();
  try {
    const said = await step.run();
    if (said) typeof said === "string" ? tell(said) : tell(why(said), { bad: true });
  } finally {
    clearTimeout(slow);
    running = null;
    end(undefined);
    redraw();
  }
};
/** Lets the buttons of this page work. @param {() => void} show Draws the page again. */
export const listen = show => {
  redraw = show;
  document.addEventListener("click", event => {
    const at = event.target instanceof Element ? event.target.closest("button[id]") : null;
    if (at) press(at.id);
  });
};

/**
 * A button and what it does. While it runs, its words say so, and it keeps its width.
 * @param {string} id @param {string} words @param {() => Promise<any>} run
 * @param {Step & { look?: "main" | "link" | "", off?: boolean, pre?: Markup }} [as] `look`: marigold, or only words. `off`: it cannot be used now, and the page says why beside it.
 */
export const button = (id, words, run, { look = "", off = false, pre, ...step } = {}) => {
  whenPressed(id, run, step);
  const busy = step.busy && running?.id === id;
  return html`<button type="button" id="${id}" class="${look === "link" ? "link" : `btn ${look}`}"${off && html` disabled`}${busy && html` aria-busy="true"`}>${busy ? html`<span class="was" aria-hidden="true">${pre}${words}</span><span>${step.busy}</span>` : [pre, words]}</button>`;
};

/** What stands where a page's content cannot. @param {string} title @param {string} [words] */
export const stateBlock = (title, words) => html`<section class="state-block">${house(place(), { fold: .3 })}<div><h2>${title}</h2>${words && html`<p>${words}</p>`}${button("load-again", "Load the page again", async () => { location.reload(); }, { look: "main" })}</div></section>`;
/** @param {...any} inside */
export const room = (...inside) => html`<section class="room-of ${place().startsWith("home-") ? "home" : "reg"} last"><div class="mid">${inside}</div></section>`;
/** What a page shows when it could not even begin. @param {Parameters<typeof why>[0]} answer */
export const stuck = answer => { const [title, ...words] = why(answer, "load the page again").split(/(?<=\.) /); return room(stateBlock(title, words.join(" "))); };

/**
 * Asks before something that cannot be undone. It starts on the heading, which Enter cannot press, so a stray Enter confirms nothing.
 * @param {{ title: string, sentence: string, details?: Record<string, string>, confirm: string, decline: string, exact?: string }} content @returns {Promise<boolean>}
 */
export const askFirst = ({ title, sentence, details = {}, confirm, decline, exact }) => new Promise(resolve => {
  // One that is still fading away has had its answer.
  document.querySelectorAll(".ask:not([open])").forEach(one => one.remove());
  const dialog = document.createElement("dialog"), list = Object.entries(details);
  dialog.className = "ask";
  dialog.setAttribute("aria-label", title);
  patch(dialog, html`${wideFlap(place())}<div class="page"><div class="roll"><h2 tabindex="-1" autofocus>${title}</h2><p>${sentence}</p>
    ${list.length > 0 && html`<dl>${list.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`}
    ${exact && html`<details><summary class="link">Technical details</summary><pre>${exact}</pre></details>`}</div>
    <form method="dialog" class="feet"><button value="confirm" class="btn main">${confirm}</button><button value="decline" class="link">${decline}</button></form></div>`);
  dialog.addEventListener("close", async () => {
    resolve(dialog.returnValue === "confirm");
    await Promise.allSettled(dialog.getAnimations().map(({ finished }) => finished));
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
});
