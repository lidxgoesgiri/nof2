import { expect, test, type Locator, type Page } from "@playwright/test";
import { ask, BOY, changed, child, fits, GIRL, inSight, letter, lookAgain, marigold, press, question, room, says, send, takeBack, tick, WAY } from "./story.ts";

// The rooms of a family's home: what a parent finds there, and what the page does when something goes another way.
const bar = (page: Page) => page.locator(".act"), ticked = (page: Page) => page.getByRole("checkbox", { checked: true }), marked = (page: Page) => page.getByRole("checkbox", { name: / from / });
const guide = (page: Page) => page.getByRole("complementary", { name: "Demo guide" });
const talks = (page: Page) => expect(page.getByPlaceholder("Type a request…")).toBeVisible();

/** The page that a parent can take along to the doctor. */
const sheet = (page: Page) => page.getByRole("article", { name: "A page for the doctor" });

test("from the front page to the parent's own letter in fourteen presses", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Open the demo" }).first().click();
  for (const step of WAY) await press(page, step);
  await expect(page.getByRole("heading", { name: "A letter from the Dahlia registry" })).toBeVisible();
  await expect(page).toHaveURL("http://localhost:4101/#letters");
  expect(1 + WAY.length).toBe(14);
});

test("nothing is ticked before somebody ticks it, and the page says what is still missing", async ({ page }) => {
  await page.goto("/#question");
  await expect(page.getByRole("checkbox", { name: "Fern" })).toBeVisible();
  await expect(ticked(page)).toHaveCount(0);
  const says = async (words: string, can = false) => { await expect(bar(page).getByRole("status")).toHaveText(words); await expect(bar(page).getByRole("button")).toBeEnabled({ enabled: can }); };
  await says("Tick at least 4 signs and one registry first.");
  await tick(page, GIRL.slice(0, 4));
  await says("4 signs ticked. Tick at least one registry.", true);
  await tick(page, ["Fern"]);
  await says("Fern needs 5 signs. You ticked 4.");
  await page.getByRole("checkbox", { name: "Fern" }).uncheck();
  await tick(page, ["Aster"]);
  await says("4 signs to 1 registry", true);
  // This child has thirteen signs on its list, one more than a question holds.
  const signs = page.locator(".signs-of").getByRole("checkbox");
  await expect(signs).toHaveCount(13);
  for (const sign of await signs.all()) await sign.check();
  await says("A question holds at most 12 signs. You ticked 13.");
  await signs.last().uncheck();
  await says("12 signs to 1 registry", true);
});

