// Where the conversation with the assistant stands: a column beside the rooms where there is space for it, else a bar at the bottom and a sheet that rises from behind it.
import { tell } from "./parts.js";

const find = (/** @type {string} */ selector) => /** @type {HTMLElement} */ (document.querySelector(selector));
const isOpen = () => find(".talk").dataset.open === "true";
const beside = () => document.documentElement.dataset.view === "rooms" && innerWidth >= 1200 && innerHeight >= 600;
/** On a phone and in a low window the open sheet covers the page. */
const covers = () => isOpen() && !beside() && (innerWidth < 900 || innerHeight < 600);
/** The first card that still waits for a yes. It is asked about first. */
const waiting = () => document.querySelector("#ns-msgs .ns-consent:has(.ns-consent-actions)");
const top = (/** @type {Element} */ element) => element.getBoundingClientRect().top;

/** What lies behind a sheet that covers the page cannot be reached until the sheet closes. A dialog can stand above both. */
const mind = () => {
  for (let at = /** @type {Element} */ (find(".talk")); at.parentElement && at !== document.body; at = at.parentElement) for (const other of at.parentElement.children) if (other !== at && other instanceof HTMLElement && !other.matches("dialog, script")) other.inert = covers();
};

/** Shows the last words, or the first card that waits, from what it asks on. In a low window the sheet scrolls as a whole, so it follows. */
const settle = () => {
  const words = find("#ns-msgs"), app = find("#agent-app"), card = waiting();
  if (card) words.scrollTop += top(card) - top(words) - 12;
  if (words.querySelector(".ns-msg.user")) app.scrollTop = words.offsetTop + words.offsetHeight + find(".base").offsetHeight - app.clientHeight;
};

/** A long answer is read from its start. The runtime leaves it at its end. */
const toStart = () => {
  const said = [...document.querySelectorAll("#ns-msgs .ns-msg.user ~ .ns-msg.bot:not(.ns-consent)")].at(-1);
  if (said && !waiting() && find(".ns-inputbar").dataset.turnActive !== "true") for (const box of [find("#ns-msgs"), find("#agent-app")]) box.scrollTop += Math.min(0, top(said) - top(box) - 12);
};

/** Opens or closes the sheet. The column beside a page is always open. @param {boolean} on */
export const showTalk = on => {
  const box = find(".talk"), button = find(".t-show"), at = document.activeElement;
  if (beside() || isOpen() === on) return;
  box.dataset.open = String(on);
  button.textContent = on ? "Hide" : "Show";
  button.setAttribute("aria-expanded", String(on));
  button.setAttribute("aria-label", `${on ? "Hide" : "Show"} the conversation`);
  mind();
  // What is hidden now cannot keep the focus. The message box and the settings stay on the bar.
  if (!on && at && box.contains(at) && !at.closest("#ns-input, #ns-send, [data-ns-slot=settings]")) button.focus();
  if (on) { settle(); toStart(); }
  // On a phone the bar has no room for this sentence.
  else if (waiting() && innerWidth < 900) tell("The assistant waits for your answer.");
};

/** Brings the first card that waits into view, and the focus with it, unless somebody is busy on a page that stays in use. */
export const nextCard = () => {
  const title = /** @type {HTMLElement | null | undefined} */ (waiting()?.querySelector(".ns-consent-title")), at = document.activeElement;
  if (!title) return false;
  showTalk(true);
  settle();
  title.tabIndex = -1;
  if (covers() || !at || at === document.body || at.closest(".talk")) title.focus({ preventScroll: true });
  return true;
};

/** Follows the keyboard of a phone: the bar stays above it, and the sheet gives up what the words can do without. */
const followKeys = () => {
  const seen = window.visualViewport, box = find(".talk"), input = find("#ns-input");
  if (!seen) return;
  let wide = 0, tall = 0;
  const look = () => {
    // Somebody who looks closer with two fingers has no keyboard in the way.
    if (seen.scale > 1.05) return;
    if (innerWidth !== wide) { wide = innerWidth; tall = 0; }
    tall = Math.max(tall, seen.height);
    const up = document.activeElement === input && seen.height < tall - 150 && matchMedia("(pointer: coarse)").matches;
    box.toggleAttribute("data-keys", up);
    box.style.setProperty("--keys", `${up ? Math.max(0, innerHeight - seen.height - seen.offsetTop) : 0}px`);
    box.style.setProperty("--seen", `${seen.height}px`);
  };
  look();
  for (const happens of ["resize", "scroll"]) seen.addEventListener(happens, look);
  for (const happens of ["focus", "blur"]) input.addEventListener(happens, look);
};

