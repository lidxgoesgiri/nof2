import { expect, test, type Page } from "@playwright/test";

const GIRL = ["Decreased ability to sweat", "Heat intolerance", "Drooping upper eyelid", "Tremor", "Difficulty sleeping", "Unsteady walk", "Nasal speech"];
const BOY = ["Mouth sore", "Poor swallowing", "Extreme sensitivity of the eyes to light", "Itching", "Joint pain", "Fever", "Diffusely thickened skin"];

const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
/** What the page says after a button, to the eye and to a screen reader. */
const says = (page: Page, words: string | RegExp) => expect(page.locator("#news")).toHaveText(words);
const question = (page: Page, name: string) => page.getByRole("article").filter({ hasText: `Question ${name}:` });

/** Ticks signs and asks every registry. */
const ask = async (page: Page, signs: string[]) => {
  for (const sign of signs) await page.getByRole("checkbox", { name: sign, exact: true }).check();
  await press(page, `Ask 6 registries about ${signs.length} signs`);
  await says(page, "Your question is on its way. Its state is under Your questions.");
};
/** Asks both homes again and again, by the button, until they agree. */
const settle = async (page: Page) => {
  for (let round = 1; round <= 5; round++) {
    await press(page, /^Ask both homes about the/);
    await expect(page.getByRole("table", { name: `Round ${round}` })).toBeVisible();
    if (await page.getByRole("button", { name: "Send the letter to both families" }).isVisible()) return;
  }
  throw new Error("The two homes did not agree");
};

test("a family asks six registries, one coordinator looks closer, and both families get the same letter", async ({ page }) => {
  await page.goto("/");
  await ask(page, GIRL);
  await expect(question(page, "A1").getByText(/ has it, sealed\.$/)).toHaveCount(6);

  await press(page, "Go to the desk of Dahlia");
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  // The numbers were measured over six lists together, so the page may not claim them for this one.
  await expect(page.getByText("How far to trust")).toHaveText("How far to trust this list: in a test with published cases, one question to six registries found 34% to 37% of the real pairs, and brought about 1.1 wrong ones to all six desks together. If 15% of the families who ask have a match on one of the six lists, that is 22 wrong pairs for each right one.");
  await press(page, "Open P1");
  await expect(page.getByRole("table", { name: "The two children, sign by sign" }).getByRole("cell", { name: "same", exact: true })).toHaveCount(6);
  await press(page, "Look closer");
  await says(page, "Decided: Look closer.");
  await press(page, "Open a contact");
  await says(page, "Both homes were asked to open a door.");
  await settle(page);
  await press(page, "Send the letter to both families");
  await says(page, "The letter is on its way to both homes.");
  await expect(page.getByText("The letter is with both families.")).toBeVisible();

  await press(page, "Go to the other family's page");
  await expect(page).toHaveURL("http://localhost:4102/");
  const letter = page.getByRole("article").filter({ hasText: "A letter from the Dahlia registry" }), agreed = ["Language: Any, through an interpreter", "Who is with them: A coordinator joins", "What they tell first: Only the signs the children share", "Photos: No photos", "When to answer: Within a month"];
  const complete = async () => { for (const term of agreed) await expect(letter.getByRole("listitem").filter({ hasText: term })).toBeVisible(); };
  await complete();
  await page.goto("/");
  await complete();
  await expect(letter).not.toContainText("Lucía");
});

test("no press is lost on a slow connection: not while the last step ends, and not while the page draws itself again", async ({ page }) => {
  await page.goto("/");
  await ask(page, GIRL);
  await press(page, "Go to the desk of Dahlia");
  await press(page, "Open P1");
  await page.route("**/api/v1/desk", async route => { await new Promise(resolve => setTimeout(resolve, 500)); await route.continue(); });
  await press(page, "Look closer");
  // This button is there as soon as the verdict is kept. The desk is still being read again then.
  await press(page, "Open a contact");
  await says(page, "Both homes were asked to open a door.");

  await page.getByRole("button", { name: "End this contact without a letter" }).hover();
  await page.mouse.down();
  const read = page.waitForResponse("**/api/v1/desk");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await (await read).finished();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await says(page, "This contact is closed.");
});

test("a child who joins the list later is compared with the questions that stayed sealed", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Made-up boy, nine years old" }).check();
  // This family wants to hear a first name, so the first package does not suit it.
  await page.getByRole("checkbox", { name: "Only the signs the children share" }).uncheck();
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await ask(page, BOY);
  await press(page, "Go to the desk of Elm");
  await expect(page.getByText("No pair waits for you.")).toBeVisible();
  await press(page, /^Let this child join the list/);
  await says(page, "The child is on the list now. Every sealed question was compared again.");
  await press(page, "Open P1");
  await press(page, "Look closer");
  await press(page, "Open a contact");
  await settle(page);
  await press(page, "Send the letter to both families");
  await expect(page.getByText("The letter is with both families.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("The other child is called Dewi.")).toBeVisible();
});

test("two families with nothing in common get no letter, and the coordinator can end the contact", async ({ page }) => {
  await page.goto("/");
  // This registry has no coordinator who writes Indonesian.
  await page.getByRole("checkbox", { name: "Indonesian" }).check();
  for (const language of ["English", "Any, through an interpreter"]) await page.getByRole("checkbox", { name: language }).uncheck();
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await ask(page, GIRL);
  await press(page, "Go to the desk of Dahlia");
  await press(page, "Open P1");
  await press(page, "Look closer");
  await press(page, "Open a contact");
  for (let round = 1; round <= 3; round++) {
    await press(page, /^Ask both homes about the/);
    await expect(page.getByRole("table", { name: `Round ${round}` })).toBeVisible();
  }
  await expect(page.getByText('The two families have nothing in common under "Language", so no letter can go out.')).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Ask both homes|Send the letter)/ })).toHaveCount(0);
  await press(page, "End this contact without a letter");
  await expect(page.getByText("This contact is closed. The two families had no terms in common.")).toBeVisible();
});

