import { expect, test, type Page } from "@playwright/test";

// The agents, tools, consent cards and dialogs here are the real ones. Only the model is a script (backend/src/llm/script.ts), as online for a visitor without a key.
const NAMES = ["Aster", "Birch", "Cedar", "Dahlia", "Elm", "Fern"];

const ready = (page: Page) => expect(page.getByPlaceholder("Type a request…")).toBeVisible();
const say = async (page: Page, words: string) => {
  await page.getByPlaceholder("Type a request…").fill(words);
  await page.getByRole("button", { name: "Send", exact: true }).click();
};
/** The newest thing the assistant said. */
const answer = (page: Page) => page.locator("#ns-msgs .ns-msg.bot").last();
/** Answers the cards that ask before agents of other sites are called, in whatever order they come. */
const answerCards = (page: Page, answers: Record<string, "Allow" | "Always allow" | "Decline">) => Promise.all(Object.entries(answers).map(([partner, choice]) =>
  page.getByRole("group", { name: `Contact ${partner} on your behalf?` }).last().getByRole("button", { name: choice, exact: true }).click()));
const tickQuoted = async (page: Page) => { for (const sign of await page.getByRole("checkbox", { name: /, from / }).all()) await sign.check(); };

test("the helper reads the story, asks the ticked registries, and takes the question back", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await say(page, "Read my story and find the signs in it.");
  await expect(answer(page)).toContainText("I marked 7 signs.");
  await expect(page.locator("q")).toHaveCount(7);
  await expect(page.getByRole("checkbox", { name: "Tremor", exact: false }).first()).not.toBeChecked();
  await say(page, "Ask the registries I ticked.");
  await expect(answer(page)).toContainText("Tick at least four signs and one registry first.");
  await tickQuoted(page);

  await say(page, "Ask the registries I ticked.");
  const send = page.getByRole("dialog", { name: "Send this question?" });
  await expect(send.getByText("Decreased ability to sweat; Heat intolerance; Drooping upper eyelid; Tremor; Difficulty sleeping; Unsteady walk; Nasal speech")).toBeVisible();
  await send.getByRole("button", { name: "Don't send" }).click();
  await expect(answer(page)).toContainText("Nothing happened.");
  await expect(page.getByRole("heading", { name: "Your questions" })).toHaveCount(0);

  await say(page, "Ask the registries I ticked.");
  await send.getByRole("button", { name: "Send the signs" }).click();
  await expect(answer(page)).toContainText("Done. A1: ");
  await expect(page.getByText(/ has it, sealed\.$/)).toHaveCount(6);
  await say(page, "What happened to my question?");
  await expect(answer(page)).toContainText("A1: Aster: sealed");

  await say(page, "Take my question back.");
  const back = page.getByRole("dialog", { name: "Take this question back?" });
  await expect(back.getByText("Aster, Birch, Cedar, Dahlia, Elm, Fern")).toBeVisible();
  await back.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByText(/ deleted it\.$/)).toHaveCount(6);
});

/** What the contest's checker takes for the way to start a chat: START_WORDS and LAUNCHER_WORDS in its driver_scripts.mjs. */
const LIKE_A_START = /\b(run|start|ask|generate|analy[sz]e|audit|plan|try|check|go|begin|search|chat|assistant|help|talk|support)\b/i;

test("before the chat has loaded, nothing on a page looks like the way to start it", async ({ page }) => {
  // Once the checker sees such a button, it gives the chat one more second. After that it believes that the page takes no AI key, and presses the button.
  await page.route("**/runtime/**", route => route.abort());
  for (const url of ["/", "http://localhost:4102/", "http://localhost:4103/", "http://localhost:4103/desk/"]) {
    await page.goto(url);
    await expect(page.getByText("The assistant could not load.")).toBeVisible();
    const controls = await page.locator("button:visible:enabled, a:visible, summary:visible").allTextContents();
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(words => LIKE_A_START.test(words)), url).toEqual([]);
  }
});

test("without a key the page says that a script answers, suggests what it knows, and does not pretend to know more", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await expect(page.getByText("A script on this site answers.", { exact: true })).toBeVisible();
  await expect(page.getByText("The script knows these 5 questions")).toBeVisible();
  const suggested = page.getByRole("group", { name: "Questions to start with" });
  await expect(suggested.getByRole("button")).toHaveCount(5);
  await suggested.getByRole("button", { name: "What happened to my question?" }).click();
  await expect(answer(page)).toContainText("You have not asked anything yet.");
  await say(page, "What illness does my child have?");
  await expect(answer(page)).toContainText("It only knows the questions suggested on this page.");
  await page.goto("http://localhost:4103/");
  await ready(page);
  await page.getByRole("button", { name: "Who can read a question?" }).click();
  await expect(answer(page)).toContainText("Aster, section A2: Our coordinators and our research team can read every question.");
});

