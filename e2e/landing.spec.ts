import { expect, test, type Page } from "@playwright/test";
import { press, room } from "./story.ts";

// The front page of the first home: how it leads into the rooms, what moves on it, and what is left when nothing may move.

const front = (page: Page) => page.getByRole("heading", { level: 1, name: "Is there another child like mine?" });
const rooms = (page: Page) => page.getByRole("heading", { level: 1, name: "First family home" });
const message = (page: Page) => page.getByRole("textbox", { name: "Message to the assistant" });
const lines = (page: Page) => page.locator("#ns-msgs .ns-msg.user");
const focused = (page: Page) => page.evaluate(() => document.activeElement?.id);
const place = (page: Page) => page.evaluate(() => Math.round(scrollY));
/** Marks the document, so that a test can tell whether the page was loaded again. */
const mark = (page: Page) => page.evaluate(() => { (window as any).same = true; });
const marked = (page: Page) => page.evaluate(() => Boolean((window as any).same));
/** Writes down which of the two views somebody gets to see, from the first picture on. */
const watch = (page: Page) => page.addInitScript(() => {
  const seen: string[] = (window as any).seen = [];
  const look = () => { for (const id of ["landing", "content"]) if (document.getElementById(id)?.checkVisibility() && !seen.includes(id)) seen.push(id); requestAnimationFrame(look); };
  requestAnimationFrame(look);
});
/** Scrolls a scene that stands still while the page moves on to one point of it. */
const goTo = (page: Page, id: string, p: number) => page.evaluate(async ([id, p]) => {
  const scene = document.getElementById(id as string)!, track = scene.querySelector<HTMLElement>(".track") ?? scene, stage = track.querySelector<HTMLElement>(".stage")!;
  scrollTo({ top: track.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--head")) + (p as number) * (track.offsetHeight - stage.offsetHeight), behavior: "instant" });
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
}, [id, p]);
/** How many envelopes of the first picture are closed. */
const shut = (page: Page) => page.locator(".hero .six .paper").evaluateAll(all => all.filter(one => Number(getComputedStyle(one).opacity) > .5).length);
const running = (page: Page) => page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === "running").length);