test("a pair from two papers can turn out to be a false alarm, and only after the verdict", async ({ page }) => {
  await page.goto("http://localhost:4104/desk/");
  await says(page, "New demo world. To see your own question, come here from the family page.");
  await press(page, /^Open P/);
  await expect(page.getByRole("heading", { name: "Your verdict" })).toBeVisible();
  await expect(page.getByText("false alarm")).toHaveCount(0);
  await page.getByRole("textbox", { name: "A comment, if you like" }).fill("Several signs are common in many illnesses.");
  await press(page, "Not related");
  await says(page, "Decided: Not related.");
  await expect(page.getByText("The two papers name different diseases, so this pair was a false alarm.")).toBeVisible();
  await expect(page.locator("q", { hasText: "Several signs are common" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "First contact" })).toHaveCount(0);
});

test("a family sees what is held, takes it back, and the pair leaves the desk", async ({ page }) => {
  await page.goto("/");
  await ask(page, GIRL);
  const asked = question(page, "A1");
  await press(page, "See what each registry holds of A1");
  await expect(asked.getByText(/ holds 7 signs and no name: Decreased ability to sweat;/)).toHaveCount(6);
  await press(page, "Take A1 back");
  await expect(asked.getByText(/ deleted it\.$/)).toHaveCount(6);
  await press(page, "See what each registry holds of A1");
  await expect(asked.getByText(/ holds nothing\.$/)).toHaveCount(6);
  await press(page, "Go to the desk of Dahlia");
  await expect(page.getByText("No pair waits for you.")).toBeVisible();
});

test("wishes stay with the family, one set for each child", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("checkbox", { name: "French" }).check();
  await expect(page.getByText("These changes are not kept yet.")).toBeVisible();
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "French" })).toBeChecked();
  await page.getByRole("radio", { name: "Made-up boy, nine years old" }).check();
  await expect(page.getByRole("checkbox", { name: "Spanish" })).not.toBeChecked();
  for (const language of ["French", "English"]) await page.getByRole("checkbox", { name: language }).uncheck();
  await expect(page.getByText("Tick at least one choice under Language.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep these wishes" })).toBeDisabled();
});

test("start over opens a new world, and only after a yes", async ({ page }) => {
  await page.goto("/");
  await ask(page, GIRL);
  await press(page, "Start over");
  const dialog = page.getByRole("dialog", { name: "Start over?" });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep this one" }).click();
  await says(page, "Nothing changed.");
  await expect(question(page, "A1")).toBeVisible();
  await press(page, "Start over");
  await dialog.getByRole("button", { name: "Start over" }).click();
  await expect(question(page, "A1")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Tremor", exact: true })).not.toBeChecked();
});

test("a site that does not answer is named, and nothing is lost", async ({ page }) => {
  await page.goto("/");
  for (const sign of GIRL) await page.getByRole("checkbox", { name: sign, exact: true }).check();
  await page.route("**/api/v1/asks/*", route => route.abort());
  await press(page, "Ask 6 registries about 7 signs");
  await says(page, "This site did not answer. Check your connection and try again.");
  await page.unroute("**/api/v1/asks/*");
  await press(page, "Ask 6 registries about 7 signs");
  await expect(question(page, "A1")).toBeVisible();
});

test("a link works a single time, and the address bar forgets it", async ({ page, browser }) => {
  await page.goto("/");
  await ask(page, GIRL);
  const opened = page.waitForRequest(request => request.url().endsWith("/api/v1/seats") && request.url().includes("4106"));
  await press(page, "Go to the desk of Dahlia");
  const { pass } = (await opened).postDataJSON();
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  const other = await (await browser.newContext()).newPage();
  await other.goto(`http://localhost:4106/desk/#pass=${pass}`);
  await says(other, "That link can no longer be used, so this is a new demo world.");
  await expect(other.getByText("No pair waits for you.")).toBeVisible();
});

test("the pages of a registry and of a door explain themselves", async ({ page }) => {
  await page.goto("http://localhost:4103/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aster registry");
  await expect(page.getByRole("heading", { name: "A4. Sharing" })).toBeVisible();
  await expect(page.getByText("We share questions with partner companies that develop medicines.")).toBeVisible();
  await page.goto("http://localhost:4102/door");
  await expect(page).toHaveURL("http://localhost:4102/door/");
  await expect(page.getByText("The assistant is ready.")).toBeVisible();
});
