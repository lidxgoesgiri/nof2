import { expect, test, type Page } from "@playwright/test";
import { ask, BOY, changed, child, comment, fits, GIRL, inSight, lookAgain, marigold, pair, press, review, says, takeBack } from "./story.ts";

// A coordinator's desk: what somebody finds there, and what the page does when something goes another way.
const BIRCH = "http://localhost:4104/desk/", DAHLIA = "http://localhost:4106/desk/", FERN = "http://localhost:4108/desk/";
const sides = (page: Page) => page.getByRole("table", { name: "The two children, sign by sign" }), round = (page: Page, n: number) => page.getByRole("table", { name: `Round ${n}` });
const contact = (page: Page) => page.getByRole("region", { name: "First contact" });
/** The open card says it to the eye, and the slip only to a screen reader: it would hang over the very thing it speaks of. */
const quietly = async (page: Page, words: string) => { await says(page, words); await expect(page.locator(".news")).toHaveCSS("opacity", "0"); };
/** Brings the question of the first story to the desk that has a pair for it. */
const atDahlia = async (page: Page) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await press(page, "Sit at Dahlia's desk");
  await expect(page.getByRole("button", { name: "Open P1" })).toBeVisible();
};

test("a pair opens under its own row and is put away again, and the focus stays on its button", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(BIRCH);
  const button = pair(page, "P1").getByRole("button", { name: /^(Open|Hide) P1$/ });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.press("Enter");
  await quietly(page, "P1 is open below.");
  await expect(button).toHaveText("Hide P1");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(button).toBeFocused();
  await expect(pair(page, "P1").getByRole("heading", { name: "Pair P1" })).toBeInViewport();
  await expect(sides(page)).toHaveClass(/\bfresh\b/);
  await button.press("Enter");
  await expect(sides(page)).toHaveCount(0);
  await expect(button).toHaveText("Open P1");
  await expect(button).toBeFocused();
  await button.press("Enter");
  // Its lines have grown once. They need not do it again.
  await expect(sides(page)).toBeVisible();
  await expect(sides(page)).not.toHaveClass(/\bfresh\b/);
});

test("a half-written comment stays, whatever else happens on the page", async ({ page }) => {
  await page.goto(BIRCH);
  await press(page, "Open P1");
  await comment(page).fill("Several signs are common.");
  await comment(page).evaluate((box: HTMLTextAreaElement) => { box.setSelectionRange(8, 13); Object.assign(window, { was: box }); });
  const read = page.waitForResponse("**/api/v1/desk");
  await lookAgain(page);
  await (await read).finished();
  await page.waitForTimeout(200);
  expect(await comment(page).evaluate((box: HTMLTextAreaElement) => [box === (window as any).was, document.activeElement === box, box.value, box.selectionStart, box.selectionEnd])).toEqual([true, true, "Several signs are common.", 8, 13]);
  await press(page, "Hide P1");
  await press(page, "Open P1");
  await expect(comment(page)).toHaveValue("Several signs are common.");
});

test("a desk counts what it keeps sealed, and says nothing more about it", async ({ page }) => {
  let now = { sealed: 13, children: 59 };
  await page.route("**/api/v1/desk", changed(body => ({ ...body, ...now })));
  await page.goto(DAHLIA);
  await expect(page.getByText("59 children are on this list.")).toBeVisible();
  await expect(page.getByText("13 questions stay sealed. No child on the list is close, so nobody here has read them.")).toBeVisible();
  await expect(page.locator(".pile .house")).toHaveCount(12);
  await expect(page.locator(".pile")).toHaveText("+ 1");
  now = { sealed: 1, children: 1 };
  await lookAgain(page);
  await expect(page.getByText("1 child is on this list.")).toBeVisible();
  await expect(page.getByText("1 question stays sealed. No child on the list is close, so nobody here has read it.")).toBeVisible();
  now = { sealed: 0, children: 59 };
  await lookAgain(page);
  await expect(page.getByText("No question is sealed here.")).toBeVisible();
  await expect(page.locator(".pile")).toHaveCount(0);
});