for (const [width, height] of [[1440, 900], [393, 659]] as const) test(`once enough signs are ticked, one button leads to the registries at ${width} × ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/#question");
  await press(page, "Find the signs in this story");
  await press(page, "Tick the 7 marked signs");
  const lead = page.getByRole("button", { name: "Choose the registries" }), heading = page.getByRole("heading", { name: "The registries" });
  await expect.poll(() => inSight(lead)).toBe(true);
  await lead.press("Enter");
  await expect(heading).toBeFocused();
  await expect.poll(() => inSight(heading)).toBe(true);
  await expect.poll(() => inSight(page.getByRole("button", { name: "Tick all 6 registries" }))).toBe(true);
  // From here on the table asks, so the one colour that waits for a person is there.
  await expect.poll(() => marigold(page)).toEqual(["Tick all 6 registries"]);
  await press(page, "Tick all 6 registries");
  await expect(lead).toHaveCount(0);
  await expect.poll(() => marigold(page)).toEqual(["Ask 6 registries about 7 signs"]);
});

test("registries can be chosen by what they share, and a double click counts once", async ({ page }) => {
  await page.goto("/#question");
  await child(page, "A child from a paper, PMID 24613577");
  // After the first click "Untick all" stands in the same place.
  await page.getByRole("button", { name: "Tick all 9 signs" }).dblclick();
  await says(page, "9 signs are ticked.");
  // The paper opens beside this page. Whoever comes back from it finds what they ticked.
  await page.context().route("https://pubmed.ncbi.nlm.nih.gov/**", route => route.fulfill({ contentType: "text/html", body: "The paper" }));
  const paper = page.waitForEvent("popup");
  await page.locator("main").getByRole("link", { name: "PubMed 24613577 (opens in a new tab)" }).click();
  await expect(await paper).toHaveURL("https://pubmed.ncbi.nlm.nih.gov/24613577/");
  await expect(ticked(page)).toHaveCount(9);
  await press(page, "Tick the 5 that share with nobody outside");
  await says(page, "5 registries are ticked.");
  await expect(page.getByRole("checkbox", { name: "Aster" })).not.toBeChecked();
  await expect(page.getByRole("row", { name: /^Aster/ }).getByText("different from the others")).toHaveCount(2);
  await press(page, "Tick all 6 registries");
  await says(page, "6 registries are ticked.");
  await press(page, "Untick all signs");
  await press(page, "Untick all registries");
  await expect(ticked(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Untick all registries" })).toBeDisabled();
});

test("every room has an address, Back leaves one room, and a room begins at its top", async ({ page }) => {
  await page.goto("/#question");
  const at = (name: string) => expect(page.locator("main").getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await at("The signs");
  await page.evaluate(() => scrollTo(0, 500));
  await room(page, "Wishes");
  await at("Your wishes for a first contact");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.getByRole("link", { name: "Wishes" })).toHaveAttribute("aria-current", "page");
  await room(page, "Letters");
  await at("Letters");
  // The skip link leads into the room that is open. It is no other room, and the address stays.
  await page.getByRole("link", { name: "Skip to the content" }).press("Enter");
  await expect(page.locator("#content")).toBeFocused();
  await expect(page).toHaveURL(/#letters$/);
  await at("Letters");
  await page.goBack();
  await page.goBack();
  await at("Your wishes for a first contact");
  await page.goBack();
  await at("The signs");
  await page.goto("about:blank");
  await page.goto("/#sent");
  await expect(page.getByText("No question sent yet. Tick signs and registries under New question.")).toBeVisible();
});

test("before the signs go, the question shows by which wishes the page answers later, and the parent can change them first", async ({ page }) => {
  await page.goto("/#question");
  await tick(page, [...GIRL.slice(0, 4), "Aster"]);
  await press(page, "Ask 1 registry about 4 signs");
  const words = letter(page).getByText("this page answers for you by this list, and does not ask you again."), told = letter(page).locator("dl > div"), tellsFirst = told.filter({ hasText: "What they tell first" });
  await expect(words).toContainText("This demo filled it in to begin with. To change it, press Don't send and open Wishes.");
  await expect(told).toHaveCount(6);
  await expect(tellsFirst).toHaveText(/^What they tell first\s*Only the signs the children share; Parents' first names too$/);
  await press(page, "Don't send");
  await room(page, "Wishes");
  await press(page, "Choice 2 Parents' first names too");
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
  await room(page, "New question");
  await press(page, "Ask 1 registry about 4 signs");
  await expect(tellsFirst).toHaveText(/^What they tell first\s*Only the signs the children share$/);

  // Nobody can write to a family behind a paper, so there is nothing to answer.
  await press(page, "Don't send");
  await child(page, "A child from a paper, PMID 24613577");
  await press(page, "Tick all 9 signs");
  await tick(page, ["Aster"]);
  await press(page, "Ask 1 registry about 9 signs");
  await expect(letter(page).getByRole("listitem")).toHaveCount(9 + 3);
  await expect(words).toHaveCount(0);
  await expect(told).toHaveCount(0);
});

for (const [width, height] of [[1440, 900], [1366, 641], [1280, 720], [1024, 768], [768, 1024]] as const) test(`the signs, the wishes and the yes are in sight at once at ${width} × ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 7 signs");
  for (const one of [...await letter(page).getByRole("listitem").all(), ...await letter(page).locator("dl > div").all(), letter(page).getByRole("button", { name: "Send the signs" })]) await expect.poll(() => inSight(one), (await one.textContent())!).toBe(true);
});

