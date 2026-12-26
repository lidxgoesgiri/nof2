// The front page: which of the two views the address opens, and what begins to move once somebody sees it. The stylesheet does the moving.
// Nothing else loads before the first picture. The rooms and the assistant follow behind it.
import { paused, turnMotion } from "./motion.js";

const root = document.documentElement, calm = matchMedia("(prefers-reduced-motion: reduce)"), still = () => paused() || calm.matches;
const at = (/** @type {string} */ selector, from = /** @type {ParentNode} */ (document)) => /** @type {HTMLElement} */ (from.querySelector(selector));
const all = (/** @type {string} */ selector, from = /** @type {ParentNode} */ (document)) => /** @type {HTMLElement[]} */ ([...from.querySelectorAll(selector)]);
const rooms = root.dataset.rooms?.split(" ") ?? [], landing = at("main.landing"), work = at("main.work"), hero = at(".hero"), again = /** @type {HTMLButtonElement} */ (at(".again")), look = at(".look");

/** The one main part and the title of the view that is open, and in it the line where messages hang. */
const dress = () => {
  const main = root.dataset.view === "rooms" ? work : landing, line = at(".news-line");
  landing.hidden = main === work;
  work.hidden = main === landing;
  document.title = main.dataset.title ?? "";
  if (main === work) at(".place").after(line); else main.prepend(line);
};
/** A window can take its size late, or be turned. Until somebody moves the page, it goes on showing the part that it opened with. @param {Element | null} part */
const hold = part => {
  const moved = new AbortController(), { signal } = moved;
  addEventListener("resize", () => { part?.scrollIntoView(); }, { signal });
  for (const happens of ["wheel", "pointerdown", "keydown"]) addEventListener(happens, () => { moved.abort(); }, { signal, passive: true });
};
/** Opens the view that the address names. An address that names neither a room nor a part of the front page, such as the one of the skip link, opens nothing. */
const follow = () => {
  const name = location.hash.slice(1), part = name ? document.getElementById(name) : null, view = rooms.includes(name) ? "rooms" : !name || landing.contains(part) ? "landing" : root.dataset.view;
  if (view === root.dataset.view) return;
  root.dataset.view = view;
  dress();
  // Whoever is talking to the assistant goes on talking.
  if (!document.activeElement?.closest(".talk")) (view === "rooms" ? work : landing).focus({ preventScroll: true });
  part?.scrollIntoView();
  hold(part);
};

/** Opens the rooms. The house in sight becomes the small one in their banner. */
const enter = () => {
  const house = all(".hero .house.home, .both .house").find(one => { const { top, bottom } = one.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; });
  const turn = () => { house?.style.removeProperty("view-transition-name"); location.hash = "question"; follow(); scrollTo(0, 0); };
  if (still() || !document.startViewTransition) return turn();
  house?.style.setProperty("view-transition-name", "home");
  // A second press, or a window nobody looks at, only takes the movement away.
  document.startViewTransition(turn).ready.catch(() => {});
};
/** Leads from the rooms back to the first line of the front page. The page stays loaded, and with it the conversation. */
const leave = () => {
  if (location.hash) history.pushState(null, "", location.pathname + location.search);
  dispatchEvent(new HashChangeEvent("hashchange"));
  scrollTo(0, 0);
};

/** Scrolls the main scene, which stands still while the page moves on, to where its decision waits. */
const showDecision = () => {
  const scene = at("#same"), stage = at(".stage", scene), { position, top } = getComputedStyle(stage);
  if (position === "sticky") scrollTo({ top: scene.getBoundingClientRect().top + scrollY - parseFloat(top) + .93 * (scene.offsetHeight - stage.offsetHeight), behavior: "instant" });
};
const decide = () => {
  at("span", look).textContent = "You decided: look closer";
  setTimeout(() => {
    const next = at("#agree");
    next.focus({ preventScroll: true });
    next.scrollIntoView({ behavior: still() ? "instant" : "smooth" });
  }, 500);
};

