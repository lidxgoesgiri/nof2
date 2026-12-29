import { html } from "./html.js";
import { patch } from "./patch.js";

/** What a card asks about: a site by its name and address, and the words it gets. @typedef {{ peerLabel: string, peerOrigin: string, requestText: string }} Site */

const keyOf = (/** @type {Site} */ { peerOrigin, requestText }) => JSON.stringify([peerOrigin, requestText]);
/** Which other sites a model wants its runtime to contact now. A tool that leads to one says so in the runtime's own words. @param {any} answer @param {any[]} tools @param {Record<string, string>} labels By address. @returns {Site[]} */
const wantedBy = (answer, tools, labels) => answer.toolCalls.flatMap((/** @type {any} */ { function: { name, arguments: given } }) => {
  const words = tools.find(tool => tool.function.name === name)?.function.description ?? "", [url, peerLabel] = Object.entries(labels).find(([, label]) => words.startsWith(`Hand off to the ${label} network.`)) ?? [];
  try { return url ? [{ peerLabel, peerOrigin: new URL(url).host, requestText: JSON.parse(given).request }] : []; } catch { return []; }
});

/**
 * The one way to another site, for this page's own agents and for those of other sites that run here. The runtime asks about every site on a card of its own,
 * one after the other. What its agents want from several sites at the same time stands on one card here. A yes on it covers these sites and these words until
 * the assistant has answered, which the card says. Any other contact is asked about as before. What the page keeps is stopped before anybody is asked.
 * @param {any} engine @param {(sites: Site[]) => Promise<string>} ask Shows the card, and tells "allow" or "decline". After anything else the runtime asks about each site.
 * @param {(request: string) => string} [keeps] What this page would give away with a request, or nothing. @param {(words: string) => void} [tell] Says what was stopped.
 */
export const askTogether = (engine, ask, keeps = () => "", tell = () => {}) => {
  const make = engine._makeCtx.bind(engine), each = engine.requestConsent.bind(engine);
  /** The name of a site on this page's own list, whatever another site calls it. @param {Site} site @returns {string | undefined} */
  const nameOf = ({ peerOrigin }) => /** @type {[string, string][]} */ (Object.entries(engine.top.network.linkLabels)).find(([url]) => new URL(url).host === peerOrigin)?.[1];
  /** What was answered in each message, or will be. @type {WeakMap<object, Map<string, Promise<string>>>} */
  const messages = new WeakMap();
  engine._makeCtx = (/** @type {any} */ context) => {
    const made = make(context), { composition, isTop } = context, { llm, network } = made, answers = new Map();
    if (!isTop || !composition) return made;
    messages.set(composition, answers);
    let thinking = 0, /** @type {(Site & { tell: (answer: string) => void })[]} */ wanted = [];
    const look = async () => {
      // Whoever still thinks may want to contact a site too.
      if (thinking || !wanted.length) return;
      // In the order of the page, whichever agent was ready first.
      const names = Object.values(network.linkLabels), sites = wanted.sort((a, b) => names.indexOf(a.peerLabel) - names.indexOf(b.peerLabel));
      wanted = [];
      const answer = sites.length > 1 && await engine.askVisitor(() => ask(sites), composition).catch(() => {});
      for (const site of sites) {
        const known = answer === "allow" || answer === "decline";
        if (!known) answers.delete(keyOf(site));
        site.tell(known ? answer : "");
      }
    };
    made.llm = Object.assign(Object.create(llm), {
      chat: async (/** @type {any} */ given) => {
        thinking += 1;
        try {
          const answer = await llm.chat(given);
          for (const site of wantedBy(answer, given.tools ?? [], network.linkLabels)) {
            if (answers.has(keyOf(site)) || keeps(site.requestText)) continue;
            const { promise, resolve } = Promise.withResolvers();
            answers.set(keyOf(site), promise);
            wanted.push({ ...site, tell: resolve });
          }
          return answer;
        } finally {
          thinking -= 1;
          // An agent that was called in the same step may not have begun yet.
          setTimeout(look, 50);
        }
      },
    });
    return made;
  };
  engine.requestConsent = async (/** @type {Site} */ site, /** @type {any} */ message = null) => {
    const name = nameOf(site), kept = keeps(site.requestText);
    if (name && !kept) return (message && await messages.get(message)?.get(keyOf(site))) || each({ ...site, peerLabel: name }, message);
    tell(`${name ?? site.peerOrigin} was not contacted. ${name ? `The assistant wanted to send ${kept}, and this page stopped that.` : "It is not one of the sites that this page works with."}`);
    return "decline";
  };
};

/** The card that was shown last, with a name. The runtime gives it no role of its own. */
const lastCard = () => {
  const card = /** @type {HTMLElement} */ ([...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1));
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", card.querySelector(".ns-consent-title")?.textContent ?? "");
  return card;
};

/**
 * The runtime cuts a long request off without a sign. Nobody can say yes to what they do not see, so this puts all of it on the card.
 * For the same reason nobody is offered a yes to whatever the assistant may want to send there later. @param {Site} site
 */
export const nameCard = ({ requestText }) => {
  const card = lastCard(), words = card.querySelector(".ns-consent-req");
  if (words) words.textContent = `“${requestText}”`;
  card.querySelector("[data-d=always]")?.remove();
};

/** One card for several sites: the runtime's own, filled in with all of them. @param {Site[]} sites @param {(site: Site, complete: () => void) => Promise<string>} show */
export const askAbout = async (sites, show) => {
  /** @type {HTMLElement | undefined} */
  let card;
  const answer = await show({ peerLabel: `${sites.length} sites`, peerOrigin: "", requestText: "" }, () => {
    card = lastCard();
    const [all, choose] = card.querySelectorAll(".ns-consent-actions button"), lasts = document.createElement("p");
    patch(/** @type {Element} */ (card.querySelector(".ns-consent-sub")), html`${[...Map.groupBy(sites, ({ requestText }) => requestText)].map(([words, asked]) => html`<ul role="list">${asked.map(({ peerLabel, peerOrigin }) => html`<li><b>${peerLabel}</b> <span>${peerOrigin}</span></li>`)}</ul><p class="ns-consent-req">“${words}”</p>`)}`);
    lasts.textContent = "A yes lasts for this answer only.";
    all?.before(lasts);
    if (all) all.textContent = "Allow all";
    if (choose) choose.textContent = "Choose";
  });
  // The runtime writes "Allowed" for this button too.
  const done = answer === "always" && card?.querySelector(".ns-consent-done");
  if (done) done.textContent = "You choose for each of them.";
  return answer;
};