for (const [width, height] of [[393, 659], [360, 640], [320, 568]] as const) test(`where the wishes have no room beside the signs, the yes comes after them, at ${width} × ${height}`, async ({ page }) => {
  const written: string[] = [];
  page.on("request", request => { if (request.method() === "PUT") written.push(request.url()); });
  await page.setViewportSize({ width, height });
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 7 signs");
  const yes = letter(page).locator(".main"), wishes = letter(page).getByRole("heading", { name: "Your wishes for a first contact" });
  await expect(yes).toHaveText("Next: your wishes");
  // A finger that taps twice sends nothing.
  await yes.dblclick();
  await expect(wishes).toBeFocused();
  await expect.poll(() => inSight(wishes)).toBe(true);
  await expect(yes).toHaveText("Send the signs");
  if (width > 360) expect(await inSight(letter(page).locator("dl > div").last()), "the whole list is in sight").toBe(true);
  expect(written).toEqual([]);
  await yes.click();
  await says(page, "All 6 registries have it, sealed.");
  expect(written).toHaveLength(1);

  // Whoever reads to the end by themselves is not sent there again. A window that is turned has the yes at the end of everything.
  await takeBack(page, "A1");
  for (const read of [() => letter(page).locator("dl > div").last().scrollIntoViewIfNeeded(), () => page.setViewportSize({ width: 740, height: width })]) {
    await room(page, "New question");
    await press(page, "Ask 6 registries about 7 signs");
    await expect(yes).toHaveText("Next: your wishes");
    await read();
    await expect(yes).toHaveText("Send the signs");
    await press(page, "Don't send");
    await page.setViewportSize({ width, height });
  }
});

test("without a yes nothing leaves the page, and the ticks stay", async ({ page }) => {
  const written: string[] = [];
  page.on("request", request => { if (request.method() === "PUT") written.push(request.url()); });
  await page.goto("/#question");
  await tick(page, [...GIRL.slice(0, 4), "Aster"]);
  await press(page, "Ask 1 registry about 4 signs");
  // It opens on its heading, so a stray Enter presses nothing.
  await page.keyboard.press("Enter");
  await expect(letter(page).getByRole("listitem")).toHaveText([...GIRL.slice(0, 4), "The story", "Every name", "Where the family lives", "Your list of wishes"]);
  await expect(letter(page).getByText("To Aster, under the rules shown on this page. In this demo nobody can read them after 72 hours.")).toBeVisible();
  await letter(page).getByRole("button", { name: "Don't send" }).click();
  await says(page, "Nothing was sent. Your ticks are still here.");
  await press(page, "Close this message");
  await press(page, "Ask 1 registry about 4 signs");
  await page.keyboard.press("Escape");
  await says(page, "Nothing was sent. Your ticks are still here.");
  await expect(ticked(page)).toHaveCount(5);
  expect(written).toEqual([]);
});

