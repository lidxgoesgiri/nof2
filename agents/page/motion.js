// One switch for everything that moves on this site. This browser remembers it.
import { html } from "./html.js";
import { icon } from "./house.js";
import { button } from "./parts.js";

const KEY = "nof2-motion", root = document.documentElement;
/** A browser that lets a page keep nothing still gets the switch. It only forgets it. @param {(kept: Storage) => any} use */
const kept = use => { try { return use(localStorage); } catch { return null; } };

export const rememberMotion = () => { if (kept(all => all.getItem(KEY))) root.dataset.motion = "off"; };

export const motionButton = () => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return html`<p>Motion is off in your system settings.</p>`;
  const off = root.dataset.motion === "off";
  return button("motion", off ? "Play motion" : "Pause motion", async () => {
    if (off) { delete root.dataset.motion; kept(all => all.removeItem(KEY)); } else { root.dataset.motion = "off"; kept(all => all.setItem(KEY, "off")); }
    return off ? "Motion is on." : "Motion is paused.";
  }, { look: "link", free: true, pre: icon(off ? "play" : "pause") });
};
