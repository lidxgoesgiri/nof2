import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { changed } from "./story.ts";

// Where the conversation stands on a page: a column beside it, or a bar at the bottom with a sheet behind it. What the assistant can do is in agents.spec.ts.
const message = (page: Page) => page.getByPlaceholder("Type a request…"), send = (page: Page) => page.getByRole("button", { name: "Send", exact: true });
const show = (page: Page) => page.getByRole("button", { name: "Show the conversation" }), hide = (page: Page) => page.getByRole("button", { name: "Hide the conversation" });
const talk = (page: Page) => page.getByRole("log", { name: "Conversation" });
/** Opens a page anew. The blank page comes first, because a browser that already shows an address with a # does not load it again. */
const visit = async (page: Page, width: number, height: number, url = "/#question") => { await page.setViewportSize({ width, height }); await page.goto("about:blank"); await page.goto(url); await expect(message(page)).toBeVisible(); };
/** Asks without touching the message box, the way a button of the page does. */
const askFromPage = (page: Page, words: string) => page.evaluate(text => { document.querySelector<HTMLInputElement>("#ns-input")!.value = text; document.querySelector<HTMLButtonElement>("#ns-send")!.click(); }, words);
const COMPANIES = "I don't want companies to read this. Which registries fit?";
/** The card that asks before other sites are contacted, about six at once or about one. */
const card = (page: Page, whom = "6 sites") => page.getByRole("group", { name: `Contact ${whom} on your behalf?` });
/** Answers in the place of a language model, because there is none on this computer. */
const played = (route: Route, content: string) => {
  const model = "@cf/played/a-model-with-a-long-name", choice = (rest: object) => `data: ${JSON.stringify({ model, choices: [{ index: 0, ...rest }] })}\n\n`;
  return route.request().postDataJSON().stream ? route.fulfill({ contentType: "text/event-stream", body: `${choice({ delta: { role: "assistant", content } })}${choice({ delta: {}, finish_reason: "stop" })}data: [DONE]\n\n` })
    : route.fulfill({ json: { model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] } });
};
/** What somebody sees in the one colour that asks for a person. */
const marigold = (page: Page) => page.evaluate(() => [...document.querySelectorAll("button, a")].filter(one => getComputedStyle(one).backgroundColor === "rgb(249, 178, 51)" && one.checkVisibility({ visibilityProperty: true })).map(one => one.textContent));

for (const [width, height] of [[1440, 900], [1366, 641], [1024, 768], [812, 375], [375, 812], [375, 548]] as const) test(`the message box is in reach and hides nothing at ${width} × ${height}`, async ({ page }) => {
  await visit(page, width, height);
  for (const one of [message(page), send(page)]) {
    await expect(one).toBeInViewport({ ratio: 1 });
    expect(await one.evaluate(el => { const { x, y, width, height } = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(x + width / 2, y + height / 2)); })).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  // The last line of the page can be read above the bar.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const last = page.getByRole("link", { name: "http://www.human-phenotype-ontology.org" });
  expect(await last.evaluate(el => { const { x, y, height } = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(x + 4, y + height / 2)); })).toBe(true);
});

test("on a wide screen the whole conversation stands beside the page, and it has room", async ({ page }) => {
  for (const [height, least] of [[900, 230], [768, 160], [641, 150]] as const) {
    await visit(page, 1440, height);
    await expect(show(page)).toBeHidden();
    await expect(page.getByText("A script on this site answers.", { exact: true })).toBeVisible();
    await expect(page.getByText("Please don't type in anything about a real child.", { exact: true })).toBeVisible();
    await expect(talk(page)).toContainText("What would you like to do first?");
    expect((await talk(page).boundingBox())!.height, `${height}`).toBeGreaterThanOrEqual(least);
    expect(await page.locator("#agent-app").evaluate(el => el.scrollHeight - el.clientHeight), `${height}`).toBeLessThanOrEqual(0);
  }
});

test("the page stays where it is while somebody talks to the assistant beside it", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await visit(page, width, height);
    const place = () => page.evaluate(() => Math.round(scrollY));
    // With the mouse alone, because Playwright brings what it presses into view by itself.
    const click = async (one: Locator) => { await expect(one).toBeInViewport({ ratio: 1 }); const { x, y, width, height } = (await one.boundingBox())!; await page.mouse.click(x + width / 2, y + height / 2); };
    await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
    await click(message(page));
    await page.keyboard.type(COMPANIES);
    expect(await place(), `after typing, ${width} px`).toBe(400);
    await page.keyboard.press("Enter");
    await click(card(page).getByRole("button", { name: "Allow all" }));
    await expect(talk(page)).toContainText("Fern (section F4). They share questions with nobody outside.");
    await expect(message(page)).toBeFocused();
    expect(await place(), `after the yes, ${width} px`).toBe(400);
  }
});

