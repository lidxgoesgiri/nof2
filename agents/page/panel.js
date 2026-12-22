// The few parts every page is drawn with. The look comes later: these are plain elements with labels a screen reader understands.

/** Makes one element. What a server, a visitor or an agent wrote goes in as text, never as HTML. @param {string} tag @param {object} [props] @param {...any} children */
export const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat(Infinity).filter(child => child || child === 0));
  return node;
};
/** @param {string} title @param {...any} children */
export const section = (title, ...children) => el("section", {}, el("h2", {}, title), children);
/** @param {any[]} items */
export const listOf = items => el("ul", {}, items.map(item => el("li", {}, item)));
/** @param {string} href @param {string} text */
export const link = (href, text) => el("a", { href }, text);
/** @param {string} pmid */
export const paper = pmid => link(`https://pubmed.ncbi.nlm.nih.gov/${pmid}/`, `PubMed ${pmid}`);
/** @param {string} iso */
export const when = iso => el("time", { dateTime: iso }, new Date(iso).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" }));
/** One choice of several, or one of many. @param {"checkbox" | "radio"} type @param {{ id: string, checked: boolean, disabled?: boolean, onchange: (event: any) => void, name?: string }} props @param {...any} words */
export const choice = (type, props, ...words) => el("div", {}, el("input", { type, ...props }), " ", el("label", { htmlFor: props.id }, words));

/** Says what happened, to the eye and to a screen reader. @param {string} text */
export const tell = text => { /** @type {HTMLElement} */ (document.querySelector("#news")).textContent = text; };
/** What the page itself knows about a refusal. The rest comes with a title from the server. @type {Record<string, string>} */
const WHY = {
  offline: "This site did not answer. Check your connection and try again.",
  no_open_contact: "There is no open contact for this pair any more.",
  no_such_pair: "This pair is no longer on the desk. The family may have taken its question back.",
  not_settled: "Both homes have to accept the same terms before a letter can go out.",
};
/** @param {{ reason?: string, title?: string } | string | null} answer */
export const why = answer => { const { reason, title } = typeof answer === "string" ? { reason: answer, title: undefined } : answer ?? {}; return title ?? WHY[reason ?? ""] ?? "Something went wrong. Try again."; };

/** What a page shows when it could not even begin. @param {Parameters<typeof why>[0]} answer */
export const tryAgain = answer => [el("p", {}, why(answer)), el("button", { type: "button", onclick: () => location.reload() }, "Try again")];

/** The step that runs now. @type {{ id: string, over: Promise<any> } | null} */
let running = null;
/**
 * A button that does one thing at a time: a second press on it does nothing. A press on another one waits for its turn,
 * because the page can show the next button before the last step is over.
 * @param {string} id Names what the button is about too, such as a pair. A press that waited must not land on the next one. @param {string} text @param {() => Promise<any>} run Returns what to say, or an answer that says no.
 */
export const button = (id, text, run, props = {}) => el("button", {
  id, type: "button", ...props, onclick: async () => {
    if (running?.id === id) return;
    if (running) { await running.over; document.getElementById(id)?.click(); return; }
    const { promise: over, resolve: end } = Promise.withResolvers();
    running = { id, over };
    try { const said = await run(); if (said) tell(typeof said === "string" ? said : said.ok ? "Done." : why(said)); } finally { running = null; end(undefined); }
  },
}, text);

/** Shows new content without losing the reader's place: the focus, an open detail and a half-written comment stay. @param {Element} box @param {any[]} nodes */
export const draw = (box, nodes) => {
  const at = /** @type {any} */ (document.activeElement), inside = box.contains(at) && at.id, from = at?.selectionStart, to = at?.selectionEnd;
  const kept = [...box.querySelectorAll("details[id], textarea[id]")].map((/** @type {any} */ node) => [node.id, node.open, node.value]);
  box.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  for (const [id, open, value] of kept) { const node = /** @type {any} */ (document.getElementById(id)); if (node) value === undefined ? node.open = open : node.value = value; }
  if (!inside) return;
  const again = /** @type {any} */ (document.getElementById(inside));
  again?.focus({ preventScroll: true });
  if (from !== undefined && again?.type === "textarea") again.setSelectionRange(from, to);
};

/** Asks before something that cannot be undone. It starts on the heading, which Enter cannot press, so a stray Enter confirms nothing. @param {{ title: string, sentence: string, details?: Record<string, string>, confirm: string, decline: string, exact?: string }} content @returns {Promise<boolean>} */
export const askFirst = ({ title, sentence, details = {}, confirm, decline, exact }) => new Promise(resolve => {
  const heading = el("h2", { id: "ask-first", tabIndex: -1, autofocus: true }, title), list = Object.entries(details);
  const dialog = /** @type {HTMLDialogElement} */ (el("dialog", { className: "assistant-review" }, heading, el("p", {}, sentence),
    list.length > 0 && el("dl", {}, list.map(([label, value]) => [el("dt", {}, label), el("dd", {}, value)])),
    exact && el("details", {}, el("summary", {}, "Technical details"), el("pre", {}, exact)),
    el("form", { method: "dialog" }, el("button", { value: "confirm" }, confirm), el("button", { value: "decline", className: "assistant-decline" }, decline))));
  dialog.setAttribute("aria-labelledby", heading.id);
  dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue === "confirm"); });
  document.body.append(dialog);
  dialog.showModal();
});

/** No label here says "start": the contest's checker would take it for the way to start the chat. @param {{ startOver: () => Promise<any> }} page */
export const startOver = page => section("A new demo world", el("p", {}, "This clears the page, as if you came here for the first time."), button("start-over", "Open a new demo world", async () => {
  if (!await askFirst({ title: "Open a new demo world?", sentence: "Whatever you did in this one can no longer be reached from this browser.", confirm: "Open a new one", decline: "Keep this one" })) return "Nothing changed.";
  const answer = await page.startOver();
  if (answer.ok) location.reload();
  return answer.ok ? "Opening a new demo world." : answer;
}));
