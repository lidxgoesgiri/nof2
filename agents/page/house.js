// The one picture of these pages: a house whose roof is the flap of an envelope. Open, somebody lives there. Folded, it is a sealed question.
// The build draws with it too, so nothing here may need a browser.
import { html, Markup } from "./html.js";

const raw = (/** @type {string} */ text) => new Markup(text), PINE = "#12352B";

/** The lining of each place's envelopes: the size of one tile, and what is drawn on it. @type {Record<string, [number, number, string]>} */
const LININGS = {
  "home-a": [12, 12, `<path d="M-3 3 3-3M-3 15 15-3M9 15 15 9" stroke-width="4"/>`],
  "home-b": [12, 12, `<path d="M9-3 15 3M-3-3 15 15M-3 9 3 15" stroke-width="4"/>`],
  aster: [18, 18, `<path d="M9 2.2v13.6M2.2 9h13.6M4.2 4.2l9.6 9.6M13.8 4.2l-9.6 9.6" stroke-width="1.9"/>`],
  birch: [22, 24, `<path d="M1 4h11M13 12h8M4 20h7M16 20h2.6" stroke-width="3.2"/>`],
  cedar: [18, 18, `<path d="M0 0a9 9 0 0 0 18 0M-9 9a9 9 0 0 0 18 0M9 9a9 9 0 0 0 18 0" stroke-width="2.2"/>`],
  dahlia: [24, 24, `<circle cx="12" cy="12" r="10" stroke-width="2.2"/><circle cx="12" cy="12" r="5.6" stroke-width="2.2"/><circle cx="12" cy="12" r="1.7" fill="${PINE}" stroke="none"/>`],
  elm: [24, 11, `<path d="M0 10 10 1.5V10zM12 10 22 1.5V10z" fill="${PINE}" stroke="none"/>`],
  fern: [20, 14, `<path d="M10 0v14" stroke-width="1.8"/><path d="M10 12 1.5 4.5M10 12l8.5-7.5" stroke-width="2.4"/>`],
  extra: [10, 10, `<circle cx="5" cy="5" r="1.9" fill="${PINE}" stroke="none"/>`],
};
/** Small houses get a coarser lining, so that the pattern stays a pattern. */
const COARSE = { l: 1, m: 1, s: 1.7, xs: 2.5 };
const HOMES = { "First family home": "home-a", "Second family home": "home-b" };

/** The lining that belongs to a site's name. Registries somebody adds later share one. @param {string} name */
export const placeOf = name => /** @type {Record<string, string>} */ (HOMES)[name] ?? (Object.hasOwn(LININGS, name.toLowerCase()) ? name.toLowerCase() : "extra");
const known = (/** @type {string} */ place) => Object.hasOwn(LININGS, place) ? place : "extra";

/** What every page needs once: the linings that its houses point to. Each is drawn once, and the smaller houses only stretch it. */
export const linings = () => raw(`<svg width="0" height="0" class="linings" aria-hidden="true"><defs>${Object.entries(LININGS).map(([place, [width, height, art]]) => Object.entries(COARSE).map(([size, scale]) => {
  const placed = `patternTransform="translate(100 100) scale(${scale})"`;
  return size === "l" ? `<pattern id="${place}-l" width="${width}" height="${height}" patternUnits="userSpaceOnUse" ${placed}><rect width="${width}" height="${height}" fill="#fff"/><g fill="none" stroke="${PINE}">${art}</g></pattern>` : `<pattern id="${place}-${size}" href="#${place}-l" ${placed}/>`;
}).join("")).join("")}</defs></svg>`);
/** One tile of a lining as an image, for a flap that is too wide to be drawn as a whole. @param {string} place @param {number} [scale] */
export const tileOf = (place, scale = 1) => {
  const [width, height, art] = LININGS[known(place)];
  return raw(`--lining:url(&quot;data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><g fill="none" stroke="${PINE}">${art}</g></svg>`)}&quot;)`);
};

const UP = "M10 100 94.5 26.8Q100 22 105.5 26.8L190 100Z", DOWN = "M10 100 94.5 173.2Q100 178 105.5 173.2L190 100Z", BODY = `<rect x="10" y="100" width="180" height="126" rx="3"/>`;
const svg = (/** @type {string} */ name, /** @type {string} */ art) => `<svg class="${name}" viewBox="0 0 200 232" aria-hidden="true">${art}</svg>`;
/** How wide seven lines of writing are, one for each sign of the first story. */
export const WIDTHS = [72, 58, 66, 50, 70, 56, 62];
const LINES = WIDTHS.map((width, n) => `<path d="M64 ${134.5 + n * 9.3}h${width}"/>`).join("");

/**
 * Back to front: the lining of the open flap, the front of the house, the paper of the envelope, the outside of the closed flap.
 * @param {string} place From `placeOf`. @param {{ size?: "l" | "m" | "s" | "xs", fold?: number, lit?: boolean, word?: string, cls?: string, within?: Markup }} [as] `fold`: 0 is a house, 1 is an envelope. Left out, the stylesheet decides. `within`: what comes out from behind its front.
 */
export const house = (place, { size = "m", fold, lit = false, word = "", cls = "", within } = {}) => {
  const home = place.startsWith("home-"), glass = (/** @type {string} */ name) => `<rect class="${name}" x="54" y="124" width="92" height="78"/>`;
  return html`<span class="house ${home ? "home" : "reg"} ${size} ${cls}"${fold === undefined ? "" : raw(` style="--fold:${fold}"`)}>${raw(svg("flap in", `<path d="${UP}" fill="url(#${known(place)}-${size})"/>`))}${within}${raw(svg("front", BODY + glass("pane") + (home ? (lit ? glass("glow") : "") + `<g class="signs">${LINES}</g>` : `<path class="bars" d="M100 124v78M54 163h92"/>`))
    + svg("paper", BODY) + svg("flap out", `<path d="${DOWN}"/>`))}${word && html`<b class="word">${word}</b>`}</span>`;
};

/** The wide flap of a dialog and of a letter, with the lining of a place. @param {string} place @param {string} [cls] */
export const wideFlap = (place, cls = "") => {
  const edge = "M1 100 480 5Q500 1 520 5L999 100Z", side = (/** @type {string} */ name, /** @type {string} */ path) => `<svg class="${name}" viewBox="0 0 1000 100" preserveAspectRatio="none" focusable="false">${path}</svg>`;
  return html`<span class="wide ${cls}" aria-hidden="true">${raw(`${side("in", `<path d="${edge}" fill="#fff"/>`)}<i style="${tileOf(place)}"></i>${side("in edge", `<path d="${edge}"/>`)}${side("outside", `<path d="M1 0 480 95Q500 99 520 95L999 0Z"/>`)}`)}</span>`;
};

/** Lucide icons, always beside a word. Their licence is frontend/icons-LICENSE.txt, and is published with every site. @type {Record<string, string>} */
const ICONS = {
  alert: `<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>`,
  check: `<path d="M20 6 9 17l-5-5"/>`, clock: `<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>`,
  down: `<path d="m6 9 6 6 6-6"/>`, pause: `<path d="M14 4h4v16h-4zM6 4h4v16H6z"/>`, play: `<path d="M6 3l14 9-14 9z"/>`, x: `<path d="M18 6 6 18M6 6l12 12"/>`,
  out: `<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>`, undo: `<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`,
};
/** @param {keyof typeof ICONS} name */
export const icon = name => raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`);