test("a verdict can be changed until a contact is open", async ({ page }) => {
  await atDahlia(page);
  await press(page, "Open P1");
  await comment(page).fill("Not sure yet.");
  await press(page, "Cannot tell");
  await expect(page.getByRole("heading", { name: "You decided: Cannot tell." })).toBeVisible();
  await expect(page.getByRole("blockquote")).toHaveText("Not sure yet.");
  await expect(contact(page)).toHaveCount(0);
  await press(page, "Change the verdict");
  await expect(comment(page)).toHaveValue("Not sure yet.");
  await page.getByRole("button", { name: "Look closer" }).press("Enter");
  // The buttons are gone, so whoever works without a mouse goes on at the verdict.
  await expect(page.getByRole("heading", { name: "You decided: Look closer." })).toBeFocused();
  await press(page, "Open a contact");
  await expect(contact(page)).toContainText("Both doors are open. Each home answers by the wishes its family kept. No letter was sent yet.");
  await expect(page.getByRole("button", { name: "Change the verdict" })).toHaveCount(0);
  await expect(pair(page, "P1")).toContainText("A contact is open.");
});

test("a verdict that did not arrive says so under its buttons, and nothing is lost", async ({ page }) => {
  await page.goto(BIRCH);
  await press(page, "Open P1");
  await comment(page).fill("Several signs are common.");
  await page.route("**/verdict", route => route.abort(), { times: 1 });
  await press(page, "Not related");
  const words = "Nothing changed on this page. This site did not answer. Check your connection and press the button again.";
  await quietly(page, words);
  await expect(pair(page, "P1").getByText(words)).toBeVisible();
  await expect(comment(page)).toHaveValue("Several signs are common.");
  await press(page, "Not related");
  await quietly(page, "Decided: Not related.");
  await expect(pair(page, "P1").getByText(words)).toHaveCount(0);
  // Nothing on the page says that a pair could not be opened, so there the slip is for everybody.
  await press(page, "Hide P1");
  await page.route("**/desk/pairs/**", route => route.abort(), { times: 1 });
  await press(page, "Open P1");
  await says(page, words);
  await expect(page.locator(".news")).toHaveCSS("opacity", "1");
});

test("papers that name the same disease lie together, and those of a false alarm lie apart", async ({ page }) => {
  const gap = async () => { const [first, second] = await Promise.all([0, 1].map(n => page.locator(".cases > *").nth(n).boundingBox())); return second!.x - first!.x - first!.width; };
  for (const [desk, words, least, most] of [[FERN, "The two papers name the same disease.", -3, 1], [BIRCH, "The two papers name different diseases, so this pair was a false alarm.", 24, 40]] as const) {
    await page.goto(desk);
    await press(page, "Open P1");
    await expect(sides(page)).toBeVisible();
    await expect(page.getByText("Where the two cases come from")).toHaveCount(0);
    await press(page, "Not related");
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Where the two cases come from" })).toBeVisible();
    // A paper opens beside the desk, where a comment may be half written.
    for (const paper of await page.locator(".cases a").all()) { await expect(paper).toHaveText(/^PubMed \d+ \(opens in a new tab\)$/); await expect(paper).toHaveAttribute("target", "_blank"); }
    await expect.poll(gap).toBeLessThanOrEqual(most);
    await expect.poll(gap).toBeGreaterThanOrEqual(least);
  }
});

