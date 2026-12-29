import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ask, GIRL, press, review, says, WAY } from "./story.ts";

// Whether somebody who cannot see well, or who has only a keyboard, gets through the whole demo.
const ready = (page: Page) => expect(page.getByPlaceholder("Type a request…")).toBeVisible();
/** Opens a page anew. The blank page comes first, because a browser that already shows an address with a # does not load it again. */
const visit = async (page: Page, url: string) => { await page.goto("about:blank"); await page.goto(url); await ready(page); };

/** Nothing on the page, as it is now, stands in somebody's way: nothing that axe calls serious or critical, and no control that can be pressed but not seen. */
const open = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical").flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id}: ${target.join(" ")}`)), where).toEqual([]);
  expect.soft(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("button:enabled, a[href], input:enabled, select:enabled, textarea:enabled, summary, [role=button]")]
    .filter(one => one.checkVisibility({ visibilityProperty: true }) && !one.closest("[inert]"))
    .flatMap(one => { let clear = 1; for (let at: Element | null = one; at; at = at.parentElement) clear *= Number(getComputedStyle(at).opacity); return clear < .5 ? [one.textContent!.trim() || one.id] : []; })), `${where}: can be pressed, but not seen`).toEqual([]);
};

/** What is wrong with the place where the keyboard is now: it is nowhere, it is not marked, or it is not in sight. */
const lost = (page: Page) => page.evaluate(async () => {
  for (let was = -1; was !== scrollY;) { was = scrollY; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); }
  const one = document.activeElement as HTMLElement, name = `${one.tagName.toLowerCase()} "${(one.getAttribute("aria-label") ?? (one.closest("label") ?? one).textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50)}"`;
  if (one === document.body) return "nowhere";
  const { left, top, right, bottom } = one.getBoundingClientRect(), shown = [Math.max(left, 0), Math.max(top, 0), Math.min(right, innerWidth), Math.min(bottom, innerHeight)] as const;
  const spots = [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]].map(([x, y]) => [shown[0] + (shown[2] - shown[0]) * x!, shown[1] + (shown[3] - shown[1]) * y!] as const);
  if (shown[2] <= shown[0] || shown[3] <= shown[1] || !spots.some(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (one.contains(at) || at.contains(one) || one.closest("label")?.contains(at)); })) return `${name} is out of sight`;
  const marked = [one, one.closest("label")].some(part => part && getComputedStyle(part).outlineStyle !== "none" && parseFloat(getComputedStyle(part).outlineWidth) >= 2);
  return marked || /^h[1-6]$|^main$|^section$/.test(one.tagName.toLowerCase()) ? null : `${name} is not marked`;
});

for (const [width, height] of [[1440, 900], [320, 256]] as const) test(`the whole demo with the keyboard alone at ${width} × ${height}`, async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width, height });
  await visit(page, "/");
  const wrong = new Set<string>();
  /** Goes on with Tab until the button has the focus, and presses it. */
  const go = async (role: "button" | "link", name: string) => {
    const wanted = page.getByRole(role, { name }).first();
    await expect(wanted).toBeEnabled();
    const there = () => wanted.evaluate(one => one === document.activeElement);
    // Some buttons hand the focus on to the next one themselves.
    for (let n = 0; n < 80 && !await there(); n++) {
      await page.keyboard.press("Tab");
      const what = await lost(page);
      if (what) wrong.add(`${what}, on the way to "${name}"`);
    }
    if (await there()) return page.keyboard.press("Enter");
    throw new Error(`No way with Tab to "${name}"`);
  };
  await go("link", "Open the demo");
  for (const step of WAY) await go("button", step);
  await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();
  expect([...wrong]).toEqual([]);
});

test("whoever goes on with Tab while the page still finishes a step is not pulled away from there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#question");
  await ask(page, GIRL);
  await press(page, "Sit at Dahlia's desk");
  await press(page, "Open P1");
  await page.setViewportSize({ width: 320, height: 256 });
  // The desk reads its list again after every step. Here that takes a second.
  await page.route("**/api/v1/desk", async route => { await new Promise(done => setTimeout(done, 1_000)); await route.continue(); });
  await press(page, "Look closer");
  await expect(page.getByRole("button", { name: "Open a contact" })).toBeVisible();
  await page.keyboard.press("Tab");
  const here = page.getByRole("button", { name: "Change the verdict" });
  await expect(here).toBeFocused();
  await expect(here).toBeInViewport({ ratio: 1 });
  await says(page, "Decided: Look closer.");
  await expect(here).toBeInViewport({ ratio: 1 });
});

