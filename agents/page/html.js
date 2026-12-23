// Pages are written as HTML with holes in it. Whatever fills a hole is text, unless it was written with `html` itself:
// what a server, a visitor or an agent wrote can never become a part of the page's own markup.

/** HTML that was written here, and is safe to put on a page. */
export class Markup {
  /** @param {string} text */
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

/** @type {Record<string, string>} */
const CODES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** @param {any} value @returns {string} */
const fill = value => value instanceof Markup ? value.text : Array.isArray(value) ? value.map(fill).join("")
  : value === undefined || value === null || typeof value === "boolean" ? "" : String(value).replace(/[&<>"']/g, sign => CODES[sign]);

/** A list is put in one after the other. Nothing is put in for false, true, null and undefined. @param {TemplateStringsArray} parts @param {...any} values */
export const html = (parts, ...values) => new Markup(parts.reduce((all, part, n) => all + fill(values[n - 1]) + part));
