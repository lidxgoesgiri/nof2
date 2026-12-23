import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const GIRL = ["Decreased ability to sweat", "Heat intolerance", "Drooping upper eyelid", "Tremor", "Difficulty sleeping", "Unsteady walk", "Nasal speech"];
const BOY = ["Mouth sore", "Poor swallowing", "Extreme sensitivity of the eyes to light", "Itching", "Joint pain", "Fever", "Diffusely thickened skin"];

const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
/** What the page says after a button, to the eye and to a screen reader. */
const says = (page: Page, words: string | RegExp) => expect(page.locator("#news")).toHaveText(words);
/** What a browser tells a page that somebody turns to again, from another window beside it. */
const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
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

test("a new demo world opens only after a yes", async ({ page }) => {
  await page.goto("/");
  await ask(page, GIRL);
  await press(page, "Open a new demo world");
  const dialog = page.getByRole("dialog", { name: "Open a new demo world?" });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep this one" }).click();
  await says(page, "Nothing changed.");
  await expect(question(page, "A1")).toBeVisible();
  await press(page, "Open a new demo world");
  await dialog.getByRole("button", { name: "Open a new one" }).click();
  await expect(question(page, "A1")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Tremor", exact: true })).not.toBeChecked();
});

test("a site that does not answer is named, and nothing is lost", async ({ page }) => {
  await page.goto("/");
  for (const sign of GIRL) await page.getByRole("checkbox", { name: sign, exact: true }).check();
  await page.route("**/api/v1/asks/*", route => route.abort());
  await press(page, "Ask 6 registries about 7 signs");
  await says(page, "Nothing changed on this page. This site did not answer. Check your connection and press the button again.");
  await page.unroute("**/api/v1/asks/*");
  await press(page, "Ask 6 registries about 7 signs");
  await expect(question(page, "A1")).toBeVisible();
});

test("a visit that is over says so, and so does the new one", async ({ page }) => {
  await page.goto("/");
  await says(page, "New demo world. It lasts 72 hours. Questions and letters from an earlier visit are no longer here.");
  await ask(page, GIRL);
  // This is what a browser does by itself when the 72 hours are over.
  await page.context().clearCookies();
  await press(page, "Take A1 back");
  await says(page, "This visit is over. Load the page again to open a new one.");
  await page.reload();
  await says(page, "New demo world. It lasts 72 hours. Questions and letters from an earlier visit are no longer here.");
});

test("a desk that could not be read offers to try again", async ({ page }) => {
  await page.route("**/api/v1/desk", route => route.abort(), { times: 1 });
  await page.goto("http://localhost:4104/desk/");
  await expect(page.locator("#panel")).toContainText("Check your connection, then load the page again.");
  await press(page, "Load the page again");
  await expect(page.getByRole("button", { name: /^Open P/ }).first()).toBeVisible();
});

test("a page that could not read the family's questions says so", async ({ page }) => {
  await page.route("**/api/v1/asks", route => route.abort(), { times: 1 });
  await page.goto("/");
  await says(page, "This site did not answer. Check your connection, then load the page again.");
});

test("a registry that was away when the page opened can be asked as soon as it is back", async ({ page }) => {
  await page.route("**/api/v1/registries", async route => {
    const answer = await route.fetch(), { registries } = await answer.json();
    await route.fulfill({ response: answer, json: { registries: registries.map((one: { id: string }) => one.id === "reg-3" ? { ...one, reachable: false, policy: null } : one) } });
  }, { times: 1 });
  await page.goto("/");
  await expect(page.getByText("Cedar does not answer right now.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Cedar" })).toBeDisabled();
  await lookAgain(page);
  await page.getByRole("checkbox", { name: "Cedar" }).check();
  await expect(page.getByText("Cedar does not answer right now.")).toHaveCount(0);
});

test("a page that stands open beside the desk shows the letter as soon as somebody turns to it", async ({ page, context }) => {
  await page.goto("/");
  await ask(page, GIRL);
  await expect(page.getByText("No letter yet.")).toBeVisible();
  const desk = await context.newPage();
  await desk.goto("/");
  await press(desk, "Go to the desk of Dahlia");
  for (const step of ["Open P1", "Look closer", "Open a contact"]) await press(desk, step);
  await settle(desk);
  await press(desk, "Send the letter to both families");
  await expect(desk.getByText("The letter is with both families.")).toBeVisible();
  await lookAgain(page);
  await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();
});

