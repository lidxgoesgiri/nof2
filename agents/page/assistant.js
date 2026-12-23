import { raiseLimits } from "./limits.js";
import { el } from "./panel.js";
import { askFirst } from "./parts.js";

/** @typedef {{ title: string, sentence: string, details: Record<string, string>, confirm: string, decline: string }} Dialog */

const inChat = () => { if (!document.activeElement || document.activeElement === document.body) /** @type {HTMLElement | null} */ (document.querySelector("#ns-input"))?.focus(); };

/**
 * A card asks before an agent of another site is called. It has no role of its own, so this names it and moves the focus there, unless somebody is busy elsewhere on the page.
 * The runtime cuts a long request off without a sign. Nobody can say yes to what they do not see, so this puts all of it on the card.
 * @param {string} [request]
 */
const showCard = request => {
  const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1), title = /** @type {HTMLElement | null | undefined} */ (card?.querySelector(".ns-consent-title")), words = card?.querySelector(".ns-consent-req");
  if (!card || !title) return;
  if (words) words.textContent = `“${request}”`;
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent ?? "");
  const at = document.activeElement;
  if (at && at !== document.body && !at.closest("#agent-app")) return;
  title.tabIndex = -1;
  title.focus();
};

/** The questions this network suggests, as buttons that ask them in the chat. @param {string[]} queries */
const suggestions = queries => {
  const box = el("div", { className: "suggestions" }, queries.map(words => el("button", { type: "button", onclick: () => {
    /** @type {HTMLInputElement} */ (document.querySelector("#ns-input")).value = words;
    /** @type {HTMLButtonElement} */ (document.querySelector("#ns-send")).click();
  } }, words)));
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Questions to start with");
  return box;
};

/**
 * Puts the contest's runtime into this page. Its own page template does the same with a class; this is the part these pages need.
 * @param {string} greeting What the assistant can do here. @param {Record<string, (args: any) => Dialog>} dialogs What to ask before an action that cannot be undone.
 */
export const startAssistant = async (greeting, dialogs = {}) => {
  const status = /** @type {HTMLElement} */ (document.querySelector("#assistant-status")), folder = new URL("../", import.meta.url), ours = (/** @type {any} */ item) => item.origin === folder.origin && Object.hasOwn(dialogs, item.action);
  try {
    // Loaded here, so that a runtime that is missing is reported too.
    const { boot } = await import("../runtime/index.js"), { engine } = await boot("#agent-app", { originUrl: folder.href, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", folder).href });
    const review = engine.onActionConfirm, consent = engine.onConsent, paid = engine.mockLLM || engine.publisherFundedLLM || (engine.byokKey && engine.byokKey !== "demo");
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
      showCard(info.requestText);
      const decision = await answer;
      inChat();
      return decision;
    };
    status.textContent = paid ? `The assistant is ready.${engine.mockLLM ? " Without an AI key it only knows these questions:" : ""}` : "The assistant needs your own AI provider key. Add it under AI model settings below. Everything else on this page works without it.";
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (paid && first) first.textContent = greeting;
    if (paid) status.after(suggestions(engine.top.manifest.networks[0].sample_queries));
  } catch (error) {
    status.textContent = "The assistant could not load. Everything on this page also works without it.";
    console.error("The assistant did not start", error);
  }
};
