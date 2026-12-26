import { expect, test, type Page } from "@playwright/test";
import { answer, ask, BOY, child, comment, GIRL, inSight, lookAgain, marigold, pair, press, question, ready, review, room, says, takeBack, WAY } from "./story.ts";

/** What the first family's page says when its world has just begun. */
const NEW_WORLD = "New demo world. It lasts 72 hours. After that nobody can read it.";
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
  await page.goto("/#question");
  await ask(page, GIRL);
  await expect(question(page, "A1").getByText(/ has it, sealed\.$/)).toHaveCount(6);

  await press(page, "Sit at Dahlia's desk");
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  // The numbers were measured over six lists together, so the page may not claim them for this one.
  await expect(page.getByRole("heading", { name: "How far to trust this list" })).toBeVisible();
  await expect(page.getByText("In a test with published cases")).toHaveText("In a test with published cases, one question to six registries found 34% to 37% of the real pairs, and brought about 1.1 wrong ones to all six desks together. If 15% of the families who ask have a match on one of the six lists, that is 22 wrong pairs for each right one.");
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

  // The parent who asked reads it at home. The desk can lead to the other family too, who has the same letter.
  await press(page, "Read the letter as the parent");
  await expect(page).toHaveURL("http://localhost:4101/#letters");
  const opened = page.getByRole("article", { name: "A letter from the Dahlia registry" }), agreed = { Language: "Any, through an interpreter", How: "Letters", "Who is with them": "A coordinator joins", "What they tell first": "Only the signs the children share", Photos: "No photos", "When to answer": "Within a month" };
  const complete = async (label: string) => {
    await expect(opened).toContainText(`Child on this page: ${label}`);
    for (const [term, words] of Object.entries(agreed)) await expect(opened.locator("dl > div").filter({ hasText: term })).toHaveText(new RegExp(`^${term}\\s*${words}$`));
  };
  await complete("Made-up girl, five years old");
  await expect(page.getByRole("link", { name: "Letters 1" })).toHaveAttribute("aria-current", "page");
  await expect(opened).not.toContainText("Lucía");
  // Nobody asked the parent again: the page answered by the wishes. The letter says who filled them in at first, and where they were shown. That stays true for a parent who changed them, before or after sending.
  await expect(opened).toContainText("These terms share only the signs, so there is no name of the other family here.");
  await expect(opened.getByRole("heading", { name: "Terms that suit both families" })).toBeVisible();
  await expect(opened).toContainText("This page said yes for you, and the other family's page for them, because all of this is among the wishes of both. This demo filled in your Wishes to begin with, and the question showed them when you sent it.");
  await expect(opened).not.toContainText(/agreed/);
  const doctor = page.getByRole("article", { name: "A page for the doctor" }), guide = page.getByRole("complementary", { name: "Demo guide" });
  await expect(doctor.getByRole("row")).toHaveCount(1 + GIRL.length);
  await expect(doctor).toContainText("The Dahlia registry found another child with close signs, and the wishes of both families allow a first contact. What the other family tells is not on this page, because it is theirs to pass on.");
  await expect(guide).toContainText("This story ends here. In real life Dahlia would now set up the first contact on these terms.");
  await expect(page.getByRole("link", { name: "See the same letter in the first home" })).toHaveCount(0);

  await guide.getByRole("link", { name: "Dahlia's desk" }).click();
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  await press(page, "Open P1");
  await press(page, "Open the other family's page");
  await expect(page).toHaveURL("http://localhost:4102/");
  await complete("Made-up child, six years old");
  await expect(opened).toContainText("because all of this is among the wishes of both. This demo filled in your Wishes to begin with.");
  await expect(doctor).toHaveCount(0);
  await page.getByRole("link", { name: "See the same letter in the first home" }).click();
  await expect(page).toHaveURL("http://localhost:4101/#letters");
  await complete("Made-up girl, five years old");
  await expect(opened.getByRole("link", { name: "Wishes" })).toHaveAttribute("href", "#wishes");
});

