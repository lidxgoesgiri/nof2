import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// What several stories do on a page, always by its own buttons.
export const GIRL = ["Decreased ability to sweat", "Heat intolerance", "Drooping upper eyelid", "Tremor", "Difficulty sleeping", "Unsteady walk", "Nasal speech"];
export const BOY = ["Mouth sore", "Poor swallowing", "Extreme sensitivity of the eyes to light", "Itching", "Joint pain", "Fever", "Diffusely thickened skin"];

/** The buttons of the whole demo, in the order in which its guide names them. */
export const WAY = ["Find the signs in this story", "Tick the 7 marked signs", "Tick all 6 registries", "Ask 6 registries about 7 signs", "Send the signs", "Sit at Dahlia's desk", "Open P1", "Look closer", "Open a contact",
  "Ask both homes about the first package", "Ask both homes about the next package", "Send the letter to both families", "Read the letter as the parent"];

export const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
/** What the page says after a button, to the eye and to a screen reader. */
export const says = (page: Page, words: string | RegExp) => expect(page.locator("#news")).toHaveText(words);
/** What a browser tells a page that somebody turns to again, from another window beside it. */
export const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

/** The chat is there, and somebody can type. */
export const ready = (page: Page, timeout?: number) => expect(page.getByPlaceholder("Type a request…")).toBeVisible({ timeout });
export const say = async (page: Page, words: string) => {
  await page.getByPlaceholder("Type a request…").fill(words);
  await page.getByRole("button", { name: "Send", exact: true }).click();
};
/** The newest thing the assistant said. */
export const answer = (page: Page) => page.locator("#ns-msgs .ns-msg.bot").last();
/** The secret half of the keys to both doors, as the desk hands them to its page while a talk is open. */
export const doorKeys = (page: Page): Promise<string[]> => page.evaluate(async () => {
  const read = async (path: string) => (await fetch(`/api/v1/desk${path}`)).json(), { pairs } = await read("");
  const { asker, listed } = await read(`/contacts/${pairs.find((pair: { contact: object | null }) => pair.contact).contact.id}`);
  return [asker, listed].map(({ door }) => door.split(".")[1]);
});

/** Every card that asks before another site is contacted. */
export const cards = (page: Page) => page.getByRole("group", { name: /on your behalf\?$/ });
/** Answers in the place of a language model, because there is none on this computer: with words, or with the tools it calls and what it gives them. */
export const played = (route: Route, said: string | [string, object][]) => {
  const model = "@cf/played/a-model-with-a-long-name", calls = typeof said === "string" ? [] : said, finish_reason = calls.length ? "tool_calls" : "stop", choice = (rest: object) => `data: ${JSON.stringify({ model, choices: [{ index: 0, ...rest }] })}\n\n`;
  const message = { role: "assistant", content: calls.length ? "" : said, ...(calls.length && { tool_calls: calls.map(([name, given], index) => ({ index, id: `call-${index}`, type: "function", function: { name, arguments: JSON.stringify(given) } })) }) };
  // A provider answers pages of every address.
  const headers = { "Access-Control-Allow-Origin": "*" };
  return route.request().postDataJSON().stream ? route.fulfill({ headers, contentType: "text/event-stream", body: `${choice({ delta: message })}${choice({ delta: {}, finish_reason })}data: [DONE]\n\n` })
    : route.fulfill({ headers, json: { model, choices: [{ index: 0, message, finish_reason }] } });
};

/** Reads the story, asks every registry, and goes to the desk of the one that has a pair. */
export const atTheDesk = async (page: Page) => {
  await page.goto("/#question");
  await ready(page);
  await say(page, "Read my story and find the signs in it.");
  await expect(answer(page)).toContainText("I marked 7 signs.");
  for (const step of ["Tick the 7 marked signs", "Tick all 6 registries", "Ask 6 registries about 7 signs"]) await press(page, step);
  await letter(page).getByRole("button", { name: "Send the signs" }).click();
  await press(page, "Sit at Dahlia's desk");
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  await ready(page);
};
/** Decides on the open pair and opens a contact, which only the coordinator's own buttons can do. */
export const openContact = async (page: Page) => {
  await page.getByRole("button", { name: "Look closer" }).click();
  await page.getByRole("button", { name: "Open a contact" }).click();
  await expect(page.getByText("Both doors are open.")).toBeVisible();
};