test("reaching the message box opens nothing, a first letter does, and Escape gives the page back", async ({ page }) => {
  await visit(page, 1024, 768);
  await message(page).focus();
  await expect(show(page)).toHaveAttribute("aria-expanded", "false");
  await expect(talk(page)).toBeHidden();
  await page.keyboard.type("W");
  await expect(hide(page)).toHaveAttribute("aria-expanded", "true");
  await expect(talk(page)).toBeVisible();
  await talk(page).focus();
  await page.keyboard.press("Escape");
  await expect(talk(page)).toBeHidden();
  await expect(show(page)).toBeFocused();
  await expect(message(page)).toHaveValue("W");
});

test("the page behind the sheet is out of reach only where the sheet covers it", async ({ page }) => {
  const behind = () => page.locator("#content").evaluate(el => (el as HTMLElement).inert);
  await visit(page, 1024, 768);
  await show(page).click();
  await expect(talk(page)).toBeVisible();
  expect(await behind()).toBe(false);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(behind).toBe(true);
  // A press beside the sheet closes it.
  await page.mouse.click(180, 60);
  await expect(show(page)).toBeFocused();
  expect(await behind()).toBe(false);
});

for (const [width, height] of [[1024, 768], [375, 812], [812, 375]] as const) test(`a question about another site opens the sheet, begins with what it asks, and is the only thing in marigold at ${width} px`, async ({ page }) => {
  await visit(page, width, height);
  await askFromPage(page, COMPANIES);
  await expect(hide(page)).toBeVisible();
  const first = card(page);
  await expect(first.locator(".ns-consent-title")).toBeInViewport({ ratio: 1 });
  await expect(first.locator(".ns-consent-title")).toBeFocused();
  await expect.poll(() => marigold(page)).toEqual(["Allow all"]);
  await first.getByRole("button", { name: "Choose" }).click();
  const second = card(page, "Aster registry");
  await expect(second.locator(".ns-consent-title")).toBeFocused();
  await expect(second.locator(".ns-consent-title")).toBeInViewport({ ratio: 1 });
  await expect.poll(() => marigold(page)).toEqual(["Allow"]);
  // Put aside, it is still waiting, and the page says so.
  await page.keyboard.press("Escape");
  await expect(page.getByText("The assistant waits for your answer.").filter({ visible: true })).toBeInViewport({ ratio: 1 });
});

test("in the column, all three answers to a question about another site are in sight", async ({ page }) => {
  for (const [width, height] of [[1366, 641], [1440, 768], [1280, 800], [1440, 900], [1920, 945]] as const) for (const opened of [false, true]) {
    await visit(page, width, height);
    // The questions to start with take the most room when somebody opens them again to pick the next one.
    if (opened) {
      const start = page.getByRole("group", { name: "Questions to start with" });
      await start.getByRole("button", { name: "What happened to my question?" }).click();
      await expect(talk(page)).toContainText("You have not asked anything yet.");
      await page.getByText("The script knows these 5 questions").click();
      await start.getByRole("button", { name: COMPANIES }).click();
    } else await askFromPage(page, COMPANIES);
    for (const [whom, names] of [["6 sites", ["Allow all", "Decline", "Choose"]], ["Aster registry", ["Allow", "Always allow", "Decline"]]] as const) {
      await expect(card(page, whom)).toBeVisible();
      for (const name of names) {
        const button = card(page, whom).getByRole("button", { name, exact: true });
        await expect(button, `${name}, ${width} × ${height}, ${opened ? "questions open" : "questions folded"}`).toBeInViewport({ ratio: 1 });
        await expect(button, "it can be pressed, but can it be seen?").toHaveCSS("opacity", "1");
        if (name === "Choose") await button.click();
      }
    }
  }
});