for (const [width, height] of [[1440, 900], [1366, 641], [375, 812], [360, 640]] as const) test(`once the question is sent, the next step of the demo is in sight at ${width} × ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/#question");
  await ask(page, GIRL);
  const sit = page.getByRole("button", { name: "Sit at Dahlia's desk" });
  await expect(sit).toBeInViewport({ ratio: 1 });
  expect(await sit.evaluate(one => { const { x, y, width, height } = one.getBoundingClientRect(); return [scrollY, one.contains(document.elementFromPoint(x + width / 2, y + height / 2))]; }), "nobody scrolled, and nothing lies on it").toEqual([0, true]);
});

test("what happens next stands under the envelopes, and is the same whether a child is close or not", async ({ page }) => {
  await page.goto("/#question");
  const next = (name: string) => question(page, name).getByRole("region", { name: "What happens next" });
  // Dahlia has a child with these signs.
  await ask(page, GIRL);
  await expect(next("A1").getByRole("listitem")).toHaveText([
    "Each registry compares your signs with the children on its list, now and whenever a child joins.",
    "A coordinator there reads them only when a child is close, and decides. You are not told, because that would say something about another child.",
    "A letter comes here, under Letters, if it leads to a first contact. This page settles its terms by your Wishes, and does not ask you again.",
  ]);
  await expect(next("A1")).toContainText("Until a letter comes, “Received” is all that a registry says, whether a child is close or not.");
  const close = await next("A1").innerText();
  // Nobody has a child with these.
  await room(page, "New question");
  await child(page, "Made-up boy, nine years old");
  await ask(page, BOY);
  expect(await next("A2").innerText()).toBe(close);
});

test("while a family waits, one page can go along to the doctor, and nothing else is printed with it", async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { document.title = "printing"; }; });
  await page.goto("/#question");
  // As many signs as a question can hold.
  const signs = page.locator(".signs-of").getByRole("checkbox");
  await expect(signs).toHaveCount(13);
  for (const sign of (await signs.all()).slice(0, 12)) await sign.check();
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 12 signs");
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  await press(page, "Show a page for the doctor");
  await expect(sheet(page).getByRole("row")).toHaveCount(1 + 12);
  await expect(sheet(page).getByRole("row", { name: /^Decreased ability to sweat/ })).toHaveText(/^Decreased ability to sweat\s*Hypohidrosis\s*HP:0000966$/);
  await expect(sheet(page)).toContainText("Made-up girl, five years old");
  await expect(sheet(page)).toContainText("It is a list and not a diagnosis.");
  await expect(sheet(page).getByRole("heading", { name: "Do you know a more exact name?" })).toBeVisible();
  await expect(sheet(page).getByRole("listitem")).toHaveText([/^Aster\s*localhost:4103$/, /^Birch\s*localhost:4104$/, /^Cedar\s*localhost:4105$/, /^Dahlia\s*localhost:4106$/, /^Elm\s*localhost:4107$/, /^Fern\s*localhost:4108$/]);
  // No letter has come, and the page keeps quiet about that.
  await expect(sheet(page)).not.toContainText(/another child|other family|letter/i);

  await press(page, "Print this page");
  await expect(page).toHaveTitle("printing");
  await page.emulateMedia({ media: "print" });
  const lines = async (one: Locator) => (await one.innerText()).split("\n").map(words => words.trim()).filter(Boolean), printed = await lines(page.locator("body")), own = await lines(sheet(page));
  expect(printed.slice(0, own.length)).toEqual(own);
  expect(printed.slice(own.length)).toEqual([expect.stringMatching(/^This service uses the Human Phenotype Ontology \(release /)]);
  // The room to write in is only on paper, and what the parent does with it is only on the screen.
  await expect(sheet(page).locator(".room-to-write")).toBeVisible();
  expect(own.join(" ")).not.toMatch(/Print this page|In this demo/);
  await page.emulateMedia({ media: null });
  for (const format of ["A4", "Letter"]) {
    await press(page, "Print this page");
    const pdf = (await page.pdf({ format })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page\b(?!s)/g), format).toHaveLength(1);
  }

  // The browser says that it is done, and the page is a page again.
  await expect(page.locator("body")).not.toHaveClass(/doctor-only/);
  await press(page, "Hide the page for the doctor");
  await expect(sheet(page)).toHaveCount(0);
});

test("on a phone the page for the doctor comes into sight when it opens", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto("/#question");
  await ask(page, GIRL);
  // What the registries hold stands open above it, and is longer than the window.
  await press(page, "See what each registry holds of A1");
  await expect(page.getByRole("table", { name: /^What each registry holds/ })).toBeInViewport();
  await press(page, "Show a page for the doctor");
  await expect.poll(() => inSight(sheet(page).getByRole("heading", { name: "A page for the doctor" }))).toBe(true);
  await expect(page.getByRole("button", { name: "Hide the page for the doctor" })).toBeFocused();
});

test("a child from a paper has no doctor to visit", async ({ page }) => {
  await page.goto("/#question");
  await child(page, "A child from a paper, PMID 24613577");
  await press(page, "Tick all 9 signs");
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 9 signs");
  await send(page);
  await expect(question(page, "A1").getByRole("region", { name: "What happens next" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show a page for the doctor" })).toHaveCount(0);
});

test("a question goes to the registries its dialog named, and to no other one that comes back meanwhile", async ({ page }) => {
  let away = false;
  await page.route("**/api/v1/registries*", changed(({ registries }) => ({ registries: registries.map((one: any) => one.id === "reg-1" && away ? { ...one, reachable: false, policy: null } : one) })));
  await page.goto("/#question");
  await ask(page, GIRL);
  await takeBack(page, "A1");
  away = true;
  await page.goto("about:blank");
  await page.goto("/#question");
  await press(page, "Ask 5 registries about 7 signs");
  await expect(letter(page).getByText("To Birch, Cedar, Dahlia, Elm, Fern, under the rules shown on this page.")).toBeVisible();
  // Aster was asked before, so its tick comes back with it, behind the dialog.
  away = false;
  await lookAgain(page);
  await expect(page.locator("#registry-reg-1")).toBeChecked();
  const sent = page.waitForRequest(request => request.method() === "PUT");
  await send(page);
  expect((await sent).postDataJSON().registries.map(({ id }: { id: string }) => id)).toEqual(["reg-2", "reg-3", "reg-4", "reg-5", "reg-6"]);
});

for (const [width, height] of [[1366, 641], [390, 664], [375, 667], [360, 640]] as const) test(`who gets the signs is in sight beside the yes, also in a window of ${width} × ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 7 signs");
  await expect(letter(page).getByText("To Aster, Birch, Cedar, Dahlia, Elm, Fern, under the rules shown on this page.")).toBeInViewport({ ratio: 1 });
  await expect(letter(page).getByRole("button", { name: width > 900 ? "Send the signs" : "Next: your wishes" })).toBeInViewport({ ratio: 1 });
});

