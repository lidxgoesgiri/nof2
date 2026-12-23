// Runs before anything is dressed, so that the first picture is already the right one: which view this address opens, and whether things may move.
// Without it nothing moves, and every scene of the front page shows its still form.
(root => {
  /** A browser that lets a page keep nothing still gets the page. @param {() => string | null} read */
  const kept = read => { try { return read(); } catch { return null; } };
  if (root.dataset.rooms?.split(" ").includes(location.hash.slice(1))) root.dataset.view = "rooms";
  root.dataset.motion = kept(() => localStorage.getItem("nof2-motion")) ? "off" : "on";
  // The first house is drawn once in a visit.
  if (kept(() => sessionStorage.getItem("nof2-drawn"))) root.dataset.drawn = "";
  // A scene that waits for a script that never comes would stay empty.
  addEventListener("error", ({ target }) => { if (target instanceof HTMLScriptElement) root.dataset.motion = "off"; }, true);
  // Nor does a page say for ever that it is opening, whatever hangs or breaks behind it. What it draws in the end takes the place of these words.
  setTimeout(() => {
    const late = document.getElementById("late"), meanwhile = late?.previousElementSibling, house = document.querySelector(".place .house")?.cloneNode(true);
    if (!late || !(meanwhile instanceof HTMLElement) || !(house instanceof HTMLElement)) return;
    house.style.setProperty("--fold", ".3");
    late.prepend(house);
    meanwhile.hidden = true;
    late.hidden = false;
    late.querySelector("button")?.addEventListener("click", () => { location.reload(); });
  }, 8_000);
})(document.documentElement);
