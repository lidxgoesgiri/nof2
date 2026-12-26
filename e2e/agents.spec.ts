import { expect, test, type Page } from "@playwright/test";
import { answer, child, doorKeys, GIRL, letter, press, question, ready, room, say, says } from "./story.ts";

// The agents, tools, consent cards and dialogs here are the real ones. Only the model is a script (backend/src/llm/script.ts), as online for a visitor without a key.
const NAMES = ["Aster", "Birch", "Cedar", "Dahlia", "Elm", "Fern"];

/** The one card for all the sites that are wanted at the same moment. */
const together = (page: Page, sites: number) => page.getByRole("group", { name: `Contact ${sites} sites on your behalf?` }).last();
const cards = (page: Page) => page.getByRole("group", { name: /on your behalf\?$/ });
/** Answers the cards that ask about one site each, in whatever order they come. */
const answerCards = (page: Page, answers: Record<string, "Allow" | "Always allow" | "Decline">) => Promise.all(Object.entries(answers).map(([partner, choice]) =>
  page.getByRole("group", { name: `Contact ${partner} on your behalf?` }).last().getByRole("button", { name: choice, exact: true }).click()));
/** The signs the assistant marked, each with the words it came from. */
const marked = (page: Page) => page.getByRole("checkbox", { name: / from / });

test("the helper reads the story, asks the ticked registries, and takes the question back", async ({ page }) => {
  await page.goto("/#question");
  await ready(page);
  await say(page, "Read my story and find the signs in it.");
  await expect(answer(page)).toContainText("I marked 7 signs.");
  await expect(marked(page)).toHaveCount(7);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await say(page, "Ask the registries I ticked.");
  await expect(answer(page)).toContainText("Tick at least four signs and one registry first.");
  await press(page, "Tick the 7 marked signs");
  await press(page, "Tick all 6 registries");

  await say(page, "Ask the registries I ticked.");
  const send = letter(page);
  await expect(send.getByRole("listitem")).toHaveText([...GIRL, "The story", "Every name", "Where the family lives"]);
  await expect(send.getByText("To Aster, Birch, Cedar, Dahlia, Elm, Fern, under the rules shown on this page.")).toBeVisible();
  await expect(send.getByText("Technical details")).toBeVisible();
  await send.getByRole("button", { name: "Don't send" }).click();
  await expect(answer(page)).toHaveText("You said no, so nothing changed.");
  await expect(page).not.toHaveURL(/#sent$/);

  await say(page, "Ask the registries I ticked.");
  await send.getByRole("button", { name: "Send the signs" }).click();
  await expect(answer(page)).toContainText("Done. A1 is sealed at all 6 registries.");
  // What the parent can expect now, and a next step that is on the page.
  await expect(answer(page)).toContainText("If it leads to a first contact, a letter comes here, under Letters.");
  await expect(answer(page)).toContainText("Demo guide: press “Sit at Dahlia's desk” under Sent to see the other side.");
  await expect(page.getByRole("button", { name: "Sit at Dahlia's desk" })).toBeInViewport({ ratio: 1 });
  // The page turns to where the question is now, and what it said about the ticks before stays behind.
  await expect(page).toHaveURL(/#sent$/);
  await expect(page.locator("#news")).toHaveText("");
  await expect(question(page, "A1").getByText(/ has it, sealed\.$/)).toHaveCount(6);
  await say(page, "What happened to my question?");
  await expect(answer(page)).toContainText("A1 is sealed at all 6 registries.");
  await expect(answer(page)).toContainText("You are not told, to protect that child. If it leads to a first contact, a letter comes here, under Letters.");

  await say(page, "Take my question back.");
  const back = page.getByRole("dialog", { name: "Take this question back?" });
  await expect(back.getByText("Aster, Birch, Cedar, Dahlia, Elm, Fern")).toBeVisible();
  await back.getByRole("button", { name: "Keep it" }).click();
  await expect(answer(page)).toHaveText("You said no, so nothing changed.");
  await say(page, "Take my question back.");
  await back.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByText(/ deleted it\.$/)).toHaveCount(6);
});

test("on a phone, the answer to a yes names the next step too, and promises no letter for a child from a paper", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, baseURL: "http://localhost:4101" })).newPage();
  await page.goto("/#question");
  await ready(page);
  await child(page, "A child from a paper, PMID 24613577");
  for (const step of ["Tick all 9 signs", "Tick all 6 registries"]) await press(page, step);
  await say(page, "Ask the registries I ticked.");
  await letter(page).getByRole("button", { name: "Send the signs" }).click();
  await expect(answer(page)).toContainText("No letter can come: this child is from a paper, so there is no family to write to.");
  // The conversation covers the page here, and has little room of its own. The name of the button is in sight all the same, and the button stands right behind it.
  const guide = answer(page).getByRole("paragraph").last();
  await expect(guide).toHaveText(/^Demo guide: press “Sit at Fern's desk” under Sent/);
  await expect(guide).toBeInViewport({ ratio: .5 });
  await press(page, "Hide the conversation");
  await expect(page.getByRole("button", { name: "Sit at Fern's desk" })).toBeInViewport({ ratio: 1 });
  await press(page, "Sit at Fern's desk");
  await expect(page).toHaveURL("http://localhost:4108/desk/");
});