test("the skip link leaves the address of the room, so loading the page again opens the same one", async ({ page }) => {
  for (const [url, room] of [["/#sent", "Sent"], ["http://localhost:4102/#wishes", "Wishes"]] as const) {
    await page.goto(url);
    const tab = page.getByRole("navigation", { name: "This home" }).getByRole("link", { name: room });
    await expect(tab).toHaveAttribute("aria-current", "page");
    await page.locator("a.skip.work").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#content")).toBeFocused();
    await expect(page).toHaveURL(new RegExp(url.slice(url.indexOf("#"))));
    await page.reload();
    await expect(tab).toHaveAttribute("aria-current", "page");
  }
});

test("a press that has to wait says so, and pressing again adds nothing", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  let go = () => {};
  const held = new Promise<void>(done => { go = done; }), asking = page.getByRole("dialog", { name: "Take this question back?" });
  await page.route("**/seen", async route => { await held; await route.continue(); });
  await press(page, "See what each registry holds of A1");
  for (let n = 0; n < 3; n += 1) await press(page, "Take A1 back");
  await says(page, "The page is still busy with the last step. This one comes next.");
  go();
  await expect(asking).toHaveCount(1);
  await asking.getByRole("button", { name: "Keep it" }).click();
  await expect(asking).toHaveCount(0);
  await says(page, "Nothing changed.");
});

test("a step that took long takes its excuse away when it is done", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  let go = () => {};
  const held = new Promise<void>(done => { go = done; });
  await page.route("**/seen", async route => { await held; await route.continue(); });
  await press(page, "See what each registry holds of A1");
  await says(page, "Still working. This can take up to 15 seconds.");
  go();
  await expect(page.getByRole("table", { name: /^What each registry holds/ })).toBeVisible();
  await says(page, "");
});

test("a question that could not be sent stays on the page, and sending it again makes only one", async ({ page }) => {
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  // The question gets through. Its answer does not.
  await page.route("**/api/v1/asks/*", async route => { await route.fetch(); await route.abort(); });
  await press(page, "Ask 6 registries about 7 signs");
  await send(page);
  const failed = "Nothing changed on this page. This site did not answer. Check your connection and press the button again.";
  await expect(bar(page)).toContainText(failed);
  await says(page, failed);
  await expect(page.locator(".news"), "it is written once").toHaveCSS("opacity", "0");
  await expect(ticked(page)).toHaveCount(13);
  await page.unroute("**/api/v1/asks/*");
  await press(page, "Ask 6 registries about 7 signs");
  await send(page);
  await says(page, "All 6 registries have it, sealed.");
  await expect(page.locator("main").getByRole("article")).toHaveCount(1);
});