/** Goes to another room of a home, by its tab. */
export const room = (page: Page, name: RegExp | string) => page.getByRole("navigation", { name: "This home" }).getByRole("link", { name }).click();
export const child = (page: Page, label: string) => page.getByRole("combobox", { name: "Whose page is this?" }).selectOption({ label });
export const tick = async (page: Page, signs: string[]) => { for (const sign of signs) await page.getByRole("checkbox", { name: sign, exact: true }).check(); };
export const question = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
/** The question that is about to leave, as the parent reads it. */
export const letter = (page: Page) => page.getByRole("dialog", { name: "Send this question?" });

/** Says yes to the question that is about to leave. Where a window has no room for the wishes, the button leads to them first. */
export const send = async (page: Page) => {
  const yes = letter(page).locator(".main");
  if (await yes.textContent() === "Next: your wishes") await yes.click();
  await letter(page).getByRole("button", { name: "Send the signs" }).click();
};

/** Ticks signs, asks every registry, and says yes to exactly that. */
export const ask = async (page: Page, signs: string[]) => {
  await tick(page, signs);
  await press(page, "Tick all 6 registries");
  await press(page, `Ask 6 registries about ${signs.length} signs`);
  await send(page);
  await says(page, "All 6 registries have it, sealed.");
  await expect(page).toHaveURL(/#sent$/);
};
/** Takes a question back, and says yes to that. */
export const takeBack = async (page: Page, name: string) => {
  await press(page, `Take ${name} back`);
  await page.getByRole("dialog", { name: "Take this question back?" }).getByRole("button", { name: "Take it back" }).click();
};

/** Passes an answer of the server on, with something in it changed. */
export const changed = (change: (body: any) => any) => async (route: Route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: change(await answer.json()) }); };
/** Whether somebody sees the whole of it now, without scrolling: it is inside the window, and neither the header nor a bar lies on it. */
export const inSight = (one: Locator) => one.evaluate(one => { const { left, top, width, height } = one.getBoundingClientRect(); return [.05, .5, .95].every(share => one.contains(document.elementFromPoint(left + width / 2, top + height * share))); });
/** Everything somebody sees on the page in the one colour that waits for a person. It is a little darker under a mouse, so the mouse goes away first. */
export const marigold = async (page: Page) => {
  await page.mouse.move(0, 0);
  return page.evaluate(() => [...document.querySelectorAll("main button, main a")].filter(one => getComputedStyle(one).backgroundColor === "rgb(249, 178, 51)" && one.checkVisibility()).map(one => one.textContent!.trim()));
};
/** Nothing reaches over the edge of the window or of the card it lies on, and a finger finds every control. */
export const fits = async (page: Page, where: string) => {
  const { width } = page.viewportSize()!, least = width < 900 ? 44 : 24;
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), `${where}, ${width} px`).toBe(width);
  expect(await page.evaluate(() => [...document.querySelectorAll("main .card, main .guide, main .doctor")].flatMap(card => { const { paddingRight, borderRightWidth } = getComputedStyle(card), edge = card.getBoundingClientRect().right - parseFloat(paddingRight) - parseFloat(borderRightWidth);
    return [...card.querySelectorAll("*")].flatMap(one => !one.closest("svg, .lines, .vh") && one.checkVisibility() && one.getBoundingClientRect().right > edge + 1 ? [`${one.textContent!.trim().slice(0, 40)}: ${Math.round(one.getBoundingClientRect().right - edge)} px too far`] : []); })), `${where}, ${width} px`).toEqual([]);
  expect(await page.evaluate(least => [...document.querySelectorAll("main button, main select, main textarea, main summary, main label:has(input), .tabs a")].filter(one => one.checkVisibility({ visibilityProperty: true }))
    .flatMap(one => { const { width, height } = one.getBoundingClientRect(); return height < least - .5 || width < least - .5 ? [`${one.textContent!.trim().slice(0, 40)}: ${Math.round(width)} × ${Math.round(height)}`] : []; }), least), `${where}, ${width} px`).toEqual([]);
};
/** The desk of the blind review, which has twenty pairs. */
export const review = async (page: Page) => {
  await page.goto(execFileSync(process.execPath, [fileURLToPath(new URL("../backend/scripts/review.ts", import.meta.url)), "pass"], { encoding: "utf8" }).split("\n")[0]!);
  await expect(page.getByText("You decided on 0 of 20 pairs.")).toBeVisible();
};
/** One row of a coordinator's list, and whatever stands open under it. */
export const pair = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
export const comment = (page: Page) => page.getByRole("textbox", { name: "A comment, if you like" });
