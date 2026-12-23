// The rooms of a family's home. Each has an address, so that Back leaves one and a link can lead into one.
// The build writes the tabs too, so nothing here may need a browser.
import { html } from "./html.js";

/** The rooms of each home. It opens the first one. @type {Record<string, [import("./home.js").Room, string][]>} */
export const ROOMS = {
  "home-a": [["question", "New question"], ["sent", "Sent"], ["wishes", "Wishes"], ["letters", "Letters"]],
  "home-b": [["letters", "Letters"], ["wishes", "Wishes"]],
};

/** @param {string} place @param {import("./home.js").Room} [now] The room that is open. @param {number} [letters] How many letters lie in theirs. */
export const tabLinks = (place, now = ROOMS[place][0][0], letters = 0) => html`${ROOMS[place].map(([room, words]) =>
  html`<a href="#${room}"${room === now && html` aria-current="page"`}>${words}${room === "letters" && letters > 0 && html` <b class="n">${letters}</b>`}</a>`)}`;
