import { expect, test, type Page } from "@playwright/test";

// What every page has in common: its frame, how it draws itself again, and what it says when something goes wrong.

const says = (page: Page, words: string | RegExp) => expect(page.locator("#news")).toHaveText(words);

/** Draws one piece of page after the other with the page's own modules, and hands the box to the test. */
const drawing = async (page: Page, first: string) => {
  await page.goto("http://localhost:4102/door/");
  await page.evaluate(async first => {
    const [{ patch }, { Markup }] = await Promise.all([import(new URL("page/patch.js", location.href).href), import(new URL("page/html.js", location.href).href)]);
    document.body.innerHTML = `<div id="box"></div>`;
    Object.assign(window, { redraw: (text: string) => patch(document.querySelector("#box")!, new Markup(text)) });
    (window as any).redraw(first);
  }, first);
  return (text: string) => page.evaluate(text => (window as any).redraw(text), text);
};

test.describe("drawing a page again", () => {
  test("keeps what somebody is typing, where they are in it, and what they had open", async ({ page }) => {
    const redraw = await drawing(page, `<p>One</p><section><h2>Pair</h2><textarea id="comment"></textarea><details id="more"><summary>More</summary><p>Inside</p></details></section>`);
    await page.locator("#comment").fill("Half a sentence");
    await page.locator("#comment").evaluate((box: HTMLTextAreaElement) => { box.focus(); box.setSelectionRange(5, 6); (window as any).was = box; });
    await page.locator("summary").evaluate(summary => (summary.parentElement as HTMLDetailsElement).open = true);
    await redraw(`<p class="new">One changed</p><p>Two</p><section><h2>Pair P1</h2><p>New above it</p><textarea id="comment">What the server has</textarea><details id="more"><summary>More</summary><p>Inside, changed</p></details></section>`);
    expect(await page.locator("#comment").evaluate((box: HTMLTextAreaElement) => [box === (window as any).was, document.activeElement === box, box.value, box.selectionStart, box.selectionEnd])).toEqual([true, true, "Half a sentence", 5, 6]);
    await expect(page.getByText("Inside, changed")).toBeVisible();
    await expect(page.locator("#box > p")).toHaveText(["One changed", "Two"]);
  });

  test("an envelope that changes stays the same envelope, so that its flap can turn", async ({ page }) => {
    const envelope = (key: string, state: string) => `<li data-key="${key}" data-state="${state}"><b>${state}</b></li>`;
    const redraw = await drawing(page, `<ul>${envelope("a", "waiting")}${envelope("b", "waiting")}</ul>`);
    await page.locator("li").evaluateAll(all => all.forEach((one, n) => { (one as any).born = n; }));
    await redraw(`<ul>${envelope("new", "waiting")}${envelope("b", "sealed")}${envelope("a", "sealed")}</ul>`);
    expect(await page.locator("li").evaluateAll(all => all.map(one => [(one as HTMLElement).dataset.key, (one as HTMLElement).dataset.state, one.textContent, (one as any).born ?? null]))).toEqual([["new", "waiting", "waiting", null], ["b", "sealed", "sealed", 1], ["a", "sealed", "sealed", 0]]);
  });

  test("shows a tick, a choice and a closed door the way the page has them", async ({ page }) => {
    const redraw = await drawing(page, `<input type="checkbox" id="tick"><select id="child"><option value="f1" selected>Girl</option><option value="f2">Boy</option></select><button id="go">Go</button>`);
    await page.locator("#tick").check();
    await redraw(`<input type="checkbox" id="tick"><select id="child"><option value="f1">Girl</option><option value="f2" selected>Boy</option></select><button id="go" disabled>Go</button>`);
    await expect(page.locator("#tick")).not.toBeChecked();
    await expect(page.locator("#child")).toHaveValue("f2");
    await expect(page.locator("#go")).toBeDisabled();
    await redraw(`<input type="checkbox" id="tick" checked><select id="child"><option value="f1" selected>Girl</option><option value="f2">Boy</option></select><button id="go">Go</button>`);
    await expect(page.locator("#tick")).toBeChecked();
    await expect(page.locator("#child")).toHaveValue("f1");
    await expect(page.locator("#go")).toBeEnabled();
  });

  test("a button that is gone hands the focus to the heading of its part, and never to the top of the page", async ({ page }) => {
    const redraw = await drawing(page, `<h2>First</h2><section id="contact"><h2>First contact</h2><div><button id="open">Open a contact</button></div></section>`);
    await page.locator("#open").focus();
    for (const words of ["Both homes were asked.", "Both doors are open."]) {
      await redraw(`<h2>First</h2><section id="contact"><h2>First contact</h2><p>${words}</p></section>`);
      // The browser takes the focus away from what cannot hold it any more, but only with its next picture.
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(page.getByRole("heading", { name: "First contact" })).toBeFocused();
    }
    // Somebody who is busy elsewhere is left alone.
    await redraw(`<h2>First</h2><button id="other">Other</button><section id="contact"><h2>First contact</h2><button id="open">Open a contact</button></section>`);
    await page.locator("#other").focus();
    await redraw(`<h2>First</h2><button id="other">Other</button><section id="contact"><h2>First contact</h2></section>`);
    await expect(page.locator("#other")).toBeFocused();
  });

  test("something that moves to another part of the page takes the focus with it", async ({ page }) => {
    const redraw = await drawing(page, `<section><h2>Marked</h2></section><section><h2>Others</h2><input type="checkbox" id="tremor"></section>`);
    await page.locator("#tremor").focus();
    await redraw(`<section><h2>Marked</h2><input type="checkbox" id="tremor"></section><section><h2>Others</h2></section>`);
    await expect(page.locator("#tremor")).toBeFocused();
  });

  test("leaves the inside of a part alone that another script fills", async ({ page }) => {
    const redraw = await drawing(page, `<p>One</p><div data-own id="lines"></div>`);
    await page.locator("#lines").evaluate(box => { box.innerHTML = "<i>drawn by hand</i>"; });
    await redraw(`<p>Two</p><div data-own id="lines" class="read"></div>`);
    await expect(page.locator("#lines.read i")).toHaveText("drawn by hand");
  });
});

