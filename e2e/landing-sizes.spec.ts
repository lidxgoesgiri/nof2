import { expect, test, type Page } from "@playwright/test";

// The front page in windows of many sizes. In each of them nothing touches, nothing leaves its box, and the main scene always has exactly one sentence to read.

const SIZES = [
  [1440, 900], [1366, 768], [1366, 641], [1536, 730], [1800, 900], [1920, 911], [1920, 1080], [2560, 1305], [1280, 720], [1200, 800], [1024, 768], [1440, 600], [905, 984],
  [890, 984], [768, 1024], [700, 800], [600, 960], [603, 656], [700, 700], [430, 932], [430, 798], [412, 732], [390, 750], [390, 664], [375, 812], [360, 800], [360, 740], [360, 640],
  // These are too small for a scene that moves with the page: small phones, phones held sideways, and a page at 200 or 400 % zoom.
  [320, 740], [320, 568], [812, 375], [740, 360], [720, 450], [683, 384], [640, 512], [320, 256],
] as const;
const canMove = (width: number, height: number) => width >= 900 ? height >= 560 : width >= 360 && height >= 620;

/** What the checks below use in the page. */
const ruler = () => {
  type Box = { left: number, right: number, top: number, bottom: number };
  const box = (one: Element) => one.getBoundingClientRect(), $ = (selector: string, from: ParentNode = document) => from.querySelector<HTMLElement>(selector)!, $$ = (selector: string, from: ParentNode = document) => [...from.querySelectorAll<HTMLElement>(selector)];
  const wait = (ms = 0) => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, ms))));
  /** The lines of a text as they are seen, without the room above and below the letters. */
  const text = (one: Element): Box[] => {
    const range = document.createRange(), size = parseFloat(getComputedStyle(one).fontSize);
    range.selectNodeContents(one);
    return [...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1).map(({ left, right, top, bottom, height }) => { const spare = Math.max(0, (height - 1.05 * size) / 2); return { left, right, top: top + spare, bottom: bottom - spare }; });
  };
  const seen = (one: Element) => { for (let at: Element | null = one; at; at = at.parentElement) { const { display, opacity, clipPath } = getComputedStyle(at); if (display === "none" || clipPath === "inset(50%)" || Number(opacity) < .5) return false; } return true; };
  const touch = (a: Box, b: Box, gap = 0) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
  const inside = (a: Box, b: Box, gap = 1) => a.left >= b.left - gap && a.right <= b.right + gap && a.top >= b.top - gap && a.bottom <= b.bottom + gap;
  const name = (one: Element) => one.textContent!.trim().slice(0, 34), opacity = (one: Element) => Number(getComputedStyle(one).opacity);
  /** Where the assistant's bar begins. */
  const low = () => box($(".base")).top;
  /** Scrolls a scene that stands still while the page moves on to one point of it. */
  const goTo = async (id: string, p: number) => {
    const scene = $(`#${id}`), track = $(".track", scene) ?? scene;
    scrollTo({ top: box(track).top + scrollY - parseFloat(getComputedStyle($(".stage", track)).top) + p * (track.offsetHeight - $(".stage", track).offsetHeight), behavior: "instant" });
    await new Promise(requestAnimationFrame);
  };
  const moves = (selector: string) => getComputedStyle($(selector)).position === "sticky";
  return { box, $, $$, wait, text, seen, touch, inside, name, opacity, low, goTo, moves };
};
type Ruler = ReturnType<typeof ruler>;
declare global { interface Window { ruler: Ruler } }

const open = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(`window.ruler = (${ruler})()`);
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Message to the assistant" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {}));
};

/** The first view, and what holds for the whole page. */
const firstView = () => {
  const { box, $, $$, low, seen, name } = window.ruler, bad: string[] = [], wide = innerWidth >= 900;
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`the page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth} px`);
  // A window that is lower than this shows the first line and the button, and the houses below them.
  if (innerHeight >= 600 && box($(wide ? ".hero .strip" : ".hero .street")).bottom > low() + 1) bad.push("the houses reach below the assistant's bar");
  if (innerHeight >= 320 && box($(".hero .btn.main")).bottom > low()) bad.push("the button is not in the first view");
  for (const one of $$(".landing *")) if (seen(one) && one.checkVisibility() && !one.closest("svg") &&[...one.childNodes].some(({ nodeType, textContent }) => nodeType === Node.TEXT_NODE && textContent!.trim()) && parseFloat(getComputedStyle(one).fontSize) < 15) bad.push(`"${name(one)}" is ${getComputedStyle(one).fontSize} small`);
  return bad;
};

