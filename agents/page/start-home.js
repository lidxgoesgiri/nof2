import { dialogsOf } from "../actions/family-helper.js";
import { homeKeeps } from "./guard.js";
import { allHaveIt } from "./home-parts.js";
import { home } from "./home.js";
import { homePanel } from "./panel-home.js";
import { followWords, underline } from "./panel-question.js";
import { place, tell } from "./parts.js";
import { patch } from "./patch.js";
import { ROOMS, tabLinks } from "./place.js";
import { startPage } from "./start.js";

const rooms = ROOMS[place()].map(([room]) => room);
/** The room that the address names: "" while the front page is open, and none for the skip link, which has an address too. */
const named = () => document.documentElement.dataset.view === "landing" ? "" : rooms.find(one => one === (location.hash.slice(1) || rooms[0]));

/** The address says which room is open, so that Back leaves one room, and a link can lead into one. What the assistant changes writes its room there too, and landing.js opens it. */
const followAddress = () => {
  let now = named() ?? rooms[0];
  const enter = () => {
    const room = named(), { tab } = home.get();
    // What the skip link leads to has an address too. The one that stays is that of the room, for whoever loads the page again.
    if (room === undefined) history.replaceState(null, "", `#${tab}`);
    if (room !== undefined && room !== tab) home.show(room);
  };
  home.show(now);
  home.subscribe(() => {
    const { tab } = home.get();
    if (tab === now) return;
    // What was said in one room is not true of the next, whoever turned the page. Only what a new visit reads first waits behind the front page until somebody comes in.
    if (now || !document.querySelector(".news-line.with-page")) tell("");
    now = tab;
    if (named() !== tab) location.hash = tab;
    // Whoever goes back to the front page returns to where they left it.
    if (tab) scrollTo(0, 0);
  });
  addEventListener("hashchange", enter);
};

/** The questions that some registry does not have yet. The page says it once when the last of them got one. */
const late = new Set();
const sayWhenAllHaveIt = () => home.get().asks.forEach(ask => {
  if (ask.envelopes.some(({ state }) => state === "waiting")) late.add(ask.id);
  else if (late.delete(ask.id) && ask.envelopes.every(({ state }) => state === "sealed")) tell(allHaveIt(home, ask));
});

startPage(home, {
  view: homePanel(home), dialogs: dialogsOf(home), keeps: request => homeKeeps(request, Object.values(home.get().samples).flatMap(({ story }) => story ?? [])), opened: "New demo world. It lasts 72 hours. After that nobody can read it.",
  arrived: () => "You are now in the second family home.",
  greeting: () => Object.values(home.get().samples).some(({ can_ask }) => can_ask) ? "I can find the signs in the story, compare the rules of the registries, and ask the ones you tick. What would you like to do first?"
    : "I can put your wishes for a first contact on this page. What would suit you?",
  begin: () => { followAddress(); followWords(); home.subscribe(sayWhenAllHaveIt); },
  drawn: () => { patch(/** @type {Element} */ (document.querySelector(".tabs")), tabLinks(place(), home.get().tab, home.get().letters.length)); underline(); },
});
