import { startAssistant } from "./assistant.js";
import { BROWSER } from "./api.js";
import { draw, el, tell, why } from "./panel.js";
import { createStore, takeSeat } from "./state.js";

/** How often a page looks again while something is still on its way, in milliseconds. */
const LOOK_AGAIN = 12_000;

/** What the link that led here brought along. It works a single time, so it leaves the address bar at once. */
const passFromLink = () => {
  const pass = new URLSearchParams(location.hash.slice(1)).get("pass") ?? undefined;
  if (pass) history.replaceState(null, "", location.pathname + location.search);
  return pass;
};

/** A page that only shows something. It takes a seat, because the assistant needs one, and reads once. @param {string} [path] */
export const readingPage = path => {
  const store = createStore({ trouble: /** @type {string | null} */ (null), seat: /** @type {any} */ ({ ok: false, is_new: false }), shown: /** @type {any} */ (null) });
  return {
    ...store, unsettled: () => false, refresh: async () => {},
    /** @param {string} [pass] */
    start: async pass => {
      const [{ seat, trouble }, shown] = await Promise.all([takeSeat(BROWSER.call, pass), path ? BROWSER.call("GET", path) : { ok: true }]);
      store.set({ seat, trouble: shown.ok ? trouble : shown.reason ?? "unavailable", shown: shown.ok ? shown : null });
    },
  };
};

/**
 * @param {{ get: () => { trouble: string | null, seat: { ok: boolean, is_new: boolean } }, subscribe: (listener: () => void) => () => void, start: (pass?: string) => Promise<any>, refresh: () => Promise<any>, unsettled: () => boolean }} page
 * @param {{ view: () => any[], greeting: string, dialogs?: Parameters<typeof startAssistant>[1], opened?: string }} looks
 */
export const startPage = async (page, { view, greeting, dialogs, opened }) => {
  const box = /** @type {Element} */ (document.querySelector("#panel")), pass = passFromLink();
  const show = () => {
    // A press counts only when it ends on the button it began on, so nothing is drawn while one is held down.
    if (box.querySelector(":active")) { setTimeout(show, 50); return; }
    draw(box, page.get().seat.ok ? view() : [el("p", {}, why(page.get().trouble)), el("button", { type: "button", onclick: () => location.reload() }, "Try again")]);
  };
  // The seat is the first thing a page stores. The assistant waits for it, because the site's model proxy asks for one.
  const seated = new Promise(resolve => { const stop = page.subscribe(() => { stop(); resolve(undefined); }); });
  const started = page.start(pass);
  await seated;
  page.subscribe(show);
  show();
  const assistant = startAssistant(greeting, dialogs);
  await started;
  const { trouble, seat } = page.get();
  if (trouble && seat.ok) tell(trouble === "pass-not-valid" ? "That link can no longer be used, so this is a new demo world." : why(trouble));
  else if (seat.is_new && opened) tell(opened);
  show();

  let looking = false;
  const look = async () => { if (looking || document.hidden) return; looking = true; await page.refresh(); looking = false; };
  setInterval(() => { if (page.unsettled()) look(); }, LOOK_AGAIN);
  // Somebody who comes back from another page of the demo wants to see what changed there.
  document.addEventListener("visibilitychange", look);
  await assistant;
};