test("an answer with lists, a table and a word that never ends fits into the conversation", async ({ page }) => {
  // The script writes little more than sentences. A real model formats what it says, so here one is played.
  const content = ["1. **Birch** keeps a question for 90 days.", "2. **Cedar** never uses a question in research, and that line is longer than the column is wide.", "", "| Registry | Fits | Section | Keeps it |", "|---|---|---|---|", "| Aster | No, it shares questions with companies | A4 | five years |", "", `See https://example.org/${"rules".repeat(20)}`].join("\n");
  await page.route("**/chat/completions", route => played(route, content));
  for (const [width, height] of [[1440, 900], [1024, 768], [375, 812]] as const) {
    await visit(page, width, height);
    await askFromPage(page, COMPANIES);
    if (width < 1200) await show(page).click();
    const table = talk(page).getByRole("table");
    await expect(table).toBeVisible();
    // Only the table may be wider than the conversation, because it has a scroll bar of its own.
    expect(await talk(page).evaluate(log => { const edge = log.getBoundingClientRect().right; return [...log.querySelectorAll(".ns-msg.bot, .ns-msg.bot :is(p, li)")].filter(one => one.getBoundingClientRect().right > edge + 1).length; }), `cut off at ${width}`).toBe(0);
    expect(await talk(page).getByRole("list").evaluate(list => [getComputedStyle(list).listStyleType, parseFloat(getComputedStyle(list).paddingLeft) >= 20]), "its numbers can be read").toEqual(["decimal", true]);
    await expect(table).toHaveCSS("font-size", "15px");
  }
});

test("where a site pays for a model, the page always says whether that model answered or the script in its place", async ({ page }) => {
  let busy = false;
  await page.route("**/agent-manifest.json", changed(({ llm_router, ...rest }) => ({ ...rest, llm_router: { ...llm_router, mock: false, publisher_funded: true } })));
  // While the model is busy, our server answers from its script.
  await page.route("**/chat/completions", route => busy ? route.continue() : played(route, "Hello from a model."));
  const who = async (words: string, badge: string, questions: string) => { for (const one of [words, badge, questions]) await expect(page.getByText(one, { exact: true })).toBeVisible(); };
  await visit(page, 1440, 900);
  await who("A language model answers.", "LLM configured — awaiting verification", "Suggested questions");
  for (const now of [true, false, true]) {
    busy = now;
    await askFromPage(page, "What happened to my question?");
    await expect(talk(page).locator(".ns-msg.bot").last()).toContainText(busy ? "You have not asked anything yet." : "Hello from a model.");
    await (busy ? who("A script answers for now.", "⚠ A script, no real model", "The script knows these 5 questions") : who("A language model answers.", "● A real model (a-model-with-a-long-name)", "Suggested questions"));
  }
  await expect(page.getByText("This site's language model is not available right now.")).toBeVisible();
});

test("a long answer is read from its first words, also when the conversation was closed while it came", async ({ page }) => {
  // The runtime leaves it at its last ones.
  const first = () => talk(page).locator(".ns-msg.bot").last().evaluate(one => { const { left, top } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(left + 24, top + 10)); });
  for (const [width, height] of [[1366, 641], [393, 659], [375, 548], [640, 360]] as const) {
    await visit(page, width, height);
    await askFromPage(page, COMPANIES);
    await card(page).getByRole("button", { name: "Allow all" }).click();
    await expect(talk(page)).toContainText("Fern (section F4). They share questions with nobody outside.");
    await expect.poll(first, `${width} × ${height}`).toBe(true);
    await expect(message(page)).toBeInViewport({ ratio: 1 });
    if (width > 1200) continue;
    await hide(page).click();
    await show(page).click();
    await expect.poll(first, `${width} × ${height}, opened again`).toBe(true);
  }
});

test("while agents work, one sentence says so, and not the name of every program they run", async ({ page }) => {
  await page.route("**/chat/completions", async route => { await new Promise(resolve => setTimeout(resolve, 700)); await route.continue(); });
  await visit(page, 1440, 900);
  await askFromPage(page, "Read my story and find the signs in it.");
  const line = talk(page).locator(".ns-turn-status"), seen = new Set<string>();
  await expect(line).toBeVisible();
  expect(await line.evaluate(one => getComputedStyle(one, "::after").content)).toBe('"Working on your request…"');
  // A line that the page has just taken away would give its hidden words too.
  while (await line.count()) { for (const words of await line.evaluateAll(all => all.filter(one => one.isConnected).map(one => (one as HTMLElement).innerText.trim()))) seen.add(words); await page.waitForTimeout(60); }
  expect([...seen].filter(Boolean)).toEqual([]);
  await expect(talk(page)).toContainText("I marked 7 signs.");
});