test("the assistant of the other family offers only what that page can do", async ({ page }) => {
  await page.goto("http://localhost:4102/");
  await expect(page.locator("#ns-msgs .ns-msg.bot").first()).toHaveText("I can put your wishes for a first contact on this page. What would suit you?");
});

test("a link works a single time, and the address bar forgets it", async ({ page, browser }) => {
  await page.goto("/");
  await ask(page, GIRL);
  const used = page.waitForResponse("http://localhost:4106/api/v1/seats");
  await press(page, "Go to the desk of Dahlia");
  const { pass } = (await used).request().postDataJSON();
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  const other = await (await browser.newContext()).newPage();
  await other.goto(`http://localhost:4106/desk/#pass=${pass}`);
  await says(other, "That link can no longer be used: it works once, for five minutes. This is a new demo world.");
  await expect(other.getByText("No pair waits for you.")).toBeVisible();
  // Whoever opens it again in the browser that used it, still sits in the same visit.
  await page.goto("about:blank");
  await page.goto(`http://localhost:4106/desk/#pass=${pass}`);
  await says(page, "That link can no longer be used: it works once, for five minutes. You are still in the visit you had here.");
  await expect(page.getByRole("button", { name: "Open P1" })).toBeVisible();
});

/** The desk of the blind review, which has twenty pairs. */
const review = async (page: Page) => {
  await page.goto(execFileSync(process.execPath, [fileURLToPath(new URL("../backend/scripts/review.ts", import.meta.url)), "pass"], { encoding: "utf8" }).split("\n")[0]!);
  await expect(page.getByText("You decided on 0 of 20 pairs.")).toBeVisible();
};

test("a comment and a press stay with the pair they were made for", async ({ page }) => {
  const comment = page.getByRole("textbox", { name: "A comment, if you like" }), verdict = (pair: string) => page.getByRole("row", { name: new RegExp(`^${pair} `) }).getByRole("cell").nth(4);
  await review(page);
  await press(page, /^Open P1$/);
  await comment.fill("Written about P1.");
  await press(page, "Look closer");
  await says(page, "Decided: Look closer.");
  await press(page, /^Open P2$/);
  await expect(page.getByRole("heading", { name: "Pair P2" })).toBeVisible();
  await expect(comment).toHaveValue("");
  // P3 is slow. Until it is there the page shows P2, so this press is about P2 and must not land on P3.
  await page.route("**/api/v1/desk/pairs/**", async route => { await new Promise(done => setTimeout(done, 700)); await route.continue(); });
  await press(page, /^Open P3$/);
  await expect(page.getByRole("heading", { name: "Pair P2" })).toBeVisible();
  await press(page, "Not related");
  await expect(page.getByRole("heading", { name: "Pair P3" })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(verdict("P3")).toHaveText("none yet");
  await press(page, /^Open P1$/);
  await expect(page.getByRole("heading", { name: "Pair P1", exact: true })).toBeVisible();
  await expect(comment).toHaveValue("Written about P1.");
});

test("whoever reviews blindly decides alone, and nothing on the page pushes or leads away", async ({ page }) => {
  await review(page);
  await expect(page.getByRole("heading", { name: "Assistant" })).toHaveCount(0);
  await expect(page.getByPlaceholder("Type a request…")).toHaveCount(0);
  await expect(page.getByText("wrong pairs for each right one")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open a new demo world" })).toHaveCount(0);
  await press(page, /^Open P1$/);
  await press(page, "Cannot tell");
  await expect(page.getByText("You decided on 1 of 20 pairs.")).toBeVisible();
});

test("the pages of a registry and of a door explain themselves", async ({ page }) => {
  await page.goto("http://localhost:4103/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aster registry");
  await expect(page.getByRole("heading", { name: "Sharing", exact: true })).toBeVisible();
  await expect(page.getByText("We share questions with partner companies that develop medicines.")).toBeVisible();
  await page.goto("http://localhost:4102/door");
  await expect(page).toHaveURL("http://localhost:4102/door/");
  await expect(page.getByText("A script on this site answers.", { exact: true })).toBeVisible();
});