test("after the letter the sent question shows who wrote, and leads to the letter and no longer to a desk", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  const sent = question(page, "A1"), next = sent.getByRole("region", { name: "What happens next" }), envelopes = sent.getByRole("list").first().getByRole("listitem");
  await expect(next.getByRole("listitem")).toHaveCount(3);
  await expect(page.locator(".env[data-state=letter_came]")).toHaveCount(0);
  await press(page, "Sit at Dahlia's desk");
  for (const step of ["Open P1", "Look closer", "Open a contact"]) await press(page, step);
  await settle(page);
  await press(page, "Send the letter to both families");
  await expect(page.getByText("The letter is with both families.")).toBeVisible();

  await page.goto("/#sent");
  await expect(envelopes).toHaveText([/Received.*Aster has it, sealed\.$/, /Received.*Birch has it, sealed\.$/, /Received.*Cedar has it, sealed\.$/, /Wrote to you.*Dahlia wrote to you\. The letter is under Letters\.$/, /Received.*Elm has it, sealed\.$/, /Received.*Fern has it, sealed\.$/]);
  await expect(next).toContainText("Dahlia wrote to you. A coordinator there read your signs beside those of another child, and the wishes of both families allow a first contact.");
  await expect(next).toContainText("The other registries keep your question sealed, and compare it whenever a child joins.");
  await expect(next.getByRole("listitem")).toHaveCount(0);
  const guide = page.getByRole("complementary", { name: "Demo guide" });
  await expect(guide).toContainText("This story came to its end with the letter from Dahlia. At that desk you can still see both children side by side, and open the other family's page.");
  await expect(page.getByRole("button", { name: "Sit at Dahlia's desk" })).toHaveCount(0);
  await guide.getByText("All desks").click();
  await expect(guide.getByRole("button")).toHaveText(["Aster's desk", "Birch's desk", "Cedar's desk", "Dahlia's desk", "Elm's desk", "Fern's desk"]);
  // The assistant tells the same.
  await ready(page);
  await press(page, "What happened to my question?");
  await expect(answer(page)).toContainText("A1 is sealed at Aster, Birch, Cedar, Elm and Fern, and led to a letter from Dahlia.");
  await expect(answer(page)).toContainText("The letter is on this page, under Letters.");
  await expect.poll(() => marigold(page)).toEqual(["Read the letter"]);
  await press(page, "Read the letter");
  await expect(page).toHaveURL("http://localhost:4101/#letters");
  await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();

  // Taken back, Dahlia holds nothing any more. The letter stays.
  await room(page, "Sent");
  await takeBack(page, "A1");
  await expect(sent.getByText("Dahlia deleted it.")).toBeVisible();
  await expect(page.locator(".env[data-state=letter_came]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Letters 1" })).toBeVisible();
});

test("no press is lost on a slow connection: not while the last step ends, and not while the page draws itself again", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await press(page, "Sit at Dahlia's desk");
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
  await page.getByRole("dialog", { name: "End this contact?" }).getByRole("button", { name: "End the contact" }).click();
  await says(page, "This contact is closed.");
});

test("a child who joins the list later is compared with the questions that stayed sealed", async ({ page }) => {
  await page.goto("/#question");
  await child(page, "Made-up boy, nine years old");
  // This family wants to hear a first name, so the first package does not suit it.
  await room(page, "Wishes");
  await press(page, "Choice 1 Only the signs the children share");
  await expect(page.getByRole("button", { name: "Choice 1 Parents' first names too" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await room(page, "New question");
  await ask(page, BOY);
  await press(page, "Sit at Elm's desk");
  await expect(page.getByText("No pair waits for you.")).toBeVisible();
  await press(page, /^Let this child join the list/);
  await says(page, "The child is on the list now. Every sealed question was compared again.");
  await press(page, "Open P1");
  await press(page, "Look closer");
  await press(page, "Open a contact");
  await settle(page);
  await press(page, "Send the letter to both families");
  await expect(page.getByText("The letter is with both families.")).toBeVisible();
  await page.goto("/#letters");
  await expect(page.getByText("The other parent's first name is Dewi.", { exact: true })).toBeVisible();
});

test("two families with nothing in common get no letter, and the coordinator can end the contact", async ({ page }) => {
  await page.goto("/#wishes");
  // This registry has no coordinator who writes Indonesian.
  for (const language of ["Indonesian", "English", "Any, through an interpreter"]) await press(page, language);
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await room(page, "New question");
  await ask(page, GIRL);
  await press(page, "Sit at Dahlia's desk");
  await press(page, "Open P1");
  await press(page, "Look closer");
  await press(page, "Open a contact");
  for (let round = 1; round <= 3; round++) {
    await press(page, /^Ask both homes about the/);
    await expect(page.getByRole("table", { name: `Round ${round}` })).toBeVisible();
  }
  await expect(page.locator("#panel").getByText('The two families have nothing in common under "Language", so no letter can go out.')).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Ask both homes|Send the letter)/ })).toHaveCount(0);
  await press(page, "End this contact without a letter");
  await expect(page.getByText("This contact is closed. The two families had no terms in common.")).toBeVisible();
});