test("the last round stands open and the ones before it fold, and the terms stay after the letter", async ({ page }) => {
  await atDahlia(page);
  for (const step of ["Open P1", "Look closer", "Open a contact"]) await press(page, step);
  await page.route("**/ask-homes", changed(body => ({ ...body, listed: null })), { times: 1 });
  await press(page, "Ask both homes about the first package");
  const silent = contact(page).getByText("One home did not answer. Ask again in a moment.");
  await expect(silent).toBeVisible();
  await press(page, "Ask both homes about the first package");
  await expect(contact(page).getByText("Not everything suited both families. The next package is ready.")).toBeVisible();
  await expect(silent).toHaveCount(0);
  await expect(round(page, 1)).toBeVisible();
  await expect(round(page, 1).getByRole("row", { name: /^Language/ })).toContainText("no, rather: Any, through an interpreter");
  await press(page, "Ask both homes about the next package");
  await expect(contact(page).getByText("These terms suit both families.")).toBeVisible();
  await expect(round(page, 2)).toBeVisible();
  await expect(round(page, 1)).toBeHidden();
  await contact(page).getByText("Round 1", { exact: true }).click();
  await expect(round(page, 1)).toBeVisible();
  // Mostly both homes have it within a moment. This time the registry still waits for them when the page reads the desk again.
  let late = false;
  const sending = (one: any) => late && one ? { ...one, state: "sending" } : one;
  await page.route("**/contacts/*/send", route => { late = true; return route.continue(); });
  await page.route("**/api/v1/desk", changed(body => ({ ...body, pairs: body.pairs.map((one: any) => ({ ...one, contact: sending(one.contact) })) })));
  await page.route("**/api/v1/desk/contacts/*", changed(sending));
  await press(page, "Send the letter to both families");
  await quietly(page, "The letter is on its way to both homes.");
  await expect(contact(page).getByText("The letter is on its way to both homes.")).toBeVisible();
  await expect(pair(page, "P1").locator(".pair-row")).toContainText("The letter is on its way.");
  late = false;
  await lookAgain(page);
  const agreed = ["Any, through an interpreter", "Letters", "A coordinator joins", "Only the signs the children share", "No photos", "Within a month"];
  await expect(contact(page).getByText("The letter is with both families.")).toBeVisible();
  await expect(contact(page).getByRole("definition")).toHaveText(agreed);
  await expect(pair(page, "P1")).toContainText("The letter was sent.");
  await page.reload();
  await press(page, "Open P1");
  await expect(contact(page).getByRole("definition")).toHaveText(agreed);
  for (const home of ["Read the letter as the parent", "Open the other family's page"]) await expect(page.getByRole("button", { name: home })).toBeVisible();
});

test("a contact ends only after a yes, and the page says how the two children could come back", async ({ page }) => {
  await atDahlia(page);
  for (const step of ["Open P1", "Look closer", "Open a contact"]) await press(page, step);
  const end = page.getByRole("dialog", { name: "End this contact?" });
  await press(page, "End this contact without a letter");
  await expect(end).toContainText("No letter goes out, and this pair gets no second contact. Neither family learns that there was one.");
  await end.getByRole("button", { name: "Keep it open" }).click();
  await says(page, "Nothing changed.");
  await expect(contact(page)).toContainText("Both doors are open. Each home answers by the wishes its family kept. No letter was sent yet.");
  await press(page, "End this contact without a letter");
  await end.getByRole("button", { name: "End the contact" }).click();
  await expect(contact(page)).toContainText("This contact is closed. You ended it.");
  await expect(contact(page)).toContainText("If the asking family takes its question back and asks again, a new pair comes to this desk.");
  // And so it does.
  await contact(page).getByRole("link", { name: "Go to the asking family's page" }).click();
  await expect(page).toHaveURL("http://localhost:4101/#sent");
  await takeBack(page, "A1");
  await expect(page.getByText("Dahlia deleted it.")).toBeVisible();
  await page.goto("/#question");
  await press(page, "Ask 6 registries about 7 signs");
  await page.getByRole("dialog").getByRole("button", { name: "Send the signs" }).click();
  await press(page, "Sit at Dahlia's desk");
  await press(page, "Open P1");
  await expect(page.getByRole("button", { name: "Look closer" })).toBeVisible();
});

