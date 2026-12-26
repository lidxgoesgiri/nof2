import { LONGEST } from "./api.js";
import { nextCard, quietTurn, startDock } from "./dock.js";
import { html } from "./html.js";
import { icon } from "./house.js";
import { raiseLimits } from "./limits.js";
import { askFirst } from "./parts.js";
import { patch } from "./patch.js";

const find = (/** @type {string} */ selector) => /** @type {HTMLElement} */ (document.querySelector(selector));
/** After an answer the focus goes back to the conversation. On a phone the message box would bring up the keyboard. */
const inChat = () => { if (!document.activeElement || document.activeElement === document.body) find(matchMedia("(pointer: coarse)").matches ? "#ns-msgs" : "#ns-input")?.focus(); };

/**
 * A card asks before an agent of another site is called. It has no role of its own, so this names it.
 * The runtime cuts a long request off without a sign. Nobody can say yes to what they do not see, so this puts all of it on the card.
 * @param {string} [request]
 */
const nameCard = request => {
  const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1), title = card?.querySelector(".ns-consent-title"), words = card?.querySelector(".ns-consent-req");
  if (words) words.textContent = `“${request}”`;
  card?.setAttribute("role", "group");
  card?.setAttribute("aria-label", title?.textContent ?? "");
};

/** Whether somebody answers here, once that is known. */
const { promise: answers, resolve: known } = Promise.withResolvers();
/** Waits for a turn to run, or to be over. False when that takes too long. @param {boolean} runs @param {number} limit In milliseconds. @returns {Promise<boolean>} */
const turn = (runs, limit) => new Promise(resolve => {
  const bar = find(".ns-inputbar"), look = () => { if (bar.dataset.turnActive === String(runs)) end(true); }, watch = new MutationObserver(look), late = setTimeout(() => end(false), limit);
  const end = (/** @type {boolean} */ yes) => { watch.disconnect(); clearTimeout(late); resolve(yes); };
  watch.observe(bar, { attributeFilter: ["data-turn-active"] });
  look();
});
/** Asks the assistant something as if somebody had typed it. What somebody is writing there stays. @param {string} words Resolves to whether a turn runs now. */
const ask = async words => {
  const input = /** @type {HTMLInputElement} */ (find("#ns-input")), draft = input.value;
  input.value = words;
  find("#ns-send").click();
  // The runtime empties the box when the turn begins, which is not at once.
  const began = await turn(true, 10_000);
  if (draft && ["", words].includes(input.value)) input.value = draft;
  return began;
};
/** Lets a button of the page ask the assistant for something, and waits until it is done. False when nobody answers. @param {string} words */
export const sendToAssistant = async words => {
  // A runtime that hangs never tells whether somebody answers.
  const somebody = await Promise.race([answers, new Promise(resolve => { setTimeout(resolve, LONGEST, false); })]);
  // What is said during a turn only guides that turn, so this waits for its own.
  if (!somebody || !await turn(false, 60_000)) return false;
  quietTurn(true);
  const began = await ask(words);
  if (!began) quietTurn(false);
  return began && await turn(false, 120_000);
};

/** Who answers here, first in one sentence, then the rest of it for where there is room. @param {any} engine @returns {[string, string?]} */
const whoAnswers = engine => engine.mockLLM ? ["A script on this site answers."]
  : engine.publisherFundedLLM ? ["A language model that this site pays for answers."]
  : engine.byokKey && engine.byokKey !== "demo" ? ["Your own AI key answers.", "Your messages go straight to the provider you chose."]
  : ["The assistant needs your own AI provider key.", "Add it under AI model settings. Everything else on this page works without it."];
/** @param {string} now */
const say = (now, rest = "") => { find(".t-now").textContent = now; find(".t-rest").textContent = rest; };

/** The questions this network suggests. A press on one asks it. @param {string[]} queries @param {boolean} script */
const startWith = (queries, script) => {
  const box = find(".t-knows");
  patch(box, html`<summary>${script ? html`<span class="long">The script knows ${queries.length === 1 ? "this question" : `these ${queries.length} questions`}</span><span class="short">What it knows</span>` : "Suggested questions"}${icon("down")}</summary><div class="suggestions" role="group" aria-label="Questions to start with">${queries.map(words => html`<button type="button">${words}</button>`)}</div>`);
  box.hidden = false;
  box.addEventListener("click", ({ target }) => {
    if (!(target instanceof HTMLButtonElement)) return;
    /** @type {HTMLDetailsElement} */ (box).open = false;
    ask(target.textContent);
  });
};

/**
 * Puts the contest's runtime into this page. Its own page template does the same with a class; this is the part these pages need.
 * @param {string} greeting What the assistant can do here. @param {Record<string, (args: any) => import("./parts.js").Asking>} dialogs What to ask before an action that cannot be undone. @param {boolean} [rest] Whether the page itself works.
 */
export const startAssistant = async (greeting, dialogs = {}, rest = true) => {
  const box = find("#assistant"), folder = new URL("../", import.meta.url), ours = (/** @type {any} */ item) => item.origin === folder.origin && Object.hasOwn(dialogs, item.action);
  try {
    // Loaded here, so that a runtime that is missing is reported too.
    const { boot } = await import("../runtime/index.js"), { engine } = await boot("#agent-app", { originUrl: folder.href, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", folder).href });
    const review = engine.onActionConfirm, consent = engine.onConsent, script = engine.mockLLM, first = document.querySelector("#ns-msgs .ns-msg.bot"), note = find(".assistant-note");
    raiseLimits(engine);
    engine.onActionConfirm = async (/** @type {any[]} */ items) => {
      // This page shows one action at a time, word for word. Bundled with others, it would lose that.
      if (items.length > 1 && items.some(ours)) throw new Error("Nothing ran. An action that cannot be undone needs its own confirmation, so call it on its own.");
      const [item] = items, yes = ours(item) ? await askFirst({ ...dialogs[item.action](item.arguments), exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}` }) : await review(items);
      inChat();
      return yes;
    };
    engine.onConsent = async (/** @type {any} */ info) => {
      const answer = consent(info);
      nameCard(info.requestText);
      nextCard();
      const decision = await answer;
      if (!nextCard()) inChat();
      return decision;
    };
    note.hidden = false;
    find(".ns-settings-body").prepend(note);
    // What it can do on this page, action by action. The runtime puts this list above the conversation, where it takes the room of a message.
    find(".ns-settings-body").append(find(".ns-action-status"));
    say(...whoAnswers(engine));
    const somebody = Boolean(engine.mockLLM || engine.publisherFundedLLM || (engine.byokKey && engine.byokKey !== "demo"));
    if (somebody) {
      if (first) first.textContent = greeting;
      startWith(engine.top.manifest.networks[0].sample_queries, script);
    }
    startDock();
    delete box.dataset.state;
    known(somebody);
  } catch (error) {
    box.dataset.state = "failed";
    known(false);
    say(`The assistant could not load.${rest ? " Everything on this page also works without it." : ""}`);
    console.error("The assistant did not start", error);
  }
};