test("after the made-up pair the demo leads to a real one, and the desk shows both papers after the verdict", async ({ page }) => {
  await page.goto("/#question");
  for (const step of WAY) await press(page, step);
  await expect(page.getByRole("complementary", { name: "Demo guide" })).toContainText("Both children in this story are made up. The next pair is real.");
  await press(page, "Ask as a girl from a paper");
  await expect(page).toHaveURL(/#question$/);
  await expect(page.getByRole("combobox", { name: "Whose page is this?" })).toHaveValue("p1");
  await expect(page.locator("main").getByRole("link", { name: /^PubMed 24613577/ })).toBeVisible();
  for (const step of ["Tick all 9 signs", "Tick all 6 registries", "Ask 6 registries about 9 signs", "Send the signs"]) await press(page, step);
  // Behind a paper there is no family here, so nothing on this page may promise a letter.
  const next = page.getByRole("region", { name: "What happens next" });
  await expect(next).toContainText("No letter comes here. This child is from a paper, so there is no family to write to. A real family would find it under Letters.");
  await expect(next).not.toContainText(/A letter comes|Until a letter|Wishes/);
  for (const step of ["Sit at Fern's desk", "Open P1"]) await press(page, step);
  const real = page.getByRole("complementary", { name: "Demo guide" }).filter({ hasText: "This pair is real" });
  await expect(page.getByText("8 same, 0 close, of 9 asked")).toBeVisible();
  await expect(real).toHaveCount(0);
  await press(page, "Look closer");
  await expect(page.getByText("The two papers name the same disease.")).toBeVisible();
  for (const pmid of ["24613577", "20979188"]) await expect(page.getByRole("link", { name: `PubMed ${pmid} (opens in a new tab)` })).toBeVisible();
  await expect(real).toContainText("Demo guide. This pair is real: two papers, two people, one disease. The program put them side by side by comparing their signs. This demo ends here. The front page tells how often the program is right, and how often it is wrong.");
  await expect.poll(() => marigold(page)).toEqual(["See what we measured"]);

  // On the page of the question the story is over too, instead of leading to the same desk again.
  await page.getByRole("link", { name: "Back to the asking family's page" }).click();
  await expect(page).toHaveURL("http://localhost:4101/#sent");
  await expect.poll(() => marigold(page)).toEqual(["See what we measured"]);
  await expect(page.getByRole("complementary", { name: "Demo guide" })).toContainText("The story of this child ends at Fern's desk.");
  await page.getByRole("link", { name: "See what we measured" }).click();
  await expect(page).toHaveURL("http://localhost:4101/#measured");
  await expect.poll(() => inSight(page.getByRole("heading", { name: "What we measured, and what goes wrong" }))).toBe(true);
  await expect(page.getByRole("link", { name: /^a girl of 16/ })).toBeVisible();
});

test("a pair from two papers can turn out to be a false alarm, and only after the verdict", async ({ page }) => {
  await page.goto("http://localhost:4104/desk/");
  await says(page, "New demo world. To see your own question, come here from the family page.");
  await press(page, /^Open P/);
  await expect(page.getByRole("heading", { name: "Your verdict" })).toBeVisible();
  await expect(page.getByText("false alarm")).toHaveCount(0);
  await comment(page).fill("Several signs are common in many illnesses.");
  await press(page, "Not related");
  await says(page, "Decided: Not related.");
  await expect(page.getByText("The two papers name different diseases, so this pair was a false alarm.")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Demo guide" })).toContainText("Most pairs that reach a desk are like this one. That is why a person decides before any family hears of it.");
  await expect(page.getByRole("link", { name: "See what we measured" })).toHaveAttribute("href", "http://localhost:4101/#measured");
  await expect(page.getByRole("blockquote")).toHaveText("Several signs are common in many illnesses.");
  await expect(page.getByRole("heading", { name: "First contact" })).toHaveCount(0);
});

test("a family sees what is held, takes it back, and the pair leaves the desk", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  const asked = question(page, "A1"), held = asked.getByRole("table", { name: "What each registry holds of A1, read just now" });
  await press(page, "See what each registry holds of A1");
  await expect(held.getByRole("cell", { name: "7 signs and no name" })).toHaveCount(6);
  await expect(asked.getByText(/^The signs: Decreased ability to sweat; Heat intolerance; /)).toBeVisible();
  await press(page, "Hide what they hold");
  await expect(held).toHaveCount(0);
  await press(page, "Sit at Dahlia's desk");
  await expect(page.getByRole("button", { name: "Open P1" })).toBeVisible();

  await page.getByRole("link", { name: "Back to the asking family's page" }).click();
  await takeBack(page, "A1");
  await says(page, "A1 is being taken back. A letter that was already sent stays.");
  await expect(asked.getByText(/ deleted it\.$/)).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Take A1 back" })).toHaveCount(0);
  await press(page, "See what each registry holds of A1");
  await expect(held.getByRole("cell", { name: / holds nothing\.$/ })).toHaveCount(6);
  await page.goto("http://localhost:4106/desk/");
  await expect(page.getByText("No pair waits for you.")).toBeVisible();
});

test("wishes stay with the family, one set for each child", async ({ page }) => {
  await page.goto("/#wishes");
  // Nobody has chosen these yet, so the page may not call them the parent's own without a word.
  await expect(page.getByText("This child is made up, so this demo has filled in the list. Tick everything that suits you, the best first.")).toBeVisible();
  const keep = page.getByRole("button", { name: "Keep these wishes" }), bar = page.locator(".act");
  await expect(bar).toContainText("Your wishes are kept.");
  await expect(keep).toBeDisabled();
  await press(page, "French");
  await expect(page.getByRole("button", { name: "Choice 3 French" })).toHaveAttribute("aria-pressed", "true");
  await expect(bar).toContainText("These changes are not kept yet.");
  await press(page, "Drop the changes");
  await says(page, "The changes are gone.");
  await expect(page.getByRole("button", { name: "French", exact: true })).toHaveAttribute("aria-pressed", "false");
  await press(page, "French");
  await keep.click();
  await says(page, "Your wishes are kept.");
  await page.reload();
  await expect(page.getByRole("button", { name: "Choice 3 French" })).toBeVisible();

  await child(page, "Made-up boy, nine years old");
  await expect(page.getByRole("button", { name: "Spanish", exact: true })).toHaveAttribute("aria-pressed", "false");
  // The best comes first. Whoever wants another order takes the first one out and puts it in again.
  await press(page, "Choice 1 French");
  await press(page, "French");
  await expect(page.getByRole("button", { name: "Choice 1 English" })).toBeVisible();
  for (const language of ["Choice 2 French", "Choice 1 English"]) await press(page, language);
  await expect(bar).toContainText("Tick at least one choice under Language.");
  await expect(keep).toBeDisabled();
  await child(page, "A child from a paper, PMID 24613577");
  await expect(page.getByText("A child from a paper has no family, so there are no wishes to keep here.")).toBeVisible();
  await expect(keep).toHaveCount(0);
});

test("a new demo world opens only after a yes", async ({ page }) => {
  await page.goto("/#question");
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
  await expect(page.getByText("No question sent yet.")).toBeVisible();
  await says(page, NEW_WORLD);
  await page.locator("main").getByRole("link", { name: "New question" }).click();
  await expect(page.getByRole("checkbox", { name: "Tremor", exact: true })).not.toBeChecked();
});

test("a new demo world reaches the other tabs of the same site, and each of them says why it changed", async ({ page, context }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  const other = await context.newPage();
  await other.goto("/#sent");
  await expect(question(other, "A1")).toBeVisible();
  await press(page, "Open a new demo world");
  await page.getByRole("dialog", { name: "Open a new demo world?" }).getByRole("button", { name: "Open a new one" }).click();
  await says(page, NEW_WORLD);
  await says(other, "You opened a new demo world in another tab. This page now shows that one.");
  await expect(other.getByText("No question sent yet.")).toBeVisible();
  // Once is enough.
  await other.reload();
  await expect(other.getByText("No question sent yet.")).toBeVisible();
  await says(other, "");
});

test("a visit that is over says so, and so does the new one", async ({ page }) => {
  await page.goto("/#question");
  await says(page, NEW_WORLD);
  await ask(page, GIRL);
  // This is what a browser does by itself when the 72 hours are over.
  await page.context().clearCookies();
  await takeBack(page, "A1");
  await says(page, "This visit is over. Load the page again to open a new one.");
  await page.reload();
  await says(page, NEW_WORLD);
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
  await page.goto("/#sent");
  await says(page, "This site did not answer. Check your connection, then load the page again.");
  await expect(page.locator("main").getByRole("heading", { name: "This site did not answer." })).toBeVisible();
  await expect(page.getByText("No question sent yet.")).toHaveCount(0);
  await press(page, "Load the page again");
  await expect(page.getByText("No question sent yet.")).toBeVisible();
});

test("a registry that was away when the page opened can be asked as soon as it is back", async ({ page }) => {
  await page.route("**/api/v1/registries", async route => {
    const answer = await route.fetch(), { registries } = await answer.json();
    await route.fulfill({ response: answer, json: { registries: registries.map((one: { id: string }) => one.id === "reg-3" ? { ...one, reachable: false, policy: null } : one) } });
  }, { times: 1 });
  await page.goto("/#question");
  await expect(page.getByText("Cedar does not answer right now.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Cedar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tick all 5 registries" })).toBeVisible();
  await lookAgain(page);
  await page.getByRole("checkbox", { name: "Cedar" }).check();
  await expect(page.getByText("Cedar does not answer right now.")).toHaveCount(0);
});