test("the first key press offers to skip to the content, and the brand leads to the front page", async ({ page }) => {
  await page.goto("http://localhost:4103/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();
  await expect(page.getByRole("link", { name: "N of 2" })).toHaveAttribute("href", "http://localhost:4101/");
});

test("the pages of a registry point to each other and back to the asking family", async ({ page }) => {
  await page.goto("http://localhost:4106/");
  const nav = page.getByRole("navigation", { name: "This registry" });
  await expect(nav.getByRole("link", { name: "The rules" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "The desk" }).click();
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  await expect(nav.getByRole("link", { name: "The desk" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Back to the asking family's page" }).click();
  await expect(page).toHaveURL(/^http:\/\/localhost:4101\//);
});

test("a registry promises in its own language, with the English words beside it", async ({ page }) => {
  await page.goto("http://localhost:4106/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dahlia registry");
  await expect(page.getByRole("definition")).toHaveText(["4 signs", "180 days", "Coordinators only", "None", "With nobody"]);
  const own = page.locator("[lang=es]");
  await expect(own).toHaveCount(6);
  await expect(own.first()).toContainText("Cuánto tiempo la guardamos");
  await expect(page.getByRole("heading", { name: "How long we keep it" })).toBeVisible();
  // An English registry says it once.
  await page.goto("http://localhost:4103/");
  await expect(page.getByRole("heading", { name: "Sharing" })).toHaveCount(1);
  await expect(page.locator("main [lang]")).toHaveCount(0);
});

test("a site that never answers is given up after eight seconds, and the page says what to do", async ({ page }) => {
  let answers = false;
  await page.route("**/api/v1/seats", route => answers ? route.continue() : undefined);
  await page.goto("http://localhost:4104/desk/");
  await expect(page.getByText("Opening the desk…")).toBeVisible();
  await expect(page.getByRole("heading", { name: "This site did not answer." })).toBeVisible({ timeout: 9_500 });
  await expect(page.getByText("Check your connection, then load the page again.")).toBeVisible();
  // Without its route the request that hangs would be answered at once. Where the page's own limit has not run out yet, the desk would then open by itself, without this button.
  answers = true;
  await page.getByRole("button", { name: "Load the page again" }).click();
  await expect(page.getByRole("button", { name: /^Open P/ }).first()).toBeVisible();
});

test("a page whose files never come says so after eight seconds too", async ({ context }) => {
  const silent = [
    ["http://localhost:4101/#question", "**/page/start-home.js", "Opening the page…"], ["http://localhost:4102/", "**/samples.json", "Opening the page…"],
    ["http://localhost:4106/", "**/page/start-front.js", "Reading the rules…"], ["http://localhost:4106/desk/", "**/page/start-desk.js", "Opening the desk…"],
  ] as const;
  await Promise.all(silent.map(async ([url, file, meanwhile]) => {
    const page = await context.newPage();
    let comes = false;
    await page.route(file, route => comes ? route.continue() : undefined);
    await page.goto(url, { waitUntil: "commit" });
    await expect(page.getByText(meanwhile)).toBeVisible();
    await expect(page.getByRole("heading", { name: "This site did not answer." }), file).toBeVisible({ timeout: 9_500 });
    await expect(page.getByText("Check your connection, then load the page again.")).toBeVisible();
    await expect(page.getByText(meanwhile)).toBeHidden();
    // Without its route the file would arrive at once, and what it draws would take the place of this button.
    comes = true;
    await page.getByRole("button", { name: "Load the page again" }).click();
    // This button stands at the end of a page that has its seat.
    await expect(page.getByRole("button", { name: "Open a new demo world" }), file).toBeVisible();
  }));
});

test("too many requests: the page says when to go on", async ({ page }) => {
  const busy = (headers: Record<string, string>) => page.route("**/api/v1/seats", route => route.fulfill({ status: 429, headers, contentType: "application/problem+json", body: JSON.stringify({ type: "/problems/rate-limited", title: "Too many requests", status: 429 }) }));
  await busy({ "Retry-After": "120" });
  await page.goto("http://localhost:4104/desk/");
  const said = async (words: string) => { await expect(page.getByRole("heading", { name: "Too many requests from here." })).toBeVisible(); await expect(page.locator(".state-block p")).toHaveText(words); };
  await said("You can go on in 2 minutes.");
  await busy({ "Retry-After": "20" });
  await page.reload();
  await said("You can go on in 1 minute.");
  await busy({});
  await page.reload();
  await said("Wait a few minutes, then load the page again.");
});

test("the rules of a registry are public, so they can be read without a visit too", async ({ page }) => {
  await page.route("**/api/v1/seats", route => route.fulfill({ status: 429, headers: { "Retry-After": "600" }, contentType: "application/problem+json", body: JSON.stringify({ type: "/problems/rate-limited", title: "Too many requests", status: 429 }) }));
  await page.goto("http://localhost:4103/");
  await expect(page.getByText("We share questions with partner companies that develop medicines.")).toBeVisible();
  await says(page, "Too many requests from here. You can go on in 10 minutes.");
});

test("a message can be put away, and a pause of all motion is remembered", async ({ page }) => {
  await page.goto("http://localhost:4106/desk/");
  await says(page, "New demo world. To see your own question, come here from the family page.");
  await page.getByRole("button", { name: "Close this message" }).click();
  await says(page, "");
  await expect(page.getByRole("button", { name: "Close this message" })).toBeHidden();
  await page.getByRole("button", { name: "Pause motion" }).click();
  await says(page, "Motion is paused.");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await page.getByRole("button", { name: "Play motion" }).click();
  await says(page, "Motion is on.");
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", "off");
});

test("whoever asked their system for less motion finds that said, and no button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://localhost:4106/desk/");
  await expect(page.getByText("Motion is off in your system settings.")).toBeVisible();
  await expect(page.getByRole("button", { name: /motion$/ })).toHaveCount(0);
});

test("a page brings its own letters along and asks no other address for anything", async ({ page }) => {
  const elsewhere: string[] = [];
  page.on("request", request => { if (!/^(http:\/\/localhost:4106\/|data:)/.test(request.url())) elsewhere.push(request.url()); });
  await page.goto("http://localhost:4106/");
  await expect(page.getByRole("heading", { name: "How long we keep it" })).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(font => font.status === "loaded" && !font.family.includes("Fallback")).map(font => font.family.replaceAll('"', "")).sort(); })).toEqual(["Atkinson Hyperlegible Next", "Besley"]);
  expect(elsewhere).toEqual([]);
});

test("without JavaScript a page still says what it is", async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto("http://localhost:4102/door/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The door of Second family home");
  await expect(page.getByText("It needs the key to this door")).toBeVisible();
  // Playwright does not look for words inside this element, so it is named.
  await expect(page.locator("noscript p")).toHaveText("This page needs JavaScript.");
  await expect(page.locator("noscript p")).toBeVisible();
  await expect(page.locator("#assistant")).toBeHidden();
});

for (const [width, height] of [[1440, 900], [1024, 768], [375, 812], [320, 568]] as const) test(`nothing pushes a page aside at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  for (const url of ["http://localhost:4106/", "http://localhost:4102/door/", "http://localhost:4101/#letters"]) {
    await page.goto(url);
    await expect(page.getByPlaceholder("Type a request…")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBe(width);
    // However little a room has to say, it reaches down to the end of the page.
    expect(await page.evaluate(() => document.querySelector("#content")!.getBoundingClientRect().bottom - document.querySelector("#content .end")!.getBoundingClientRect().bottom), url).toBeLessThan(1);
  }
});