test("on a phone each column still says whose child it is", async ({ page }) => {
  await atDahlia(page);
  await press(page, "Open P1");
  for (const width of [600, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const heads = sides(page).getByRole("columnheader"), first = sides(page).getByRole("row").nth(1), left = async (one: ReturnType<Page["locator"]>) => Math.round((await one.boundingBox())!.x);
    // How often a sign was seen stands under it, with its own words.
    await expect(heads, `${width} px`).toHaveText(["The asking child", "How near", "Made-up child, six years old"]);
    expect([await left(heads.nth(0)), await left(heads.nth(2))]).toEqual([await left(first.getByRole("rowheader")), await left(first.getByRole("cell").nth(1))]);
  }
});

test("one thing at a time asks for the coordinator", async ({ page }) => {
  await atDahlia(page);
  for (const step of ["Open P1", "Look closer", "Open a contact", "Ask both homes about the first package", "Ask both homes about the next package", "Send the letter to both families", "Read the letter as the parent"]) {
    await expect.poll(() => marigold(page)).toEqual([step]);
    if (step.startsWith("Read the")) break;
    await press(page, step);
  }
  await press(page, "Hide P1");
  await expect.poll(() => marigold(page)).toEqual([]);
});

for (const [width, height] of [[1280, 720], [393, 659], [360, 640]] as const) test(`each step at the desk leaves the next one in sight at ${width} × ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await atDahlia(page);
  await press(page, "Open P1");
  const way = ["Look closer", "Open a contact", "Ask both homes about the first package", "Ask both homes about the next package", "Send the letter to both families", "Read the letter as the parent"];
  for (const [n, next] of way.slice(1).entries()) {
    const step = way[n]!;
    await press(page, step);
    const button = page.getByRole("button", { name: next });
    await expect(button).toBeVisible();
    await expect.poll(() => inSight(button), `${next}, after ${step}`).toBe(true);
  }
});

test("on a phone a step that ends something leaves in sight what came of it", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await atDahlia(page);
  for (const step of ["Open P1", "Look closer", "Open a contact", "Ask both homes about the first package", "End this contact without a letter"]) await press(page, step);
  await page.getByRole("dialog").getByRole("button", { name: "End the contact" }).click();
  const closed = page.getByText("This contact is closed. You ended it.");
  await expect(closed).toBeVisible();
  await expect.poll(() => inSight(closed)).toBe(true);
});

test("a desk without a pair lets the next child join, and then has one", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto("/#question");
  await child(page, "Made-up boy, nine years old");
  await ask(page, BOY);
  await press(page, "Sit at Elm's desk");
  await expect(page.getByRole("heading", { name: "No pair waits for you." })).toBeVisible();
  const join = "Let this child join the list: Made-up child, eight years old";
  await expect.poll(() => marigold(page)).toEqual([join]);
  // What there is to do here comes before how far to trust the list, and somebody sees that it goes on.
  await expect(page.locator("#panel").getByRole("heading", { level: 3 })).toHaveText(["Later in this demo", "How far to trust this list"]);
  await expect.poll(() => inSight(page.getByRole("heading", { name: "Later in this demo" }))).toBe(true);
  await press(page, join);
  await says(page, "The child is on the list now. Every sealed question was compared again.");
  await expect(page.getByText(/^Made-up child, eight years old joined the list \d+ \w+ \d{4}\.$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pairs with close signs" })).toBeVisible();
  await expect.poll(() => marigold(page)).toEqual(["Open P1"]);
  // The button that let the child in stood at the end of the page. What came of it stands further up.
  await expect.poll(() => inSight(page.getByRole("button", { name: "Open P1" }))).toBe(true);
});

test("a pair that its family takes back while it stands open says so", async ({ page, context }) => {
  await atDahlia(page);
  await press(page, "Open P1");
  await expect(sides(page)).toBeVisible();
  const home = await context.newPage();
  await home.goto("/#sent");
  await takeBack(home, "A1");
  await expect(home.getByText("Dahlia deleted it.")).toBeVisible();
  await lookAgain(page);
  await says(page, "This pair is no longer on the desk. The family may have taken its question back.");
  await expect(page.getByRole("heading", { name: "No pair waits for you." })).toBeVisible();
});

test("whoever reviews blindly keeps each verdict once, and learns nothing that could sway the next", async ({ page }) => {
  await review(page);
  await expect(page.getByRole("listitem").filter({ hasText: "No verdict yet" })).toHaveCount(20);
  await expect(page.getByText(/on this list|sealed|From a (made-up|published)/)).toHaveCount(0);
  await expect.poll(async () => (await marigold(page)).length).toBe(1);
  await press(page, /^Open P1$/);
  await expect(page.getByRole("columnheader")).toHaveText(["The asking child", "How near", "The listed child", "Seen in published cases"]);
  // Three equals: a colour would push.
  await expect.poll(() => marigold(page)).toEqual([]);
  await comment(page).fill("Too little to go by.");
  await press(page, "Look closer");
  await expect(page.getByText("You chose: Look closer. It cannot be changed later.")).toBeVisible();
  await press(page, "Choose again");
  await expect(comment(page)).toHaveValue("Too little to go by.");
  await press(page, "Not related");
  await press(page, "Keep it");
  await expect(page.getByRole("heading", { name: "You decided: Not related." })).toBeVisible();
  await expect(page.getByRole("blockquote")).toHaveText("Too little to go by.");
  await expect(page.getByText("You decided on 1 of 20 pairs.")).toBeVisible();
  await expect(page.getByText(/PubMed|Where the two cases|First contact|Change the verdict/)).toHaveCount(0);
  // The registry's server opens the papers after the last verdict. This page still keeps them to itself.
  await page.route("**/api/v1/desk", changed(body => ({ ...body, review: { decided: 20, total: 20 } })));
  await lookAgain(page);
  await expect(page.getByText("You decided on all 20 pairs. Thank you. You can close this page.")).toBeVisible();
});

test("a link for a blind review that no longer works says whom to write to", async ({ page }) => {
  await page.goto(`http://localhost:4103/desk/#pass=${Buffer.from(JSON.stringify({ kind: "review" })).toString("base64url")}.no-signature`);
  await says(page, "This link can no longer be used. Please write to the person who sent it to you.");
});