/** Walks through the main scene in steps of one hundredth. */
const mainScene = async () => {
  const { box, $, $$, text, touch, opacity, low, goTo, moves, wait } = window.ruler, bad = new Set<string>(), length = $$(".caption").map(() => 0);
  if (!moves("#same .stage")) return { bad: [...bad], length, moved: false };
  const wide = innerWidth >= 900, scene = $("#same"), far = scene.offsetHeight - $(".stage", scene).offsetHeight, small = $$(".live .stop:not(.listed) .reg .paper");
  for (let step = 0; step <= 100; step++) {
    const p = step / 100;
    await goTo("same", p);
    const said = $$(".caption").filter(one => opacity(one) > .5), lines = said.flatMap(text), told = opacity($(".record")) > .1, roof = $$(".inside .roof").find(one => box(one).height > 1), chamber = box($(".chamber"));
    if (said.length !== 1) bad.add(`${said.length} sentences at ${p}`);
    for (const one of said) length[$$(".caption").indexOf(one)]! += far / 100;
    if (told) {
      if (lines.some(line => touch(line, chamber, -4))) bad.add(`the sentence and the record at ${p}`);
      // The roof is a triangle, so a sentence may stand beside its slope.
      if (roof) { const { left, bottom, width, height } = box(roof); for (const line of lines) for (const x of [line.left, line.right]) if (line.top < bottom && line.bottom - 8 > bottom - height * Math.max(0, 1 - Math.abs(x - left - width / 2) / (width / 2))) bad.add(`the sentence and the roof at ${p}`); }
      if (small.some(one => { const at = box(one.querySelector("rect")!); return wide ? lines.some(line => touch(line, at, 4)) : touch(at, chamber); })) bad.add(`the small envelopes at ${p}`);
      if (chamber.bottom > low() + 1) bad.add(`the record reaches ${Math.round(chamber.bottom - low())} px below the assistant's bar`);
    } else if ($$(".live .fly").some(one => opacity(one) > .5 && opacity(one.closest(".house")!.querySelector(".paper")!) <= .9 && lines.some(line => touch(line, box(one.firstElementChild!), -4)))) bad.add(`the sentence and a sheet at ${p}`);
    if (p < .57) {
      const row = box($(wide ? ".strip.kept" : ".street.live"));
      if (row.bottom > low() + 1) bad.add(`the street reaches ${Math.round(row.bottom - low())} px below the assistant's bar`);
      if ($$(".live .tag").filter(one => one.offsetParent).flatMap(text).some(line => $$(".live .reg").some(one => touch(line, box(one), -1)))) bad.add("a name and a roof");
    }
  }
  await wait();
  return { bad: [...bad], length: length.map(Math.round), moved: true };
};