test("the helper compares the rules of six registries, each asked at its own site and only after a yes", async ({ page }) => {
  // Each registry reads its own rules at its own site. What it answers with is all this page sees of them.
  const read = new Set<string>();
  page.on("request", request => { if (request.url().endsWith("/api/v1/policy")) read.add(new URL(request.url()).port); });
  await page.goto("/");
  await ready(page);
  await say(page, "I don't want companies to read this. Which registries fit?");
  await expect(page.getByRole("group", { name: "Contact Aster registry on your behalf?" })).toContainText(/“Do you share questions with companies\? .* Please name the section of your rules that says so\.”/);
  await answerCards(page, Object.fromEntries(NAMES.map(name => [`${name} registry`, "Allow"])));
  for (const name of NAMES) await expect(answer(page)).toContainText(`${name}, section ${name[0]}4: `);
  expect([...read].sort()).toEqual(["4103", "4104", "4105", "4106", "4107", "4108"]);
});

test("wishes for a first contact are put on the page, and only the parent keeps them", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByRole("checkbox", { name: "Video call" }).check();
  await say(page, "Letters only, please.");
  await expect(answer(page)).toContainText("Your wish is on the page.");
  await expect(page.getByRole("checkbox", { name: "Letters (choice 1)" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Voice call" })).not.toBeChecked();
  await expect(page.getByText("These changes are not kept yet.")).toBeVisible();
});

/** Reads the story, asks every registry, and goes to the desk of the one that has a pair. */
const atTheDesk = async (page: Page) => {
  await page.goto("/");
  await ready(page);
  await say(page, "Read my story and find the signs in it.");
  await expect(answer(page)).toContainText("I marked 7 signs.");
  await tickQuoted(page);
  await page.getByRole("button", { name: "Ask 6 registries about 7 signs" }).click();
  await page.getByRole("button", { name: "Go to the desk of Dahlia" }).click();
  await expect(page).toHaveURL("http://localhost:4106/desk/");
  await ready(page);
};
/** Decides on the open pair and opens a contact, which only the coordinator's own buttons can do. */
const openContact = async (page: Page) => {
  await page.getByRole("button", { name: "Look closer" }).click();
  await page.getByRole("button", { name: "Open a contact" }).click();
  await expect(page.getByText("Both doors are open.")).toBeVisible();
};

test("a home the coordinator does not want to call is left alone, and nothing is settled without it", async ({ page }) => {
  await atTheDesk(page);
  await page.getByRole("button", { name: "Open P1" }).click();
  await openContact(page);
  await say(page, "Settle the contact terms for this pair.");
  await answerCards(page, { "The asking family's home": "Allow", "The listed family's home": "Decline" });
  await expect(answer(page)).toContainText("You did not allow a call, so nothing was settled.");
  await expect(page.getByRole("button", { name: "Ask both homes about the first package" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send the letter to both families" })).toHaveCount(0);
});

/** The secret half of the keys to both doors, as the desk hands them to its page while a talk is open. */
const doorKeys = (page: Page): Promise<string[]> => page.evaluate(async () => {
  const read = async (path: string) => (await fetch(`/api/v1/desk${path}`)).json(), { pairs } = await read("");
  const { asker, listed } = await read(`/contacts/${pairs.find((pair: { contact: object | null }) => pair.contact).contact.id}`);
  return [asker, listed].map(({ door }) => door.split(".")[1]);
});

test("the desk clerk settles the terms with both homes, and the coordinator sends the letter", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", request => { if (request.url().endsWith("/chat/completions")) asked.push(request.postData() ?? ""); });
  await atTheDesk(page);
  await say(page, "What needs my eyes today?");
  await expect(answer(page)).toContainText("P1: 6 the same, 1 close.");
  await say(page, "Write a note about P1.");
  await expect(answer(page)).toContainText("Both children have this sign:");
  await expect(page.getByRole("heading", { name: "A note by the assistant" })).toBeVisible();
  await page.getByRole("button", { name: "Use it as my comment" }).click();
  await expect(page.getByRole("textbox", { name: "A comment, if you like" })).toHaveValue(/^Both children have this sign:/);
  await say(page, "Settle the contact terms for this pair.");
  await expect(answer(page)).toContainText("Nothing changed: no_open_contact.");
  await openContact(page);
  await say(page, "Settle the contact terms for this pair.");
  await answerCards(page, { "The asking family's home": "Always allow", "The listed family's home": "Always allow" });
  await expect(answer(page)).toContainText("Both families accept these terms: interpreter, letters, coordinator_present, shared_signs, never, within_a_month.");
  await expect(page.getByRole("table", { name: "Round 2" })).toBeVisible();
  // The keys went to both doors twice, but no model was ever told one.
  const keys = await doorKeys(page);
  expect(keys.map(key => key.length)).toEqual([43, 43]);
  expect(asked.length).toBeGreaterThan(15);
  expect(asked.filter(text => keys.some(key => text.includes(key)))).toHaveLength(0);
  await page.getByRole("button", { name: "Send the letter to both families" }).click();
  await expect(page.getByText("The letter is with both families.")).toBeVisible();
});