test("the guide knows the script of the demo, and leaves a question alone that does not follow it", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL.slice(0, 5));
  await expect(guide(page)).toContainText("This story is made to go on at Dahlia's desk, with exactly the 7 marked signs.");
  await expect(guide(page)).toContainText("Only this guide knows that. A real family's page never does.");
  await expect(page.getByRole("button", { name: /^Sit at/ })).toHaveCount(0);
  await guide(page).getByText("Other desks").click();
  await expect(guide(page).getByRole("button", { name: /'s desk$/ })).toHaveCount(6);
  await guide(page).getByRole("button", { name: "Take A1 back" }).click();
  await page.getByRole("dialog", { name: "Take this question back?" }).getByRole("button", { name: "Take it back" }).click();
  await expect(question(page, "A1").getByText(/ deleted it\.$/)).toHaveCount(6);
  await expect(guide(page)).toHaveCount(0);
});

test("the guide's desk opens when the question has arrived there, and the page says when all have it", async ({ page }) => {
  const late = (one: any) => one.registry_id === "reg-4" ? { ...one, state: "waiting" } : one;
  await page.route("**/api/v1/asks/*", changed(asked => ({ ...asked, envelopes: asked.envelopes.map(late) })));
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 7 signs");
  await send(page);
  await says(page, "Your question is on its way. Its state is under Sent.");
  await expect(question(page, "A1").getByText(/ has it, sealed\.$/)).toHaveCount(5);
  await expect(question(page, "A1").getByText("Dahlia did not get it yet. This page keeps trying.")).toHaveCount(1);
  const sit = page.getByRole("button", { name: "Sit at Dahlia's desk" });
  await expect(sit).toBeDisabled();
  await expect(bar(page)).toContainText("Dahlia does not have the question yet. This page keeps trying.");
  await lookAgain(page);
  await says(page, "All 6 registries have it, sealed.");
  await expect(sit).toBeEnabled();
});

test("a page that somebody comes back to no longer says that it opens another one", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await page.route("http://localhost:4106/**", route => route.abort("aborted"));
  await press(page, "Sit at Dahlia's desk");
  await says(page, "Opening the other page…");
  // The browser kept the page as it was and shows it again.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await says(page, "");
});

test("a child with an open question cannot ask another one, and the page says what to do", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await room(page, "New question");
  await expect(bar(page)).toContainText("A1 is with 6 registries. Take it back before you ask again.");
  await expect(page.getByRole("checkbox", { disabled: true })).toHaveCount(19);
  await expect(ticked(page)).toHaveCount(13);
  await child(page, "Made-up boy, nine years old");
  await expect(bar(page)).toContainText("Tick at least 4 signs and one registry first.");
  await child(page, "Made-up girl, five years old");
  await bar(page).getByRole("link", { name: "See A1" }).click();
  await takeBack(page, "A1");
  await room(page, "New question");
  await expect(page.getByRole("button", { name: "Ask 6 registries about 7 signs" })).toBeEnabled();
});

test("each marked sign points at its own words in the story", async ({ page }) => {
  await page.goto("/#question");
  await press(page, "Find the signs in this story");
  await says(page, "The assistant marked 7 signs. Tick the ones that are right.");
  await expect(page.locator(".story q")).toHaveCount(7);
  await expect(page.getByRole("heading", { name: "Other signs you can tick" })).toBeVisible();
  const under = (selector: string) => page.locator(selector).evaluateAll(all => all.map(one => { const { left, right, bottom } = one.getBoundingClientRect(); return [Math.round(left), Math.round(right), Math.round(bottom)]; }));
  await page.getByRole("checkbox", { name: /^Tremor/ }).hover();
  await expect(page.locator(".lines .hot").first()).toBeAttached();
  // The heavier line lies under the words this sign came from, and under no others.
  const [words] = await under(".story q:text('her hands shake')"), lines = await under(".lines .hot");
  for (const [left, right] of lines) expect(left! >= words![0]! - 1 && right! <= words![1]! + 1).toBe(true);
  await page.getByRole("checkbox", { name: /^Unsteady walk/ }).focus();
  await expect(page.locator(".lines .hot")).not.toHaveCount(0);
  expect(await under(".lines .hot")).not.toEqual(lines);
});

test("nobody has to wait for the assistant, and one that marks nothing says so", async ({ page }) => {
  let fail = () => {};
  const failed = new Promise<void>(done => { fail = done; });
  await page.route("**/api/llm/**", async route => { await failed; await route.abort(); });
  await page.goto("/#question");
  await talks(page);
  await press(page, "Find the signs in this story");
  const reading = page.getByRole("button", { name: "Reading the story…" });
  await expect(reading).toHaveAttribute("aria-busy", "true");
  await tick(page, GIRL.slice(0, 5));
  await press(page, "Tick all 6 registries");
  await expect(page.getByRole("button", { name: "Ask 6 registries about 5 signs" })).toBeEnabled();
  await expect(reading).toHaveAttribute("aria-busy", "true");
  fail();
  await says(page, "The assistant could not mark the signs. Read the list and tick them yourself.");
  await expect(ticked(page)).toHaveCount(11);
});