/** All the other scenes, each at the moments when it holds the most. */
const otherScenes = async () => {
  const { box, $, $$, wait, text, seen, touch, inside, name, low, goTo, moves } = window.ruler, bad = new Set<string>(), wide = innerWidth >= 900;

  // The wall
  const wall = (still: boolean, last: boolean) => {
    const leaf = box($(".leaf")), title = [...text($(".cross h2")), ...text($(".cross .lead"))], tells = $$(".tell"), slips = $$(".comes .slip"), all = slips.map(box);
    for (const one of tells) if (text(one).some(line => !inside(line, leaf))) bad.add(`"${name(one)}" leaves the family's page`);
    tells.forEach((one, n) => { if (tells[n + 1] && text(one).some(line => text(tells[n + 1]!).some(next => touch(line, next, -3)))) bad.add(`"${name(one)}" runs into the next line`); });
    if (still || wide) for (const one of [$(".side.a"), $(".side.b"), ...(last ? slips : [])]) if (text(one).some(line => title.some(words => touch(words, line, 2)))) bad.add(`the title and "${name(one)}"`);
    if (last) slips.forEach((one, n) => {
      const at = all[n]!;
      if (all[n + 1] && touch(at, all[n + 1]!, 2)) bad.add(`the signs ${n + 1} and ${n + 2}`);
      if (wide ? at.left < box($(".wall")).right : !still && at.top < box($(".wall")).bottom) bad.add(`"${name(one)}" lies on the wall`);
      if (!still && at.bottom > low()) bad.add(`"${name(one)}" is below the assistant's bar`);
      if (one.scrollWidth > one.clientWidth + 1 || text(one).some(line => !inside(line, at, 2)) || at.right > innerWidth) bad.add(`"${name(one)}" does not fit`);
    });
    if (!still && leaf.bottom > low()) bad.add(`the family's page reaches ${Math.round(leaf.bottom - low())} px below the assistant's bar`);
  };
  if (moves(".cross .stage")) for (const p of [0, .3, .55, .97]) { await goTo("how", p); wall(false, p > .9); }
  else { $("#how").scrollIntoView({ behavior: "instant" }); await wait(); wall(true, true); }
  // On a phone the signs fall out of the wall, and none of them falls across the name of the side it comes to.
  if (moves(".cross .stage") && !wide) for (let p = 0; p <= 1; p += .05) {
    await goTo("how", p);
    const other = $(".side.b");
    for (const one of $$(".comes .slip")) {
      const { left, right, top, bottom } = box(one), out = Math.max(top, box(one.closest(".comes")!).top);
      if (bottom > out && text(other).some(line => touch(line, { left, right, top: out, bottom }))) bad.add(`"${name(one)}" falls across "${name(other)}"`);
    }
  }

  // The terms
  if (moves(".agree .stage")) for (const p of [.33, .47, .6, .97]) {
    await goTo("agree", p);
    const title = [...text($(".agree h2")), ...text($(".agree .lead"))], rows = $$(".deal p").map(box), homes = $$(".doors .house").map(box);
    const parts = [...$$(".deal p > span:first-child"), ...$$(".alt:not(.ghost) b").filter(seen), ...$$(".rather > span:last-child").filter(seen)].filter(one => one.textContent && box(one).left < innerWidth && box(one).right > 0);
    if (wide && rows.some(row => title.some(words => touch(words, row)))) bad.add("the title and the terms");
    // At .6 the refused slips are falling, across whatever lies below them.
    if (p !== .6) parts.forEach((one, n) => { for (const other of parts.slice(n + 1)) if (touch(box(one), box(other), -1)) bad.add(`"${name(one)}" and "${name(other)}" at ${p}`); if (box(one).right > innerWidth - 8) bad.add(`"${name(one)}" leaves the window at ${p}`); });
    for (const one of parts) { if (homes.some(home => touch(home, box(one), 4))) bad.add(`"${name(one)}" and a house at ${p}`); if (one.matches("b") && text(one).some(line => !inside(line, box(one), parseFloat(getComputedStyle(one).fontSize) * .2))) bad.add(`"${name(one)}" does not fit its slip`); }
    if (p === .97 && (!seen($(".yes")) || [...homes, ...rows].some(at => text($(".yes")).some(line => touch(line, at))))) bad.add("the yes is missing or touches something");
  } else { $(".packages").scrollIntoView({ block: "center", behavior: "instant" }); await wait(); if (!seen($(".packages")) || !seen($(".yes"))) bad.add("the still form of the terms is not complete"); }

  // A scene leaves as a whole. Its title stands in another box, which may not stay behind and lie on the words.
  for (const [id, scene] of [["how", ".cross"], ["agree", ".agree"]] as const) if (wide && moves(`${scene} .stage`)) {
    const track = $(`${scene} .track`), stage = $(".stage", track), apart = () => box($(`${scene} h2`)).top - box(stage).top;
    await goTo(id, .97);
    const before = apart();
    for (const px of [80, 240, 480]) {
      await goTo(id, 1 + px / (track.offsetHeight - stage.offsetHeight));
      if (Math.abs(apart() - before) > 1) bad.add(`the title of ${scene} is ${Math.round(apart() - before)} px off its place, ${px} px after the end`);
    }
  }

  // The four steps
  for (const card of $$(".steps li")) {
    card.scrollIntoView({ block: "center", behavior: "instant" });
    await wait();
    if (card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1) bad.add(`"${name($("h3", card))}" is ${card.scrollHeight - card.clientHeight} px too full`);
    if ([...text($("h3", card)), ...text($("p", card))].some(line => touch(line, box($(".art > *", card)), 4))) bad.add(`"${name($("h3", card))}" and its picture`);
  }
  if (moves(".steps li")) {
    // Just as far as the last card needs to lie down on the others.
    const last = $(".steps li:last-child");
    scrollBy({ top: box(last).top - parseFloat(getComputedStyle(last).top), behavior: "instant" });
    await wait();
    const pile = $$(".steps li").map(box);
    if (pile.some((one, n) => pile[n + 1] && !(one.top < pile[n + 1]!.top - 8 && one.width < pile[n + 1]!.width))) bad.add(`the pile is not a pile: ${pile.map(({ top, width }) => `${Math.round(top)}/${Math.round(width)}`).join(" ")}`);
    if (pile.at(-1)!.bottom > low()) bad.add("the last step reaches below the assistant's bar");
  }

  // The numbers, the tools and the end
  const rest = async (section: string) => { for (let n = 0; n < 100; n++) { await wait(20); if ($(section).dataset.seen === "before" || matchMedia("(prefers-reduced-motion: reduce)").matches) return; } bad.add(`${section} never comes to rest`); };
  $(".facade").scrollIntoView({ block: "center", behavior: "instant" });
  await rest(".measured");
  for (const row of $$(".measured dl > div")) if (touch(box($("dt", row)), box($("dd", row))) || wide && $("dt", row).scrollWidth > $("dt", row).clientWidth + 1) bad.add(`"${name(row)}" is too wide`);
  $(".tools").scrollIntoView({ behavior: "instant" });
  await wait();
  for (const tool of $$(".tools article")) { const art = $$(".art > *", tool).map(box); if (art.at(-1)!.right > box(tool).right + 1) bad.add("a picture of the tools is wider than its column"); if (text($("h3", tool)).some(line => art.some(at => touch(line, at, 2)))) bad.add("the title of a tool and its picture"); }
  $(".both").scrollIntoView({ block: "center", behavior: "instant" });
  await rest(".closing");
  const homes = $$(".both .house").map(box), end = text($(".n-of"));
  if (end.some(line => homes.some(home => touch(line, home, 4)) || line.right > innerWidth)) bad.add("N of 2 and a house, or the edge of the window");
  if (homes[0]!.left < 0 || homes[1]!.right > innerWidth) bad.add("a house leaves the window at the end");
  if (text($(".closing h2")).some(line => touch(line, box($(".closing .btn")), 4))) bad.add("the last title and its button");
  return [...bad];
};