test("a desk fits every window from 1440 to 320 px, and a finger finds every control", async ({ page }) => {
  test.setTimeout(90_000);
  const everywhere = async (where: string) => { for (const width of [1440, 1200, 1024, 900, 640, 375, 320]) { await page.setViewportSize({ width, height: 800 }); await fits(page, where); } };
  // The longest words that a person could write or read here.
  await page.route("**/desk/pairs/*/*", changed(body => ({ ...body, signs: body.signs.map((row: any, n: number) => n === 1 ? { ...row, listed: { ...row.listed, plain: "Abetalipoproteinaemia-like hypobetalipoproteinaemia" } } : row) })));
  await atDahlia(page);
  await everywhere("the list");
  await press(page, "Open P1");
  await page.evaluate(async () => (await import(new URL("page/desk.js", location.href).href)).desk.setNote("P1", [{ text: "Six signs are the same.", refs: ["S1", "S2", "S3", "S5"] }, { text: "One is only close: Tremor, and Hand tremor.", refs: ["S4"] }]));
  await expect(page.getByRole("heading", { name: "A note by the assistant" })).toBeVisible();
  await everywhere("an open pair");
  await press(page, "Use it as my comment");
  await expect(comment(page)).toHaveValue("Six signs are the same (S1, S2, S3, S5). One is only close: Tremor, and Hand tremor (S4).");
  await comment(page).fill("Asked bartholomew.fitzgerald@northwind-industries-holdings.example.com first.");
  await press(page, "Look closer");
  await press(page, "Open a contact");
  await press(page, "Ask both homes about the first package");
  await expect(round(page, 1)).toBeVisible();
  await everywhere("the first round");
  await press(page, "Ask both homes about the next package");
  await press(page, "Send the letter to both families");
  await expect(contact(page).getByRole("definition").first()).toBeVisible();
  await everywhere("the letter");
  await page.goto(BIRCH);
  await press(page, "Open P1");
  await press(page, "Not related");
  await expect(page.getByRole("heading", { name: "Where the two cases come from" })).toBeVisible();
  await everywhere("a false alarm");
});