test("without the assistant the button that needs it says what to do instead", async ({ page }) => {
  await page.route("**/runtime/**", route => route.abort());
  await page.goto("/#question");
  await press(page, "Find the signs in this story");
  await says(page, "The assistant could not mark the signs. Read the list and tick them yourself.");
});

test("a sign somebody stands on keeps the focus when the assistant marks it", async ({ page }) => {
  await page.goto("/#question");
  await talks(page);
  await page.getByRole("button", { name: "Find the signs in this story" }).evaluate((button: HTMLElement) => button.click());
  const tremor = page.getByRole("checkbox", { name: /^Tremor/ });
  await tremor.focus();
  await expect(marked(page)).toHaveCount(7);
  await expect(tremor).toBeFocused();
  await expect(tremor).not.toBeChecked();
});

test("a registry that changed its rules turns the question down until the parent has read the new ones", async ({ page }) => {
  let new_rules = false;
  await page.route("**/api/v1/registries*", changed(({ registries }) => ({ registries: registries.map((one: any) => one.id === "reg-4" && new_rules ? { ...one, policy: { ...one.policy, version: "1f2e3d4c", facts: { ...one.policy.facts, keeps_question_days: 365 } } } : one) })));
  await page.route("**/api/v1/asks/*", changed(asked => { new_rules = true; return { ...asked, envelopes: asked.envelopes.map((one: any) => one.registry_id === "reg-4" ? { ...one, state: "refused", refusal: "policy-changed" } : one) }; }));
  await page.goto("/#question");
  await tick(page, GIRL);
  await press(page, "Tick all 6 registries");
  await press(page, "Ask 6 registries about 7 signs");
  await send(page);
  const asked = question(page, "A1");
  await expect(asked.getByText("Dahlia changed its rules after you read them. Read the new rules, then agree or leave it.")).toBeVisible();
  await expect(asked.getByRole("link", { name: /^Read all rules of Dahlia/ })).toHaveAttribute("href", "http://localhost:4106");
  await room(page, "New question");
  await expect(page.getByRole("row", { name: /^Dahlia/ }).locator(".changed")).toHaveText(/^1 year/);
  await room(page, "Sent");
  await press(page, "Agree to the new rules of Dahlia");
  await says(page, "Dahlia was asked again.");
  await expect(asked.getByText("Dahlia has it, sealed.")).toHaveCount(1);
});

