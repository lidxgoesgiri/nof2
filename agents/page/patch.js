// Draws a page again without replacing what stays the same. So the focus, a half-written comment and an open detail
// survive a change, and an envelope that changes is still the same envelope: its flap can turn.
// An element that has an `id` or a `data-key` is found again by it, wherever it moved. The others are taken in order.

/** @typedef {import("./html.js").Markup} Markup */
const keyOf = (/** @type {any} */ node) => node.id || node.dataset?.key || undefined;

/** @param {any} have @param {any} want */
const patchNode = (have, want) => {
  if (have.nodeType !== Node.ELEMENT_NODE) { if (have.data !== want.data) have.data = want.data; return; }
  // Whether a detail stands open is the reader's choice, and only the first drawing may make it.
  // A heading that was given the focus below can hold it only as long as it keeps its `tabindex`.
  const theirs = (/** @type {string} */ name) => (name === "open" && have.localName === "details") || (name === "tabindex" && have === document.activeElement);
  for (const { name } of [...have.attributes]) if (!want.hasAttribute(name) && !theirs(name)) have.removeAttribute(name);
  for (const { name, value } of want.attributes) if (have.getAttribute(name) !== value && !theirs(name)) have.setAttribute(name, value);
  if (have.localName === "input") have.checked = want.hasAttribute("checked");
  // What somebody writes in a box is theirs, and another script fills what is marked as its own.
  if (have.localName === "textarea" || have.dataset?.own !== undefined) return;
  patchChildren(have, want);
  if (have.localName === "select") have.value = want.value;
};

/** @param {Element} old @param {Node} now */
const patchChildren = (old, now) => {
  const kept = new Map([...old.children].flatMap(child => keyOf(child) ? [[keyOf(child), child]] : []));
  /** @type {ChildNode | null} */
  let at = old.firstChild;
  for (const want of [...now.childNodes]) {
    const key = keyOf(want);
    /** @type {ChildNode | null | undefined} */
    let have = key ? kept.get(key) : at;
    if (!key) while (have && (keyOf(have) || have.nodeName !== want.nodeName)) have = have.nextSibling;
    if (!have || have.nodeName !== want.nodeName) { old.insertBefore(want, at); continue; }
    if (have === at) at = at.nextSibling; else old.insertBefore(have, at);
    patchNode(have, want);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
};

/** @param {Element} box What it holds becomes this markup. @param {Markup} markup */
export const patch = (box, markup) => {
  const at = /** @type {any} */ (document.activeElement), inside = at && at !== box && box.contains(at), from = at?.selectionStart, to = at?.selectionEnd, above = [];
  if (inside) for (let up = at.parentElement; up && up !== box.parentElement; up = up.parentElement) above.push(up);
  const drawn = document.createElement("template");
  drawn.innerHTML = markup.text;
  patchChildren(box, drawn.content);
  if (!inside || (document.activeElement === at && !at.disabled)) return;
  if (at.isConnected && !at.disabled) {
    at.focus({ preventScroll: true });
    if (typeof from === "number") at.setSelectionRange(from, to);
    return;
  }
  // It may stand in another part of the page now.
  const again = at.id && document.getElementById(at.id);
  if (again && box.contains(again) && !again.disabled) return again.focus({ preventScroll: true });
  // The focus was on something that is gone. It goes to the heading of the nearest part that is still there, not to the top of the page.
  const heading = above.filter(part => part.isConnected).map(part => part.querySelector("h1, h2, h3, h4")).find(Boolean);
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
};