// The last parts of the front page are laid out only when somebody comes near, and its scenes stand still while the page moves on.
for (const [width, height] of [[1440, 900], [375, 812]] as const) for (const reducedMotion of ["no-preference", "reduce"] as const) test(`Tab reaches everything on the front page, in its order, at ${width} px with motion: ${reducedMotion}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion });
  await page.setViewportSize({ width, height });
  await visit(page, "/");
  if (reducedMotion === "no-preference") await page.getByRole("button", { name: "Play it once more" }).waitFor();
  const all = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.landing :is(a[href], button:enabled, summary, [tabindex='0'])")]
    .filter(one => one.checkVisibility({ visibilityProperty: true })).map(one => one.textContent!.trim().replace(/\s+/g, " ")));
  const reached: string[] = [], wrong: string[] = [];
  for (let n = 0; n < 60 && reached.length < all.length; n++) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => document.activeElement!.closest("main.landing") && document.activeElement!.textContent!.trim().replace(/\s+/g, " "));
    if (name === null) continue;
    reached.push(name);
    const what = await lost(page);
    if (what) wrong.push(what);
  }
  expect(all).toContain("Look closer");
  expect(reached).toEqual(all);
  expect(wrong).toEqual([]);
});

for (const [width, height] of [[1440, 900], [375, 812]] as const) test(`the page stays where it is when the focus reaches what stands in sight at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  for (const url of ["/", "/#question", "http://localhost:4106/"]) {
    await visit(page, url);
    // The bar at the end of the room has a button as soon as there is something to send.
    if (url === "/#question") for (const step of WAY.slice(0, 3)) await press(page, step);
    const { reached, moved } = await page.evaluate(async () => {
      const still = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))), far = document.documentElement.scrollHeight - innerHeight, reached: string[] = [], moved: string[] = [];
      for (const one of document.querySelectorAll<HTMLElement>(":is(.head, .act, .talk) :is(a[href], button:enabled, input:enabled, summary)")) for (const part of [.2, .5, .8]) {
        (document.activeElement as HTMLElement).blur();
        scrollTo({ top: Math.round(far * part), behavior: "instant" });
        await still();
        const { top, bottom, height } = one.getBoundingClientRect(), was = scrollY, name = one.textContent!.trim() || one.getAttribute("aria-label")!;
        if (!height || top < 0 || bottom > innerHeight || !one.checkVisibility({ visibilityProperty: true })) continue;
        one.focus();
        await still();
        reached.push(name);
        if (Math.abs(scrollY - was) > 1) moved.push(`${name}: ${Math.round(scrollY - was)} px`);
      }
      return { reached, moved };
    });
    expect(reached, url).toContain("N of 2");
    if (url === "/#question") expect(reached).toContain("Ask 6 registries about 7 signs");
    expect(moved, url).toEqual([]);
  }
});

test("what an agent has done can be read with the keyboard alone, and the way back is kept", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "/#question");
  const agent = page.getByRole("button", { name: /^Aster registry/ }), more = page.getByRole("dialog", { name: "More about this agent" });
  await expect(agent).toBeVisible();
  for (const key of ["Enter", " "]) {
    await agent.focus();
    await page.keyboard.press(key);
    await expect(more).toContainText("Nothing yet.");
    await expect(more.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(more.getByRole("button", { name: "Close" }), "the page behind it is covered").toBeFocused();
    await open(page, "the window about an agent");
    await page.keyboard.press(key === " " ? "Escape" : "Enter");
    await expect(more).toBeHidden();
    await expect(agent).toBeFocused();
  }
});