test("what a registry calls itself is shown as it is written, also when it is long or looks like markup", async ({ page }) => {
  const name = "<b>Rare</b> & Undiagnosed Children";
  await page.route("**/api/v1/registries*", changed(({ registries }) => ({ registries: registries.map((one: any) => one.id === "reg-3" ? { ...one, name } : one) })));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/#question");
  await tick(page, [...GIRL.slice(0, 4), name]);
  await press(page, "Ask 1 registry about 4 signs");
  await expect(letter(page).getByText(`To ${name}, under the rules shown on this page.`)).toBeVisible();
  await send(page);
  await expect(question(page, "A1").getByText(`${name} has it, sealed.`)).toHaveCount(1);
  await expect(page.locator("main b b")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("registries that are all away leave one sentence, and the page asks them again", async ({ page }) => {
  await page.route("**/api/v1/registries*", changed(({ registries }) => ({ registries: registries.map((one: any) => ({ ...one, reachable: false, policy: null })) })));
  await page.goto("/#question");
  await expect(page.getByRole("heading", { name: "The registries do not answer right now." })).toBeVisible();
  await page.unroute("**/api/v1/registries*");
  await lookAgain(page);
  await expect(page.getByRole("checkbox", { name: "Aster" })).toBeVisible();
});

test("whoever comes back finds the page reading, not empty", async ({ page }) => {
  await page.goto("/#question");
  await ask(page, GIRL);
  await page.route(/\/api\/v1\/(asks|letters|registries)$/, async route => { await new Promise(done => setTimeout(done, 1_200)); await route.continue(); });
  await page.reload();
  await expect(page.getByText("Reading your questions…")).toBeVisible();
  await expect(page.getByText("No question sent yet.")).toHaveCount(0);
  await expect(question(page, "A1")).toBeVisible();
  await page.goto("about:blank");
  await page.goto("/#letters");
  await expect(page.getByText("Looking for letters…")).toBeVisible();
  await expect(page.getByText("No letter yet.")).toBeVisible();
});

test("wishes that could not be kept stay on the page", async ({ page }) => {
  await page.goto("/#wishes");
  await press(page, "French");
  await page.route("**/api/v1/contact-terms/*", route => route.abort());
  await press(page, "Keep these wishes");
  await expect(bar(page)).toContainText("Your wishes were not kept. This site did not answer. Press Keep these wishes again.");
  await expect(page.getByRole("button", { name: "Choice 3 French" })).toHaveAttribute("aria-pressed", "true");
  await page.unroute("**/api/v1/contact-terms/*");
  await press(page, "Keep these wishes");
  await says(page, "Your wishes are kept.");
});

test("one thing at a time asks for the parent", async ({ page }) => {
  await page.goto("/#question");
  await expect.poll(() => marigold(page)).toEqual(["Find the signs in this story"]);
  await press(page, "Find the signs in this story");
  await expect.poll(() => marigold(page)).toEqual(["Tick the 7 marked signs"]);
  await press(page, "Tick the 7 marked signs");
  await expect.poll(() => marigold(page)).toEqual(["Choose the registries"]);
  await press(page, "Tick all 6 registries");
  await expect.poll(() => marigold(page)).toEqual(["Ask 6 registries about 7 signs"]);
  // Somebody who ticked enough by hand is not sent back to the list.
  await page.getByRole("checkbox", { name: /^Tremor/ }).uncheck();
  await expect.poll(() => marigold(page)).toEqual(["Ask 6 registries about 6 signs"]);
  await tick(page, []);
  await page.getByRole("checkbox", { name: /^Tremor/ }).check();
  await press(page, "Ask 6 registries about 7 signs");
  await send(page);
  await expect.poll(() => marigold(page)).toEqual(["Sit at Dahlia's desk"]);
  await room(page, "Wishes");
  await expect.poll(() => marigold(page)).toEqual([]);
  await press(page, "French");
  await expect.poll(() => marigold(page)).toEqual(["Keep these wishes"]);
});

for (const width of [1440, 1200, 1024, 900, 640, 375, 320]) test(`every room fits a window of ${width} px, and a finger finds every control`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#question");
  await press(page, "Find the signs in this story");
  await says(page, "The assistant marked 7 signs. Tick the ones that are right.");
  await fits(page, "New question");
  for (const step of ["Tick the 7 marked signs", "Tick all 6 registries", "Ask 6 registries about 7 signs"]) await press(page, step);
  await send(page);
  await press(page, "See what each registry holds of A1");
  await expect(page.getByRole("table", { name: /^What each registry holds/ })).toBeVisible();
  await press(page, "Show a page for the doctor");
  await page.getByText("Other desks").click();
  await fits(page, "Sent");
  await room(page, "New question");
  await fits(page, "New question, locked");
  await room(page, "Wishes");
  await press(page, "French");
  await fits(page, "Wishes");
  await room(page, "Letters");
  await fits(page, "Letters");
});

test("on a phone the story folds, and what a registry holds opens line by line", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/#question");
  const whole = page.getByRole("button", { name: "Read the whole story" }), tall = async () => (await page.locator(".story").boundingBox())!.height, folded = await tall();
  await expect(whole).toHaveAttribute("aria-expanded", "false");
  // Until something is ticked, nothing covers the page but the assistant's bar.
  await expect(bar(page)).toBeHidden();
  await whole.click();
  expect(await tall()).toBeGreaterThan(folded + 100);
  await expect(page.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
  await ask(page, GIRL);
  await press(page, "See what each registry holds of A1");
  const row = page.getByRole("row", { name: /^Aster/ }), more = row.getByRole("button", { name: "More about what Aster holds" });
  await expect(row.getByText("7 signs and no name")).toBeVisible();
  await expect(row.getByText("Under rules")).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(row.getByRole("cell").nth(1)).toHaveText(/^[0-9a-f]{8}$/);
  await expect(row.getByRole("cell").nth(1)).toBeVisible();
});