test("what somebody is writing to the assistant survives a button that asks it something", async ({ page }) => {
  await page.goto("/#question");
  await ready(page);
  const box = page.getByRole("textbox", { name: "Message to the assistant" }), words = "Which of them keeps it for the shor";
  await box.fill(words);
  await press(page, "Find the signs in this story");
  await expect(marked(page)).toHaveCount(7);
  await expect(box).toHaveValue(words);
  await expect(answer(page)).toContainText("I marked 7 signs.");
  // The questions to start with have folded away by now.
  await page.getByText("The script knows these 5 questions").click();
  await press(page, "What happened to my question?");
  await expect(answer(page)).toContainText("You have not asked anything yet.");
  await expect(box).toHaveValue(words);
});

test("a button that asks the assistant gives up when it never comes", async ({ page }) => {
  await page.clock.install();
  await page.route("**/runtime/index.js", () => {});
  await page.goto("/#question");
  await press(page, "Find the signs in this story");
  await expect(page.getByRole("button", { name: "Reading the story…" })).toBeVisible();
  await page.clock.fastForward(16_000);
  await says(page, "The assistant could not mark the signs. Read the list and tick them yourself.");
  await expect(page.getByRole("button", { name: "Find the signs in this story" })).toBeVisible();
});

/** What the contest's checker takes for the way to start a chat: START_WORDS and LAUNCHER_WORDS in its driver_scripts.mjs. */
const LIKE_A_START = /\b(run|start|ask|generate|analy[sz]e|audit|plan|try|check|go|begin|search|chat|assistant|help|talk|support)\b/i;

test("before the chat has loaded, nothing on a page looks like the way to start it", async ({ page }) => {
  // Once the checker sees such a button, it gives the chat one more second. After that it believes that the page takes no AI key, and presses the button.
  await page.route("**/runtime/**", route => route.abort());
  for (const url of ["/", "/#question", "http://localhost:4102/", "http://localhost:4103/", "http://localhost:4103/desk/"]) {
    await page.goto(url);
    await expect(page.getByText("The assistant could not load.")).toBeVisible();
    const controls = await page.locator("button:visible:enabled, a:visible, summary:visible").allTextContents();
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(words => LIKE_A_START.test(words)), url).toEqual([]);
  }
});