test.describe("two views under one address", () => {
  test("the demo opens without loading again, and Back returns to where somebody left", async ({ page }) => {
    await page.goto("/");
    await expect(front(page)).toBeVisible();
    await expect(rooms(page)).toBeHidden();
    await expect(page).toHaveTitle("N of 2: ask many registries at once");
    await mark(page);
    await page.locator("#registries").scrollIntoViewIfNeeded();
    const button = page.locator("#closing").getByRole("link", { name: "Open the demo" });
    await button.scrollIntoViewIfNeeded();
    const left = await place(page);
    expect(left).toBeGreaterThan(3000);
    await button.click();
    await expect(page).toHaveURL("http://localhost:4101/#question");
    await expect(rooms(page)).toBeVisible();
    await expect(front(page)).toBeHidden();
    await expect(page).toHaveTitle("First family home, N of 2");
    await expect.poll(() => focused(page)).toBe("content");
    expect(await place(page)).toBe(0);
    await expect(page.getByRole("heading", { name: "The story" })).toBeVisible();
    await page.goBack();
    await expect(front(page)).toBeVisible();
    await expect(page).toHaveURL("http://localhost:4101/");
    await expect(page).toHaveTitle("N of 2: ask many registries at once");
    await expect.poll(async () => Math.abs(await place(page) - left)).toBeLessThan(60);
    expect(await focused(page)).toBe("landing");
    await page.goForward();
    await expect(rooms(page)).toBeVisible();
    expect(await marked(page)).toBe(true);
  });

  for (const [address, view] of [["/", "landing"], ["/#how", "landing"], ["/#sent", "content"], ["/#wishes", "content"]] as const) test(`${address} shows only its own view, from the first picture on`, async ({ page }) => {
    await watch(page);
    await page.goto(address);
    await expect(view === "landing" ? front(page) : rooms(page)).toBeVisible();
    // Until the assistant is there, everything has been loaded.
    await expect(message(page)).toBeVisible();
    expect(await page.evaluate(() => (window as any).seen)).toEqual([view]);
    expect(await page.locator("main:not([hidden])").evaluateAll(all => all.map(({ id }) => id)), "a page has one main part").toEqual([view]);
    if (address === "/#how") await expect(page.getByRole("heading", { name: "Registries get the signs. Never the story." })).toBeInViewport();
    if (address === "/#sent") await expect(page.getByText("No question sent yet.")).toBeVisible();
  });

  test("the name of the demo and How it works lead back to the front page, and the conversation stays", async ({ page }) => {
    await page.goto("/#sent");
    await message(page).fill("Which questions did I send?");
    await message(page).press("Enter");
    await expect(lines(page)).toHaveText(["Which questions did I send?"]);
    await mark(page);
    await page.getByRole("link", { name: "N of 2", exact: true }).click();
    await expect(front(page)).toBeVisible();
    await expect(page).toHaveURL("http://localhost:4101/");
    expect([await place(page), await focused(page)]).toEqual([0, "landing"]);
    expect(await page.locator("main:not([hidden])").evaluateAll(all => all.map(({ id }) => id))).toEqual(["landing"]);
    await page.goBack();
    await expect(page.getByText("No question sent yet.")).toBeVisible();
    await page.getByRole("link", { name: "How it works" }).click();
    await expect(page.getByRole("heading", { name: "Registries get the signs. Never the story." })).toBeInViewport();
    await expect(page).toHaveURL("http://localhost:4101/#how");
    await expect(lines(page)).toHaveText(["Which questions did I send?"]);
    expect(await marked(page)).toBe(true);
  });

  test("what the assistant does opens the room it belongs to, and the message box keeps the focus", async ({ page }) => {
    await page.goto("/");
    await message(page).fill("Read my story and find the signs in it.");
    await message(page).press("Enter");
    await expect(page).toHaveURL("http://localhost:4101/#question");
    await expect(rooms(page)).toBeVisible();
    await expect(page.locator(".sign.marked")).toHaveCount(7);
    expect(await focused(page)).toBe("ns-input");
    await page.goBack();
    await expect(front(page)).toBeVisible();
    await message(page).fill("Letters only, please.");
    await message(page).press("Enter");
    await expect(page).toHaveURL("http://localhost:4101/#wishes");
    await expect(page.getByRole("heading", { name: "Your wishes for a first contact" })).toBeVisible();
    expect(await focused(page)).toBe("ns-input");
  });

  test("a new visit reads about its demo world in the rooms, not over the front page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#news")).toHaveText(/^New demo world\./);
    await expect(page.locator("#news")).toBeHidden();
    await page.locator(".hero").getByRole("link", { name: "Open the demo" }).click();
    await expect(page.locator("#news")).toBeVisible();
    await expect(page.locator("#news")).toHaveText(/^New demo world\. It lasts 72 hours\./);
  });

  test("an answer that nobody saw is announced on the front page too", async ({ page }) => {
    let answer = () => {};
    const hidden = new Promise<void>(done => { answer = done; });
    await page.route("**/api/llm/**", async route => { await hidden; await route.continue(); });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
    await message(page).fill("Which questions did I send?");
    await message(page).press("Enter");
    await page.getByRole("button", { name: "Hide the conversation" }).click();
    answer();
    await expect(page.getByText("The assistant has answered. Open the conversation to read it.")).toBeVisible();
    await expect(front(page)).toBeVisible();
    await press(page, "Close this message");
    await expect(page.locator("#news")).toHaveText("");
    expect(await focused(page)).toBe("landing");
  });

  test("a site that gives no seat still explains itself, and the rooms say what happened", async ({ page }) => {
    await page.route("**/api/v1/seats", route => route.abort());
    await page.goto("/");
    await expect(front(page)).toBeVisible();
    await page.locator(".hero").getByRole("link", { name: "Open the demo" }).click();
    await expect(page.getByRole("heading", { name: "This site did not answer." })).toBeVisible();
  });
});

test.describe("the first picture", () => {
  test("plays once when it is seen, can be played again, and draws its house only once in a visit", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator(".hero"), again = page.getByRole("button", { name: "Play it once more" });
    // The title is there from the first picture on, also while things move.
    expect(await front(page).evaluate(one => getComputedStyle(one).opacity)).toBe("1");
    await expect(hero).toHaveAttribute("data-run", "first");
    await expect(again).toBeHidden();
    expect(await hero.evaluate(one => Math.max(...one.getAnimations({ subtree: true }).map(({ effect }) => Number(effect!.getComputedTiming().endTime))))).toBeLessThanOrEqual(3800);
    await expect(again).toBeVisible();
    expect(await shut(page)).toBe(6);
    await again.focus();
    await page.keyboard.press("Enter");
    await expect(again).toBeDisabled();
    expect(await shut(page)).toBe(0);
    // Whoever pressed it with the keyboard is still there, and a second press does not begin anew.
    await expect(again).toBeFocused();
    const began = await hero.evaluate(one => one.getAnimations({ subtree: true })[0]!.startTime);
    await page.keyboard.press("Enter");
    expect(await hero.evaluate(one => one.getAnimations({ subtree: true })[0]!.startTime)).toBe(began);
    await expect(again).toBeEnabled();
    expect(await shut(page)).toBe(6);
    await page.reload();
    await expect(hero).toHaveAttribute("data-run", "again");
    await expect(page.locator(".hero .house.home .front")).toHaveCSS("opacity", "1");
  });

  test("waits until somebody can see it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 300 });
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.locator(".hero").getAttribute("data-run")).toBeNull();
    expect([await shut(page), await page.locator(".hero .street").evaluate(one => one.getAnimations({ subtree: true }).length)]).toEqual([0, 0]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(".hero")).toHaveAttribute("data-run", "first");
    // The house and the registries begin at the same moment.
    const begins = await page.locator(".hero .street").evaluate(one => one.getAnimations({ subtree: true }).map(({ startTime }) => Number(startTime)));
    expect(Math.max(...begins) - Math.min(...begins)).toBeLessThan(20);
    await expect(page.getByRole("button", { name: "Play it once more" })).toBeVisible();
  });
});

