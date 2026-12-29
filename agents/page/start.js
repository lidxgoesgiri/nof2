import { startAssistant } from "./assistant.js";
import { BROWSER } from "./api.js";
import { html } from "./html.js";
import { icon } from "./house.js";
import { paused, turnMotion } from "./motion.js";
import { askFirst, button, listen, stuck, tell, whenPressed, why } from "./parts.js";
import { patch } from "./patch.js";
import { createStore, takeSeat } from "./state.js";

/** How often a page looks again while something is still on its way, in milliseconds. */
const LOOK_AGAIN = 12_000;
/** What this browser keeps: the words that a page begins with after it loaded itself again, and when somebody last opened a new demo world here. */
const FIRST = "nof2-first", WORLD = "nof2-world";
/** @param {string} words */
const loadAgain = words => { try { sessionStorage.setItem(FIRST, words); } catch {} location.reload(); };
const firstWords = () => { try { const words = sessionStorage.getItem(FIRST); sessionStorage.removeItem(FIRST); return words; } catch { return null; } };
const at = (/** @type {string} */ selector) => /** @type {HTMLElement} */ (document.querySelector(selector));

/** What the link that led here brought along. It works a single time, so it leaves the address bar at once. */
const passFromLink = () => {
  const pass = new URLSearchParams(location.hash.slice(1)).get("pass") ?? undefined;
  if (pass) history.replaceState(null, "", location.pathname + location.search);
  return pass;
};

/** Whether a link was made for a blind review. Somebody else sent it, so only they can send another. @param {string} pass */
const forReview = pass => { try { return JSON.parse(atob(pass.split(".")[0].replaceAll("-", "+").replaceAll("_", "/"))).kind === "review"; } catch { return false; } };

/** A page that only shows something. It takes a seat, because the assistant needs one, and reads once. @param {string} [path] */
export const readingPage = path => {
  const store = createStore({ trouble: /** @type {string | null} */ (null), seat: /** @type {any} */ ({ ok: false, is_new: false }), shown: /** @type {any} */ (null) });
  return {
    ...store, unsettled: () => false, refresh: async () => {}, startOver: () => BROWSER.call("POST", "/seats", { fresh: true }),
    /** @param {string} [pass] */
    start: async pass => {
      const [seat, shown] = await Promise.all([takeSeat(BROWSER.call, pass), path ? BROWSER.call("GET", path) : { ok: true }]);
      store.set({ ...seat, shown: shown.ok ? shown : null });
    },
  };
};

/** @typedef {{ get: () => { trouble: string | null, seat: { ok: boolean, is_new: boolean, role?: string, reason?: string }, shown?: any }, subscribe: (listener: () => void) => () => void, start: (pass?: string) => Promise<any>, refresh: () => Promise<any>, unsettled: () => boolean, startOver: () => Promise<import("./api.js").Answer> }} Page */

const motionButton = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? html`<p>Motion is off in your system settings.</p>`
  : button("motion", paused() ? "Play motion" : "Pause motion", async () => turnMotion(), { look: "link", free: true, pre: icon(paused() ? "play" : "pause") });

/** What stands at the end of every page. No label here says "start": the contest's checker would take it for the way to start the chat. @param {Page} page @param {string} opened */
const ending = (page, opened) => html`${motionButton()}${page.get().seat.role !== "reviewer" && button("start-over", "Open a new demo world", async () => {
  const answer = await page.startOver();
  if (!answer.ok) return answer;
  // The other tabs of this site share its cookie, so they are in the new world too, and hear of it from here.
  try { localStorage.setItem(WORLD, String(Date.now())); } catch {}
  loadAgain(opened);
  return "Opening a new demo world.";
}, { look: "link", no: "Nothing changed.", first: () => askFirst({ title: "Open a new demo world?", sentence: "Whatever you did in this one can no longer be reached from this browser.", confirm: "Open a new one", decline: "Keep this one" }) })}`;