/** A finger finds every control: 44 px on a phone, 24 px with a mouse. A link inside a sentence is as high as its line. */
const targets = () => {
  const { box, $$, name } = window.ruler, least = innerWidth < 900 ? 44 : 24;
  return $$(".landing :is(a, button)").filter(one => one.checkVisibility({ visibilityProperty: true }) && !one.closest(".foot-of p, .one-pair")).flatMap(one => {
    const { width, height } = box(one), more = parseFloat(getComputedStyle(one, "::after").inset || "0"), extra = Number.isNaN(more) ? 0 : -2 * more;
    return height + extra < least - .5 || width < least - .5 ? [`${name(one)}: ${Math.round(width)} × ${Math.round(height + extra)}`] : [];
  });
};

for (const [width, height] of SIZES) test(`everything has its place at ${width} × ${height}`, async ({ page }) => {
  await open(page, width, height);
  expect(await page.evaluate(firstView)).toEqual([]);
  expect(await page.evaluate(targets)).toEqual([]);
  const { bad, moved } = await page.evaluate(mainScene);
  expect(bad).toEqual([]);
  // In a smaller window the still form tells the story, so that nothing is cut off.
  expect(moved).toBe(canMove(width, height));
  expect(await page.evaluate(otherScenes)).toEqual([]);
});

for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 568]] as const) test(`everything has its place at ${width} × ${height} when nothing moves`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, width, height);
  expect(await page.evaluate(firstView)).toEqual([]);
  expect((await page.evaluate(mainScene)).moved).toBe(false);
  expect(await page.evaluate(otherScenes)).toEqual([]);
});

test("every sentence of the main scene stays long enough to be read", async ({ page }) => {
  await open(page, 1440, 900);
  const { length } = await page.evaluate(mainScene), least = [0, 200, 200, 200, 200, 200, 200];
  // The first sentence is already there while the scene rolls in. The one below the six closed envelopes stays the longest.
  length.forEach((px, n) => expect(px, `sentence ${n + 1}`).toBeGreaterThanOrEqual(least[n]!));
  expect(length[3]).toBeGreaterThanOrEqual(300);
});

test("the last house stays inside the margin when a scroll bar takes its part of the window", async ({ playwright }) => {
  const browser = await playwright.chromium.launch({ channel: "chrome", ignoreDefaultArgs: ["--hide-scrollbars"] });
  for (const [width, height] of [[1280, 720], [1024, 768], [768, 1024], [603, 656]] as const) {
    const page = await browser.newPage({ baseURL: "http://localhost:4101" });
    await open(page, width, height);
    const { bar, over } = await page.evaluate(() => {
      const right = (selector: string) => window.ruler.box(window.ruler.$(selector)).right;
      return { bar: innerWidth - document.documentElement.clientWidth, over: [".hero .six .stop:last-child", ".live .six .stop:last-child"].map(one => Math.round(right(one) - right(".hero .band"))) };
    });
    expect(bar).toBeGreaterThan(0);
    for (const px of over) expect(px, `${width} × ${height}`).toBeLessThanOrEqual(0);
    await page.close();
  }
  await browser.close();
});
