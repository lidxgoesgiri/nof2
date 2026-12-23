// One switch for everything that moves on this site. This browser remembers it, and early.js reads it before the first picture.
const root = document.documentElement;

export const paused = () => root.dataset.motion === "off";
/** Turns it over and returns what the page says about it. */
export const turnMotion = () => {
  const on = paused();
  root.dataset.motion = on ? "on" : "off";
  // A browser that lets a page keep nothing only forgets it.
  try { if (on) localStorage.removeItem("nof2-motion"); else localStorage.setItem("nof2-motion", "off"); } catch {}
  return on ? "Motion is on." : "Motion is paused.";
};