document.addEventListener("click", event => {
  const pressed = event.target instanceof Element ? event.target.closest("a, .pace, .again") : null;
  if (!pressed || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const step = pressed.matches(".landing a[href='#question']") ? enter : pressed.matches(".brand") ? leave : pressed === look ? decide : pressed.matches(".pace") ? turnMotion : pressed === again ? () => { if (!again.ariaDisabled) play("again"); } : null;
  if (!step) return;
  event.preventDefault();
  step();
});
look.addEventListener("focus", () => { if (look.matches(":focus-visible") && !still()) showDecision(); });

/** Runs once, as soon as so much of a picture is in sight, or half a window of it when it is higher than that. @param {Element} picture @param {number} part @param {() => void} run */
const onSight = (picture, part, run) => new IntersectionObserver((seen, watch) => {
  if (!seen.some(({ isIntersecting, intersectionRatio, intersectionRect }) => isIntersecting && (intersectionRatio >= part || intersectionRect.height >= innerHeight / 2))) return;
  watch.disconnect();
  run();
}, { threshold: Array.from({ length: 21 }, (_, n) => n / 20) }).observe(picture);
/** Waits until everything that moves in a part of the page has come to rest. @param {Element} part */
const rest = part => Promise.allSettled(part.getAnimations({ subtree: true }).map(({ finished }) => finished));

let runs = 0;
/** Plays the first picture from its beginning. @param {"first" | "again"} kind `first` also draws the house, once in a visit. */
const play = async kind => {
  if (still()) return;
  const mine = ++runs;
  // Not `disabled`, which would take the focus from whoever pressed it.
  again.ariaDisabled = "true";
  delete hero.dataset.run;
  // Asking for a size makes the browser forget the run before.
  void hero.offsetWidth;
  hero.dataset.run = kind;
  root.dataset.drawn = "";
  try { sessionStorage.setItem("nof2-drawn", "yes"); } catch {}
  await rest(hero);
  if (mine !== runs) return;
  again.hidden = false;
  again.ariaDisabled = null;
};
/** Shows the still form, or waits with the first picture until somebody sees it. */
const settle = () => {
  runs += 1;
  delete hero.dataset.run;
  again.hidden = true;
  if (!still()) onSight(at(".street", hero), .6, () => { if (!hero.dataset.run) play("drawn" in root.dataset ? "again" : "first"); });
};
/** What happens once in a visit: the windows light up, and the letters rise. @param {string} section @param {string} picture @param {number} part */
const once = (section, picture, part) => onSight(at(picture, at(section)), part, async () => {
  const { dataset } = at(section);
  if (dataset.seen) return;
  dataset.seen = "now";
  await rest(at(section));
  dataset.seen = "before";
});

/** The middle of a house where it stands, whatever moves it just now. @param {HTMLElement} house @param {Element} box */
const middle = (house, box) => {
  let x = house.offsetWidth / 2, y = house.offsetHeight * 163 / 232;
  for (let one = /** @type {HTMLElement | null} */ (house); one && one !== box; one = /** @type {HTMLElement | null} */ (one.offsetParent)) { x += one.offsetLeft; y += one.offsetTop; }
  return [x, y];
};
/** Tells the stylesheet how far each sheet has to fly, where the small envelopes go, and from where the envelope of Dahlia grows. */
const measure = () => {
  if (root.dataset.view !== "landing") return;
  /** @type {[HTMLElement, Record<string, number | string>][]} */
  const found = [], wide = innerWidth >= 900, px = (/** @type {number} */ value) => `${value.toFixed(1)}px`;
  for (const street of all(".hero .street, .street.live")) {
    const stage = /** @type {HTMLElement | null} */ (street.closest(".stage")), [fromX, fromY] = middle(at(".home", street), street), stops = all(".six .stop", street), listed = stops.findIndex(one => one.matches(".listed"));
    const words = at(".same .captions"), under = words.offsetTop - street.offsetTop, tallest = Math.max(...all(".same .caption").map(one => one.offsetHeight));
    stops.forEach((stop, n) => {
      const house = at(".house", stop), [x, y] = middle(house, street), w = house.offsetWidth, small = w * .4, slot = n - Number(n > listed);
      found.push([stop, {
        "--dx": px(fromX - x), "--dy": px(fromY - y),
        // Each sheet flies a little higher than the one before it, and under the words of the scene.
        "--up": px(!stage ? Math.min(fromY - y, 0) - w * (1 + n * .11) : wide ? Math.max(under + words.offsetHeight + w * .25 + 12 - y, Math.min(fromY - y, 0) - w * (1.3 + n * .14)) : -w * 1.04),
        ...(stage && n !== listed && {
          "--tx": px((wide ? street.offsetWidth - (4 - slot) * (small + 14) - small / 2 : slot * (small + 14) + small / 2) - x),
          "--ty": px(under - y + (wide ? 27 : tallest + 11 + small * .315)),
        }),
      }]);
    });
    if (!stage) continue;
    const inside = at(".inside"), chamber = at(".chamber"), house = at(".listed .house", street), [x, y] = middle(house, stage), w = house.offsetWidth;
    found.push([chamber, { "--ox": px(x - w * .45 - inside.offsetLeft - chamber.offsetLeft), "--oy": px(y - w * .315 - inside.offsetTop - chamber.offsetTop), "--sx": w * .9 / chamber.offsetWidth, "--sy": w * .63 / chamber.offsetHeight }]);
  }
  for (const [part, values] of found) for (const [name, value] of Object.entries(values)) part.style.setProperty(name, String(value));
};

dress();
hold(document.getElementById(location.hash.slice(1)));
new ResizeObserver(measure).observe(landing);
document.fonts.ready.then(measure);
settle();
// The switch is also in the rooms, and in the system's own settings.
new MutationObserver(settle).observe(root, { attributeFilter: ["data-motion"] });
calm.addEventListener("change", settle);
once(".measured", ".facade", .4);
// Nobody reads a number that has not counted up yet.
once(".measured", "dl", .1);
once(".closing", ".both", .6);
for (const happens of ["popstate", "hashchange"]) addEventListener(happens, follow);

const load = () => { import("./start-home.js"); };
if (root.dataset.view === "rooms") load(); else requestAnimationFrame(() => { setTimeout(load); });