test("without a key the page says that a script answers, suggests what it knows, and does not pretend to know more", async ({ page }) => {
  await page.goto("/#question");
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

test("one card asks about all six registries, and after one yes each of them answers at its own site", async ({ page }) => {
  // Each registry reads its own rules at its own site. What it answers with is all this page sees of them.
  const read = new Set<string>();
  page.on("request", request => { if (request.url().endsWith("/api/v1/policy")) read.add(new URL(request.url()).port); });
  await page.goto("/#question");
  await ready(page);
  await say(page, "I don't want companies to read this. Which registries fit?");
  const card = together(page, 6);
  await expect(card.getByRole("listitem")).toHaveText(NAMES.map((name, n) => `${name} registry localhost:${4103 + n}`));
  await expect(card).toContainText(/“Do you share questions with companies\? .* Please name the section of your rules that says so\.”/);
  await expect(card).toContainText("A yes lasts for this answer only.");
  expect([...read]).toEqual([]);
  await card.getByRole("button", { name: "Allow all" }).click();
  // Three of them wrote their rules in another language. The parent gets one answer, in their own, that says what to do with it.
  await expect(answer(page).getByRole("paragraph")).toHaveText([
    "These 5 fit: Birch (section B4), Cedar (section C4), Dahlia (section D4), Elm (section E4) and Fern (section F4). They share questions with nobody outside.",
    "Aster does not fit. Its section A4 says: “We share questions with partner companies that develop medicines. A question never holds a name.”",
    "Tick the ones you want under The registries.",
  ]);
  expect([...read].sort()).toEqual(["4103", "4104", "4105", "4106", "4107", "4108"]);
  await expect(cards(page)).toHaveCount(1);
});

test("whoever wants to choose is asked about each registry, and no registry is contacted against a no", async ({ page }) => {
  const read = new Set<string>(), others = ["Cedar", "Dahlia", "Elm", "Fern"];
  page.on("request", request => { if (request.url().endsWith("/api/v1/policy")) read.add(new URL(request.url()).port); });
  await page.goto("/#question");
  await ready(page);
  await say(page, "I don't want companies to read this. Which registries fit?");
  await together(page, 6).getByRole("button", { name: "Choose" }).click();
  await expect(together(page, 6)).toContainText("You choose for each of them.");
  await answerCards(page, { "Aster registry": "Decline", "Birch registry": "Always allow", ...Object.fromEntries(others.map(name => [`${name} registry`, "Allow" as const])) });
  await expect(answer(page)).toContainText("These 5 fit: Birch (section B4)");
  await expect(answer(page)).toContainText("You did not let me ask Aster.");
  expect([...read].sort()).toEqual(["4104", "4105", "4106", "4107", "4108"]);
  // Birch is always allowed now, so the next card names the other five.
  await say(page, "I don't want companies to read this. Which registries fit?");
  await together(page, 5).getByRole("button", { name: "Decline" }).click();
  await expect(answer(page)).toContainText("Birch fits (section B4).");
  await expect(answer(page)).toContainText("You did not let me ask Aster, Cedar, Dahlia, Elm and Fern.");
});

test("wishes for a first contact are put on the page, and only the parent keeps them", async ({ page }) => {
  await page.goto("/#wishes");
  await ready(page);
  await press(page, "Video call");
  await room(page, "New question");
  await say(page, "Letters only, please.");
  await expect(answer(page)).toContainText("Your wish is on the page.");
  await expect(page).toHaveURL(/#wishes$/);
  await expect(page.getByRole("button", { name: "Choice 1 Letters" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Voice call", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("These changes are not kept yet.")).toBeVisible();
});

/** Reads the story, asks every registry, and goes to the desk of the one that has a pair. */
const atTheDesk = async (page: Page) => {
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
  await together(page, 2).getByRole("button", { name: "Choose" }).click();
  await answerCards(page, { "The asking family's home": "Allow", "The listed family's home": "Decline" });
  await expect(answer(page)).toContainText("You did not allow a call, so nothing was settled.");
  await expect(page.getByRole("button", { name: "Ask both homes about the first package" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send the letter to both families" })).toHaveCount(0);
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
  await expect(answer(page)).toContainText("There is no open contact yet. Open the pair, choose Look closer, and open a contact.");
  await openContact(page);
  await say(page, "Settle the contact terms for this pair.");
  await expect(together(page, 2).getByRole("listitem")).toHaveText(["The asking family's home localhost:4101", "The listed family's home localhost:4102"]);
  await together(page, 2).getByRole("button", { name: "Allow all" }).click();
  await expect(answer(page)).toContainText("These terms suit both families:");
  // It took two rounds with both homes, and one yes.
  await expect(cards(page)).toHaveCount(1);
  await expect(answer(page).getByRole("listitem")).toHaveText(["Language: Any, through an interpreter", "How: Letters", "Who is with them: A coordinator joins", "What they tell first: Only the signs the children share", "Photos: No photos", "When to answer: Within a month"]);
  // Nothing the assistant said reads like a name in a program.
  expect((await page.locator("#ns-msgs .ns-msg.bot").allTextContents()).filter(words => /[a-z]_[a-z]/.test(words))).toEqual([]);
  await expect(page.getByRole("table", { name: "Round 2" })).toBeVisible();
  // The keys went to both doors twice, but no model was ever told one.
  const keys = await doorKeys(page);
  expect(keys.map(key => key.length)).toEqual([43, 43]);
  expect(asked.length).toBeGreaterThan(15);
  expect(asked.filter(text => keys.some(key => text.includes(key)))).toHaveLength(0);
  await page.getByRole("button", { name: "Send the letter to both families" }).click();
  await expect(page.getByText("The letter is with both families.")).toBeVisible();
});
