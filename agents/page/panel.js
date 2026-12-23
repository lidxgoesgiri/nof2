// The parts of the panels that are still drawn the old way: plain elements.
import { whenPressed } from "./parts.js";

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

/** @param {string} id @param {string} text @param {() => Promise<any>} run */
export const button = (id, text, run, props = {}) => { whenPressed(id, run); return el("button", { id, type: "button", ...props }, text); };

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