test.describe("the scenes", () => {
  test("Look closer waits for a person, and the keyboard finds it where it can be seen", async ({ page }) => {
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    const look = page.locator(".look");
    await expect(look).toHaveText("Look closer");
    await page.getByRole("link", { name: "See how it works" }).focus();
    for (let n = 0; n < 6 && !await look.evaluate(one => one === document.activeElement); n++) await page.keyboard.press("Tab");
    await expect(look).toBeFocused();
    await expect(look).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".record")).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await expect(look).toHaveText("You decided: look closer");
    await expect(page.getByRole("heading", { name: "Two homes agree before anyone writes" })).toBeInViewport();
    await expect(page).toHaveURL("http://localhost:4101/");
  });

  test("until the family has left, nothing about Dahlia differs from the others", async ({ page }) => {
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    for (const p of [.02, .12, .2, .3, .42, .5, .565]) {
      await goTo(page, "same", p);
      const looks = await page.locator(".street.live .stop:has(.reg)").evaluateAll(all => all.map(one => {
        const paper = one.querySelector(".paper")!, seen = (name: string) => Number(getComputedStyle(one.querySelector(name)!).opacity).toFixed(2);
        return { place: one.querySelector("b:not(.word)")!.textContent, top: Math.round(paper.getBoundingClientRect().top), width: Math.round(paper.getBoundingClientRect().width), order: Number(getComputedStyle(one as HTMLElement).getPropertyValue("--i")), paper: seen(".paper"), word: seen(".word") };
      }));
      expect(looks.map(({ place }) => place)).toEqual(["Aster", "Birch", "Cedar", "Dahlia", "Elm", "Fern"]);
      expect(new Set(looks.map(({ top, width }) => `${top} ${width}`)).size, `p ${p}`).toBe(1);
      // They close one after the other in the order of the list, so Dahlia never stands further than its neighbours allow.
      const done = looks.map(({ paper }) => Number(paper));
      expect(done, `p ${p}`).toEqual([...done].sort((a, b) => b - a));
      await expect(page.locator(".inside .record")).toHaveCSS("opacity", "0");
    }
    await goTo(page, "same", .5);
    expect(await page.locator(".street.live .stop:has(.reg)").evaluateAll(all => new Set(all.map(one => [...one.querySelectorAll(".paper, .word, .flap")].map(part => `${getComputedStyle(part).opacity} ${getComputedStyle(part).transform}`).join())).size)).toBe(1);
  });

  test("the numbers count up once when they are seen, and are never read half counted", async ({ page }) => {
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    const facade = page.getByRole("img", { name: "34 of 100 windows are lit, 3 are half lit, 63 are dark." });
    expect(await page.locator(".measured dt .vh").allTextContents()).toEqual(["34 to 37 of 100", "22 to 1", "350", "400"]);
    await facade.scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator(".measured .count").evaluateAll(all => all.map(one => getComputedStyle(one, "::before").content))).toEqual(Array(5).fill(expect.stringContaining("counter")));
    await expect.poll(() => page.locator(".measured .count").evaluateAll(all => all.map(one => Number(getComputedStyle(one).getPropertyValue("--upto"))))).toEqual([34, 37, 22, 350, 400]);
  });

  test("the same letter rises in both homes, and N of 1 becomes N of 2", async ({ page }) => {
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    await page.locator(".both").scrollIntoViewIfNeeded();
    const digits = page.locator(".digit i"), inSight = (n: number) => digits.nth(n).evaluate(one => { const { top, bottom } = one.getBoundingClientRect(), box = one.closest(".digit")!.getBoundingClientRect(); return top >= box.top - 2 && bottom <= box.bottom + 2; });
    await expect.poll(async () => [await inSight(0), await inSight(1)]).toEqual([false, true]);
    expect(await page.locator(".both .house .glow").evaluateAll(all => all.map(one => getComputedStyle(one).opacity))).toEqual(["1", "1"]);
  });
});