test("an answer that comes while the conversation is closed is announced", async ({ page }) => {
  await visit(page, 1024, 768);
  await askFromPage(page, "What happened to my question?");
  await expect(page.locator("#news")).toHaveText("The assistant has answered. Open the conversation to read it.");
  await show(page).click();
  await expect(talk(page)).toContainText("You have not asked anything yet.");
});

test("the questions to start with fold away once there is a conversation, and come back with a new chat", async ({ page }) => {
  await visit(page, 1440, 900);
  const start = page.getByRole("group", { name: "Questions to start with" });
  await expect(page.getByText("The script knows these 5 questions")).toBeVisible();
  await expect(page.getByRole("button", { name: "New chat" })).toBeHidden();
  await start.getByRole("button", { name: "What happened to my question?" }).click();
  await expect(talk(page)).toContainText("You have not asked anything yet.");
  await expect(start).toBeHidden();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(start).toBeVisible();
  await page.goto("http://localhost:4102/");
  await expect(page.getByText("The script knows this question")).toBeVisible();
});

test("on a phone the questions the script knows stay in reach after the first of them", async ({ page }) => {
  await visit(page, 393, 659);
  await show(page).click();
  const start = page.getByRole("group", { name: "Questions to start with" }), knows = page.getByText("What it knows", { exact: true });
  await expect(knows).toBeHidden();
  await start.getByRole("button", { name: "What happened to my question?" }).click();
  await expect(talk(page)).toContainText("You have not asked anything yet.");
  await expect(start).toBeHidden();
  const before = (await talk(page).boundingBox())!.height;
  await knows.click();
  await expect(start.getByRole("button", { name: "Letters only" })).toHaveCount(0);
  await expect(start.getByRole("button", { name: "Take my question back." })).toBeVisible();
  // Another press puts them away, and so does a question.
  await knows.click();
  await expect(start).toBeHidden();
  expect((await talk(page).boundingBox())!.height).toBe(before);
  await knows.click();
  await start.getByRole("button", { name: "Take my question back." }).click();
  await expect(talk(page).locator(".ns-msg.user")).toHaveCount(2);
  await expect(start).toBeHidden();
});

test("the settings say where messages go, and open above the bar", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    await visit(page, width, height);
    await expect(page.getByText("With your own key,")).toBeHidden();
    await page.getByText("AI model settings").click();
    await expect(page.getByText("Without an AI key of your own, a script on this site answers. With your own key, your messages and what the assistant reads on this page go straight to the provider you choose below, and that provider may charge you.")).toBeInViewport({ ratio: 1 });
    await expect(page.getByPlaceholder("Paste your API key")).toBeVisible();
    // Nothing lies over the last line of them.
    expect(await page.locator(".ns-settings-body").evaluate(el => { el.scrollTop = el.scrollHeight; const { x, bottom, width } = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(x + width / 2, bottom - 12)); }), `${width}`).toBe(true);
  }
});

test("with the developer's view open, the conversation, the message box and the settings stay in reach", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1366, 641], [1024, 768], [375, 812]] as const) {
    await visit(page, width, height);
    if (width < 1200) await show(page).click();
    await page.getByRole("button", { name: "Developer" }).click();
    await expect(page.getByText("Agent graph & origins")).toBeInViewport();
    for (const one of [message(page), page.getByText("AI model settings"), page.getByRole("button", { name: "Developer" })]) await expect(one).toBeInViewport({ ratio: 1 });
    expect((await talk(page).boundingBox())!.height, `${width}`).toBeGreaterThanOrEqual(70);
    expect((await page.locator(".ns-dev").boundingBox())!.height, `${width}`).toBeGreaterThanOrEqual(70);
    await page.getByRole("button", { name: "Developer" }).click();
  }
});

test("a phone's keyboard leaves room for the words", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, baseURL: "http://localhost:4101" })).newPage();
  await page.goto("/#question");
  await message(page).tap();
  await expect(talk(page)).toBeVisible();
  // This is what the browser does when its keyboard comes up.
  await page.setViewportSize({ width: 375, height: 476 });
  await expect(page.getByText("Agents working for you")).toBeHidden();
  await expect(page.getByRole("group", { name: "Questions to start with" })).toBeHidden();
  await expect(message(page)).toBeInViewport({ ratio: 1 });
  expect((await talk(page).boundingBox())!.height).toBeGreaterThanOrEqual(200);
  await message(page).blur();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByText("Agents working for you")).toBeVisible();
});