test("a page that stands open beside the desk shows the letter as soon as somebody turns to it", async ({ page, context }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await room(page, "Letters");
  await expect(page.getByText("No letter yet. A letter comes only after a coordinator has decided and both homes have agreed on the terms.")).toBeVisible();
  const desk = await context.newPage();
  await desk.goto("/#sent");
  await press(desk, "Sit at Dahlia's desk");
  for (const step of ["Open P1", "Look closer", "Open a contact"]) await press(desk, step);
  await settle(desk);
  await press(desk, "Send the letter to both families");
  await expect(desk.getByText("The letter is with both families.")).toBeVisible();
  await lookAgain(page);
  await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Letters 1" })).toBeVisible();
});

test("the assistant of the other family offers only what that page can do", async ({ page }) => {
  await page.goto("http://localhost:4102/");
  await expect(page.locator("#ns-msgs .ns-msg.bot").first()).toHaveText("I can put your wishes for a first contact on this page. What would suit you?");
});

test("a link works a single time, and the address bar forgets it", async ({ page, browser }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  const used = page.waitForResponse("http://localhost:4106/api/v1/seats");
  await press(page, "Sit at Dahlia's desk");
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

test("a comment and a press stay with the pair they were made for", async ({ page }) => {
  await review(page);
  await press(page, /^Open P1$/);
  await comment(page).fill("Written about P1.");
  await press(page, "Look closer");
  await press(page, "Keep it");
  await says(page, "Decided: Look closer.");
  await press(page, /^Open P2$/);
  await expect(page.getByRole("heading", { name: "Pair P2" })).toBeVisible();
  await expect(comment(page)).toHaveValue("");
  // P3 is slow. Until it is there the page shows P2, so this press is about P2 and must not land on P3.
  await page.route("**/api/v1/desk/pairs/**", async route => { await new Promise(done => setTimeout(done, 700)); await route.continue(); });
  await press(page, /^Open P3$/);
  await expect(page.getByRole("heading", { name: "Pair P2" })).toBeVisible();
  await press(page, "Not related");
  await press(page, "Keep it");
  await expect(page.getByRole("heading", { name: "Pair P3" })).toBeVisible();
  await page.waitForTimeout(1000);
  for (const name of ["P2", "P3"]) await expect(pair(page, name)).toContainText("No verdict yet");
  await press(page, /^Open P1$/);
  await expect(page.getByRole("heading", { name: "Pair P1", exact: true })).toBeVisible();
  await expect(page.getByRole("blockquote")).toHaveText("Written about P1.");
});

test("whoever reviews blindly decides alone, and nothing on the page pushes or leads away", async ({ page }) => {
  await review(page);
  await expect(page.getByRole("heading", { name: "Assistant" })).toHaveCount(0);
  await expect(page.getByPlaceholder("Type a request…")).toHaveCount(0);
  await expect(page.getByText("wrong pairs for each right one")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open a new demo world" })).toHaveCount(0);
  await press(page, /^Open P1$/);
  await press(page, "Cannot tell");
  await press(page, "Keep it");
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