test("in a low window the settings come into sight when they open", async ({ page }) => {
  for (const [width, height] of [[812, 375], [320, 256], [375, 812]] as const) {
    await page.setViewportSize({ width, height });
    await visit(page, "/#question");
    await press(page, "Show the conversation");
    // Not a click, because that would scroll by itself.
    await page.getByText("AI model settings").press("Enter");
    const first = page.getByText("Without an AI key of your own, a script on this site answers.");
    await expect.poll(() => first.evaluate(one => { const { x, y } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + 5, y + 10)); }), `its first line can be read at ${width} × ${height}`).toBe(true);
  }
});

test("in the high contrast of a system the next step still stands out, although its colour is gone", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name }).first();
  const look = (one: Locator) => one.evaluate(one => { const { backgroundColor, color } = getComputedStyle(one); return [backgroundColor, color]; });
  /** It is filled with the colour that the letters of every other button have, and so is the ring around it. */
  const standsOut = async (next: Locator, other: Locator) => {
    const [fill, letters] = await look(other);
    await expect.poll(() => look(next)).toEqual([letters, fill]);
    await expect(next).toHaveCSS("outline-color", letters!);
  };
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    await visit(page, "/#question");
    const next = button("Find the signs in this story"), other = button("Tick all 6 registries");
    await standsOut(next, other);
    await next.hover();
    await standsOut(next, other);
    // While a card asks, its first answer is the next step, and nothing else is.
    await page.getByPlaceholder("Type a request…").fill("I don't want companies to read this. Which registries fit?");
    await press(page, /^Send$/);
    await expect(page.getByRole("group", { name: "Contact 6 sites on your behalf?" })).toBeVisible();
    await standsOut(button("Allow all"), button("Decline"));
    const plain = await look(other);
    await expect.poll(() => look(next)).toEqual(plain);
    await page.goto("/");
    await expect.poll(() => look(page.getByRole("main").getByRole("link", { name: "Open the demo" }).first())).toEqual(plain.reverse());
  }
});

for (const [width, height] of [[1440, 900], [375, 812]] as const) test.describe(`at ${width} px`, () => {
  // Colours are measured once they rest.
  test.use({ viewport: { width, height }, reducedMotion: "reduce" });

  test("every step of the demo is open to everybody", async ({ page }) => {
    test.setTimeout(120_000);
    await visit(page, "/");
    await open(page, "the front page");
    await page.getByRole("main").getByRole("link", { name: "Open the demo" }).first().click();
    await expect(page.getByRole("checkbox", { name: "Fern" })).toBeVisible();
    await open(page, "the question");
    // On a phone the button leads to the wishes before it sends the signs.
    for (const step of width < 900 ? WAY.toSpliced(WAY.indexOf("Send the signs"), 0, "Next: your wishes") : WAY) {
      const { origin } = new URL(page.url());
      await press(page, step);
      // These lead to another site. Until it is there, the old page still looks ready.
      if (/^Sit at |^Read the letter/.test(step)) await page.waitForURL(url => url.origin !== origin);
      await page.waitForLoadState();
      await ready(page);
      await open(page, `after "${step}"`);
    }
    await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();
  });

  for (const [where, url, there] of [["the wishes", "/#wishes", "Video call"], ["no letters yet", "/#letters", null], ["a door", "/door/", null], ["the other home", "http://localhost:4102/", null], ["the front of a registry", "http://localhost:4106/", null], ["a desk with nothing on it", "http://localhost:4104/desk/", null]] as const) test(`${where}: open to everybody`, async ({ page }) => {
    await visit(page, url);
    if (there) await expect(page.getByRole("button", { name: there })).toBeVisible();
    await open(page, where);
  });

  test("the blind review is open to everybody", async ({ page }) => {
    await review(page);
    await open(page, "the review");
  });

  test("the conversation is open to everybody, also while it asks", async ({ page }) => {
    await visit(page, "/#question");
    if (width < 1200) await press(page, "Show the conversation");
    await page.getByText("AI model settings").click();
    await open(page, "the settings");
    await page.getByText("AI model settings").click();
    await page.getByPlaceholder("Type a request…").fill("I don't want companies to read this. Which registries fit?");
    await press(page, /^Send$/);
    await expect(page.getByRole("group", { name: "Contact 6 sites on your behalf?" })).toBeVisible();
    await open(page, "a card that asks");
    await press(page, "Developer");
    await open(page, "the developer's view");
  });
});