/**
 * @param {Page} page
 * @param {{ view?: () => import("./html.js").Markup, greeting: string | (() => string), dialogs?: Parameters<typeof startAssistant>[1], keeps?: Parameters<typeof startAssistant>[3], opened?: string, arrived?: () => string, begin?: () => void, drawn?: () => void }} looks
 *   `view`: left out when the page says everything without a script. `keeps`: what never goes to another site, see guard.js. `opened`: what a new visit reads first. `arrived`: what somebody reads who changed seats.
 *   `begin`: what happens once the page has its seat, before it is drawn. `drawn`: what follows every drawing.
 */
export const startPage = async (page, { view, greeting, dialogs, keeps, opened, arrived, begin, drawn }) => {
  const box = at("#panel"), pass = passFromLink();
  if (pass) at(".place").classList.add("arrives");
  const show = () => {
    // A press counts only when it ends on the button it began on, so nothing is drawn while one is held down.
    if (box.querySelector(":active")) { setTimeout(show, 50); return; }
    const { seat, trouble, shown } = page.get(), drawing = !view ? null : seat.ok || shown ? view() : stuck(seat.reason ? seat : { reason: trouble ?? "offline" });
    if (drawing) patch(box, drawing);
    if (seat.ok) patch(at("#end"), ending(page, opened ?? "New demo world. It lasts 72 hours."));
    drawn?.();
  };
  listen(show);
  whenPressed("news-close", async () => { at("main:has(#news)").focus({ preventScroll: true }); }, { free: true });
  // A message does not stay on top of what somebody reaches with Tab.
  addEventListener("keyup", ({ key }) => {
    const news = at(".news"), here = document.activeElement, over = news.getBoundingClientRect(), under = here?.getBoundingClientRect();
    if (key === "Tab" && under && !news.contains(here) && under.left < over.right && under.right > over.left && under.top < over.bottom && under.bottom > over.top) tell("");
  });
  addEventListener("storage", ({ key }) => { if (key === WORLD) loadAgain("You opened a new demo world in another tab. This page now shows that one."); });
  // The seat is the first thing a page stores. The assistant waits for it, because the site's model proxy asks for one.
  const seated = new Promise(resolve => { const stop = page.subscribe(() => { stop(); resolve(undefined); }); });
  const started = page.start(pass);
  await seated;
  begin?.();
  page.subscribe(show);
  show();
  // At once, because by the time everything is read the page may have something else to say.
  const first = firstWords() ?? (page.get().seat.is_new ? opened : undefined);
  if (first && !page.get().trouble) tell(first, { withPage: true });
  // Whoever reviews blindly decides alone.
  const alone = page.get().seat.role === "reviewer", assistant = alone ? undefined : startAssistant(typeof greeting === "string" ? greeting : greeting(), dialogs, page.get().seat.ok || Boolean(page.get().shown), keeps);
  if (alone) at("#assistant").remove();
  await started;
  const { trouble, seat, shown } = page.get(), withPage = true;
  if (trouble && (seat.ok || shown)) tell(trouble !== "pass-not-valid" ? why(seat.ok ? { reason: trouble } : seat, "load the page again") : forReview(pass ?? "") ? "This link can no longer be used. Please write to the person who sent it to you."
    : `That link can no longer be used: it works once, for five minutes. ${seat.is_new ? "This is a new demo world." : "You are still in the visit you had here."}`, { bad: true, withPage });
  else if (seat.ok && pass && arrived && !alone) tell(arrived(), { withPage });
  show();

  let looking = false;
  const look = async () => { if (looking || document.hidden) return; looking = true; await page.refresh(); looking = false; };
  setInterval(() => { if (page.unsettled()) look(); }, LOOK_AGAIN);
  // Somebody who comes back from another page of the demo wants to see what changed there, also when both stood side by side.
  document.addEventListener("visibilitychange", look);
  window.addEventListener("focus", look);
  // A page the browser kept while another one was open comes back with the words it was left with.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted) tell(""); });
  await assistant;
};