/** The runtime makes its agents, and the window that tells more about one, for a mouse only. Here a keyboard gets there and back. */
const reachAgents = () => {
  const agents = find("#ns-anodes"), more = find("#ns-modal");
  let from = 0;
  const name = () => { for (const one of agents.children) if (one instanceof HTMLElement) { one.tabIndex = 0; one.setAttribute("role", "button"); one.setAttribute("aria-haspopup", "dialog"); } };
  name();
  // The runtime makes them anew whenever one of them starts or ends its work.
  new MutationObserver(name).observe(agents, { childList: true });
  agents.addEventListener("keydown", event => {
    if (!(event.target instanceof HTMLElement) || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    event.target.click();
  });
  // A browser leaves it where it is as soon as a part of it shows.
  agents.addEventListener("focusin", ({ target }) => { if (target instanceof Element) target.scrollIntoView({ block: "nearest", inline: "nearest" }); });
  agents.addEventListener("click", event => { from = [...agents.children].findIndex(one => event.composedPath().includes(one)); });
  more.setAttribute("role", "dialog");
  more.setAttribute("aria-modal", "true");
  more.setAttribute("aria-label", "More about this agent");
  new MutationObserver(() => {
    const close = more.querySelector(".ns-modal-close"), to = more.hidden ? agents.children[from] : close;
    close?.setAttribute("aria-label", "Close");
    if (to instanceof HTMLElement) to.focus();
  }).observe(more, { attributeFilter: ["hidden"] });
  more.addEventListener("keydown", event => {
    // Its only button keeps the focus, because the page behind it is covered.
    if (event.key === "Tab") event.preventDefault();
    if (event.key === "Escape") { event.stopPropagation(); more.hidden = true; }
  });
};

/** Whether a button of the page asked for the turn that runs. Then that button says what came of it. */
let quiet = false;
/** @param {boolean} on */
export const quietTurn = on => { quiet = on; };

/** Once, as soon as the runtime has put its parts into the page. */
export const startDock = () => {
  const words = find("#ns-msgs"), input = find("#ns-input"), bar = find(".ns-inputbar");
  words.tabIndex = 0;
  words.setAttribute("role", "log");
  words.setAttribute("aria-label", "Conversation");
  input.setAttribute("aria-label", "Message to the assistant");
  document.addEventListener("click", event => {
    // The path, because a button of a card is gone by the time this hears of the press on it.
    const on = (/** @type {string} */ selector) => event.composedPath().some(part => part instanceof Element && part.matches(selector));
    if (on(".t-show")) showTalk(!isOpen());
    else if (covers() && !on(".talk, dialog")) { showTalk(false); find(".t-show").focus(); }
  });
  // Reaching the message box with the keyboard opens nothing. A press on it does, and so does a first letter.
  for (const happens of ["pointerdown", "input"]) input.addEventListener(happens, () => showTalk(true));
  document.addEventListener("keydown", ({ key, target }) => { if (key === "Escape" && isOpen() && !(target instanceof Element && target.closest("dialog"))) showTalk(false); });
  addEventListener("resize", mind);
  reachAgents();
  // In a low window they open below what is in sight.
  find(".ns-settings").addEventListener("toggle", () => find(".ns-settings[open] .ns-settings-body")?.scrollIntoView({ block: "nearest" }));
  let begun = false;
  new MutationObserver(() => {
    const said = Boolean(words.querySelector(".ns-msg.user")), start = document.querySelector(".t-knows");
    if (start instanceof HTMLDetailsElement && said !== begun) start.open = !said;
    begun = said;
    // The runtime scrolls to the end with every word of progress. A card that waits stays in view.
    if (isOpen() || waiting()) settle();
  }).observe(words, { childList: true, subtree: true });
  new MutationObserver(() => {
    if (bar.dataset.turnActive !== "false") return;
    // The runtime scrolls once more in the next picture, just before this.
    requestAnimationFrame(toStart);
    if (!quiet && !isOpen() && !beside()) tell("The assistant has answered. Open the conversation to read it.");
    quiet = false;
  }).observe(bar, { attributeFilter: ["data-turn-active"] });
  followKeys();
};