test.describe("when nothing may move", () => {
  /** Everything that a scene says, in its still form. */
  const still = async (page: Page) => {
    expect(await running(page)).toBe(0);
    expect(await shut(page)).toBe(6);
    for (const seen of [".street.live", ".street.shut", ".inside", ".packages", ".facade", ".both"]) await expect(page.locator(seen), seen).toBeVisible();
    await expect(page.locator(".deal")).toBeHidden();
    await expect(page.locator(".caption")).toHaveCount(7);
    for (const caption of await page.locator(".caption").all()) await expect(caption).toHaveCSS("opacity", "1");
    await expect(page.getByRole("row", { name: "Language English Any, through an interpreter changed" })).toBeVisible();
    await expect(page.locator(".digit i").nth(1)).toBeVisible();
  };

  test("a pause holds for every scene, every page and the next visit", async ({ page, context }) => {
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    await press(page, "Pause motion");
    await expect(page.getByRole("button", { name: "Play motion" })).toBeVisible();
    await still(page);
    await expect(page.getByRole("button", { name: "Play it once more" })).toBeHidden();
    await page.locator(".hero").getByRole("link", { name: "Open the demo" }).click();
    await expect(page.getByRole("button", { name: "Play motion" })).toBeVisible();
    const next = await context.newPage();
    await next.goto("/");
    await expect(message(next)).toBeVisible();
    await still(next);
    await press(next, "Play motion");
    await expect(next.locator("html")).toHaveAttribute("data-motion", "on");
    await expect(next.locator(".street.shut")).toBeHidden();
  });

  test("whoever asked their system for less motion gets the still form, and no button", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(message(page)).toBeVisible();
    await still(page);
    await expect(page.locator(".landing").getByText("Motion is off in your system settings.")).toBeVisible();
    await expect(page.getByRole("button", { name: /motion$/ })).toHaveCount(0);
  });

  test("without JavaScript the whole page can be read, and nobody is sent into a demo that cannot open", async ({ browser }) => {
    const page = await (await browser.newContext({ javaScriptEnabled: false, baseURL: "http://localhost:4101" })).newPage();
    await page.goto("/");
    await expect(front(page)).toBeVisible();
    // Playwright passes over the words of a noscript element, so this looks for its place.
    await expect(page.locator(".without")).toBeVisible();
    expect(await page.locator(".without").textContent()).toBe("The demo needs JavaScript. This page explains how it works without it.");
    await expect(page.getByRole("link", { name: "Open the demo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /motion$/ })).toHaveCount(0);
    await expect(page.locator(".hero .word").first()).toBeVisible();
    for (const seen of [".street.shut", ".inside", ".packages", ".both"]) await expect(page.locator(seen), seen).toBeVisible();
    await expect(page.locator("#assistant")).toBeHidden();
  });

  test("a script that never arrives leaves the still form, not an empty street", async ({ page }) => {
    await page.route("**/page/landing.js", route => route.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
    expect(await shut(page)).toBe(6);
    await expect(page.locator(".hero .house.home .front")).toHaveCSS("opacity", "1");
  });
});

test("a window that takes its size late still shows the part that its address names, until somebody scrolls", async ({ page }) => {
  const title = page.getByRole("heading", { name: "What we measured, and what goes wrong" });
  await page.setViewportSize({ width: 262, height: 439 });
  await page.goto("/#measured");
  await expect(title).toBeInViewport();
  await page.setViewportSize({ width: 393, height: 659 });
  await expect(title).toBeInViewport({ ratio: 1 });
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 1500);
  await expect(title).not.toBeInViewport();
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(title).not.toBeInViewport();
});

test("the front page asks no other address for anything, and nothing on it breaks", async ({ page }) => {
  const elsewhere: string[] = [], broken: string[] = [];
  page.on("request", request => { if (!/^(http:\/\/localhost:4101\/|data:|blob:)/.test(request.url())) elsewhere.push(request.url()); });
  page.on("console", line => { if (line.type() === "error") broken.push(line.text()); });
  page.on("pageerror", error => broken.push(String(error)));
  await page.goto("/");
  await expect(message(page)).toBeVisible();
  for (const id of ["how", "same", "agree", "measured", "registries", "closing"]) await page.locator(`#${id}`).scrollIntoViewIfNeeded();
  await expect(page.getByRole("link", { name: "Read the paper behind the 15% (opens in a new tab)" })).toHaveAttribute("rel", "noopener");
  expect([elsewhere, broken]).toEqual([[], []]);
  await page.locator("#closing").getByRole("link", { name: "Open the demo" }).click();
  await room(page, "Wishes");
  await expect(page).toHaveURL("http://localhost:4101/#wishes");
});
