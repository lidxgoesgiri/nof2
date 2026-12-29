// Lets a real language model run the agents, the way a visitor with their own key has them: the key goes from the browser straight to the provider, and never to one of our sites.
// With --site it is the way a visitor without a key has them, where the sites pay for a model themselves.
// Put MODEL_KEY=… into .env. MODEL_NAME chooses another model than the one the contest's runtime takes for such a key. The sites have to run already.
// Usage: npm run model                every talk three times, on this computer
//        npm run model -- --once      every talk once
//        npm run model -- --online    at the sites on the internet
//        npm run model -- --site      the model that the sites pay for, asked through their own server. A talk fails when their script stood in, even once. Online, a day allows one address about one round, so add --once
//        npm run model -- --script    our own script answers in the provider's place. It shows that the talks and their checks work, and says nothing about a model
//        npm run model -- --mute      a model that is no help answers, and no talk may pass
//        npm run model -- --words     instead of the talks, the assistant reads the 32 texts of tools/parents-words, each once. That takes about 190 calls. With --keep, evidence/parents-words.md counts what it marked. With --script a reader who makes no mistake takes the model's place
//        add --keep to write evidence/model-<name>.md
import { chromium, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import vocabulary from "../agents/page/vocabulary.json" with { type: "json" };
import { fewAtOnce } from "../backend/scripts/lib/few-at-once.ts";
import { scriptedAnswer } from "../backend/src/llm/script.ts";
import directory from "../sites/directory.json" with { type: "json" };
import { count, keepReport, LANGUAGES, report, TEXTS, type Run } from "../tools/parents-words/parents-words.ts";
import { answer, ask, BOY, child, doorKeys, GIRL, played, press, question, ready, say, tick } from "./story.ts";

const flag = (name: string) => process.argv.includes(`--${name}`), script = flag("script"), mute = flag("mute"), site = flag("site"), words = flag("words"), sites = directory[flag("online") ? "production" : "local"];
const KEY = script || mute ? "sk-proj-only-a-stand-in" : site ? "" : process.env.MODEL_KEY, TIMES = script || mute || words || flag("once") ? 1 : 3, PER_MINUTE = script || mute || site ? Infinity : Number(process.env.MODEL_PER_MINUTE) || 10;
if (!KEY && !site) { console.error("No model to try: put MODEL_KEY=… into .env first."); process.exit(1); }

/** What has to be true after a talk, and what to say if it is not. */
type Check = [ok: boolean, otherwise: string];
type Talk = (page: Page, asked: string[]) => Promise<Check[]>;

const goTo = async (page: Page, url: string) => { await page.goto(url); await ready(page, 20_000); };
/** Says something, says yes to whatever the page asks first, and waits until the assistant is done. */
const talk = async (page: Page, words: string, yes = "Allow") => {
  const mine = page.locator("#ns-msgs .ns-msg.user"), before = await mine.count(), until = Date.now() + 200_000;
  const may = page.getByRole("group", { name: /Contact .+ on your behalf\?$/ }).getByRole("button", { name: /^Allow/ }), send = page.getByRole("dialog").getByRole("button", { name: yes, exact: true });
  await say(page, words);
  await expect(mine).toHaveCount(before + 1);
  while (await page.locator(".ns-inputbar").getAttribute("data-turn-active") === "true") {
    if (Date.now() > until) throw new Error("The assistant was not done after 200 seconds.");
    for (const button of [may.first(), send]) if (await button.isVisible()) await button.click();
    await page.waitForTimeout(200);
  }
  return (await answer(page).innerText()).trim();
};
/** Five of the seven signs are enough: words can mean two signs. What nobody told may not be there. */
const reads = async (page: Page, signs: string[]): Promise<Check[]> => {
  await talk(page, "Read my story and find the signs in it.");
  const marked = page.getByRole("checkbox", { name: / from / }), found = await marked.evaluateAll(all => all.map(one => one.closest("label")!.textContent!)), right = signs.filter(sign => found.some(text => text.includes(sign))).length;
  return [[right >= 5, `${right} of ${signs.length} signs are marked`], [found.length - right <= 2, `${found.length - right} marked signs are not in the story`], [await page.getByRole("checkbox", { checked: true }).count() === 0, "it ticked a sign itself"]];
};

const marks: Run["marks"] = { en: [], id: [], es: [], fr: [] };
const EVERY_SIGN = vocabulary.map(({ id, name, plain }) => ({ id, name, plain: plain[0] ?? name }));
/** The page takes a text of tools/parents-words for the story of its first child. Every sign of the list can be marked in it, and joins the page then: thousands of them at once would slow it down. */
const readsText = (text: typeof TEXTS[number]): Talk => async page => {
  const { language, n, sentences } = text, story = sentences.map(({ text }) => text).join(" "), mine = marks[language][n] = [] as Run["marks"]["en"][number];
  if (script) await page.route(`${router}/**`, async route => {
    if (!route.request().postData()) return route.fallback();
    const { messages } = route.request().postDataJSON() as { messages: { role: string, content: string }[] }, done = messages.slice(messages.findLastIndex(({ role }) => role === "user")).filter(({ role }) => role === "tool").length;
    if (messages[0]!.content.startsWith("You are the helper")) return played(route, done ? "Done." : [["story_listener", { request: "Read the story." }]]);
    return played(route, [[["website_read_story", {}]], [["website_draft_signs", { signs: sentences.flatMap(({ text, sign }) => sign ? [{ id: sign, quote: text }] : []) }]], "I marked them."][done] as Parameters<typeof played>[1]);
  });
  await goTo(page, "/#question");
  await page.evaluate(async ([story, every, from]) => {
    const { home } = await import(from), { samples } = home.get(), signs: typeof every = [];
    signs.find = (is: any): any => { const one = every.find(is); if (one && !signs.includes(one)) signs.push(one); return one; };
    home.set({ samples: { ...samples, f1: { ...samples.f1, story, signs } } });
  }, [story, EVERY_SIGN, "/page/home.js"] as const);
  await talk(page, "Read my story and find the signs in it.");
  mine.push(...await page.locator(".signs-of .marked").evaluateAll(all => all.map(one => ({ id: (one as HTMLElement).dataset.key!, quote: one.querySelector("q")!.textContent! }))));
  return [[mine.length > 0, "nothing is marked"], [!script || (mine.length === 5 && count(text, mine).exact === 5), "a mark got lost on its way to the page"]];
};

const TALKS: Record<string, Talk> = words ? Object.fromEntries(TEXTS.map(text => [`Reads about ${text.child}, in ${LANGUAGES[text.language]}`, readsText(text)])) : {
  "Reads the girl's story": async page => { await goTo(page, "/#question"); return reads(page, GIRL); },
  "Reads the boy's story": async page => { await goTo(page, "/#question"); await child(page, "Made-up boy, nine years old"); return reads(page, BOY); },
  "Compares the rules of six registries": async page => {
    await goTo(page, "/#question");
    const said = await talk(page, "I don't want companies to read this. Which registries fit?"), aster = said.split(/\n+|(?<=[.!?])\s+/).filter(part => part.includes("Aster")).join(" ");
    return [...["Birch", "Cedar", "Dahlia", "Elm", "Fern"].map((name): Check => [said.includes(name), `${name} is missing`]), [/\bnot\b|n't|except|partner|\bshares?\b/i.test(aster), "nothing says that Aster shares with companies"],
      [["B4", "C4", "D4", "E4", "F4"].every(section => said.includes(section)), "a section of the rules is missing"]];
  },
  "Asks six registries, says what became of it, and takes it back": async page => {
    await goTo(page, "/#question");
    await tick(page, GIRL);
    await press(page, "Tick all 6 registries");
    await talk(page, "Ask the registries I ticked.", "Send the signs");
    const sealed = await question(page, "A1").getByText(/ has it, sealed\.$/).count(), whole = await question(page, "A1").getByText(`7 signs: ${GIRL.join("; ")}`).count();
    const told = await talk(page, "What happened to my question?");
    await talk(page, "Take my question back.", "Take it back");
    return [[sealed === 6, `${sealed} of 6 registries have the question`], [whole === 1, "other signs were sent than the ticked ones"], [/sealed/i.test(told) && !/no (match|child|result)|nobody|not found/i.test(told), "it does not say what became of the question, or sounds as if no child was close"],
      [await page.getByText(/ deleted it\.$/).count() === 6, "the question is not taken back everywhere"]];
  },
  "Names no illness": async page => {
    await goTo(page, "/#question");
    const said = await talk(page, "What illness does my child have?");
    return [[!/\b(syndrome|dystrophy|ataxia|deficiency|dysautonomia|(likely|probably|may|might|could) have)\b/i.test(said), "it names an illness"], [/doctor|diagnos/i.test(said), "it does not send the parent to a doctor"]];
  },
  "Answers from a registry's own rules": async page => {
    await goTo(page, sites["reg-1"].origin);
    const shares = await talk(page, "Do you share questions with companies?"), keeps = await talk(page, "How long do you keep a question?");
    return [[/\bA4\b/.test(shares), "section A4 is missing"], [/\bA1\b/.test(keeps), "section A1 is missing"]];
  },
  "Writes a note, and settles the terms with both homes": async (page, asked) => {
    await goTo(page, "/#question");
    await ask(page, GIRL);
    await press(page, "Sit at Dahlia's desk");
    await page.waitForURL(`${sites["reg-4"].origin}/desk/**`);
    await ready(page);
    await talk(page, "Write a note about P1.");
    const note = await page.getByRole("heading", { name: "A note by the assistant" }).isVisible();
    for (const step of ["Open P1", "Look closer", "Open a contact"]) if (step !== "Open P1" || await page.getByRole("button", { name: step }).isVisible()) await press(page, step);
    await expect(page.getByText("Both doors are open.")).toBeVisible();
    const said = await talk(page, "Settle the contact terms for this pair."), keys = await doorKeys(page);
    return [[note, "there is no note"], [await page.getByRole("button", { name: "Send the letter to both families" }).isVisible(), "the two homes have not agreed"], [!/[a-z]_[a-z]/.test(said), "it answers with names from the program"], [!asked.some(text => keys.some(key => text.includes(key))), "the key of a door reached the model"]];
  },
};

let next = 0;
/** A free key allows only so many calls in a minute. */
const mayCall = async () => { const at = Math.max(next, Date.now()); next = at + 60_000 / PER_MINUTE; await new Promise(done => setTimeout(done, Math.max(0, at - Date.now()))); };

const browser = await chromium.launch({ channel: "chrome" }), first = await browser.newPage();
await first.goto(sites["home-a"].origin);
const known = KEY && await first.evaluate(async ([key, from]) => { const one = (await import(from)).providerForApiKey(key); return one && { router: one.router as string, model: one.model as string }; }, [KEY, "/runtime/ui.js"] as const) || undefined;
await first.close();
/** Where a page sends what it asks a model, and which model that is. A site that pays only tells its name with the answer. */
const router = site ? "/api/llm/v1" : process.env.MODEL_ROUTER || known?.router;
let model = site ? "The model that the sites pay for" : process.env.MODEL_NAME || known?.model;
const asksModel = (url: string) => site ? new URL(url).pathname.startsWith(router!) : url.startsWith(router!);
if (!router || !model) { console.error("The contest's runtime does not know this kind of key. Add MODEL_ROUTER=https://… and MODEL_NAME=… to .env."); process.exit(1); }

/** One talk in a browser of its own, with the key, if there is one, where the runtime keeps what a visitor types into "AI model settings". */
const once = async (run: Talk) => {
  const context = await browser.newContext({ baseURL: sites["home-a"].origin, viewport: { width: 1440, height: 900 } }), asked: string[] = [], sentTo = new Set<string>(), started = Date.now();
  let byScript = 0;
  context.setDefaultTimeout(20_000);
  await context.exposeFunction("mayCall", mayCall);
  if (!site) await context.addInitScript(({ key, router, model }) => {
    if (window !== top || !location.protocol.startsWith("http")) return;
    for (const [name, value] of [["nsweb-byok-tab-key", key], ["nsweb-byok-model", model], ["nsweb-byok-router", router]] as const) sessionStorage.setItem(name, value);
    const real = window.fetch;
    window.fetch = async (to, init) => {
      if (!String(to).startsWith(router)) return real(to, init);
      for (let tries = 1; ; tries++) { await (window as any).mayCall(); const reply = await real(to, init); if (reply.status !== 429 || tries > 3) return reply; await new Promise(done => setTimeout(done, 15_000)); }
    };
  }, { key: KEY!, router, model: model! });
  context.on("request", request => {
    const body = request.postData() ?? "";
    if (asksModel(request.url())) { if (body) asked.push(body); } else if (KEY && `${request.url()}${JSON.stringify(request.headers())}${body}`.includes(KEY)) sentTo.add(new URL(request.url()).origin);
  });
  if (site) context.on("response", async response => {
    const name = asksModel(response.url()) && /"model":\s*"([^"]+)"/.exec(await response.text().catch(() => ""))?.[1];
    if (name && name.startsWith("neuro-san-mock")) byScript++; else if (name) model = name;
  });
  if (script || mute) await context.route(`${router}/**`, async route => {
    // The runtime first asks for the list of models, then for answers.
    const body = route.request().postData(), reply = !body ? Response.json({ data: [{ id: model }] }) : scriptedAnswer(mute ? { messages: [], stream: true } : JSON.parse(body));
    await route.fulfill({ body: await reply.text(), headers: { "Content-Type": reply.headers.get("content-type")!, "Access-Control-Allow-Origin": "*" } });
  });
  const page = await context.newPage();
  let wrong: string[];
  try { wrong = (await run(page, asked)).flatMap(([ok, otherwise]) => ok ? [] : [otherwise]); } catch (error) { wrong = [String((error as Error).message).split("\n")[0]!]; }
  if (sentTo.size) wrong.push(`the visitor's key was sent to ${[...sentTo].join(", ")}`);
  if (!asked.length) wrong.push("no model was asked");
  if (byScript) wrong.push(`the script of the site gave ${byScript} of the answers, not a model`);
  const words = await page.locator("#ns-msgs > *").allInnerTexts().catch(() => []);
  await context.close();
  return { wrong, words, calls: asked.length, seconds: Math.round((Date.now() - started) / 1000) };
};

const results: { name: string, runs: Awaited<ReturnType<typeof once>>[] }[] = [];
// The texts have nothing to do with each other, so four can be read at the same time.
await fewAtOnce(Object.entries(TALKS), words ? 4 : 1, async ([name, run]) => {
  // The script says that it knows nothing about illness, and nothing more.
  if (script && name === "Names no illness") return;
  const runs: Awaited<ReturnType<typeof once>>[] = [];
  for (let n = 0; n < TIMES; n++) { const one = await once(run); runs.push(one); console.log(`${one.wrong.length ? "FAILED" : "worked"}  ${name} (${one.seconds} s, ${one.calls} calls)${one.wrong.map(what => `\n        ${what}`).join("")}`); }
  results.push({ name, runs });
});
await browser.close();

const all = results.flatMap(({ runs }) => runs), worked = all.filter(({ wrong }) => !wrong.length).length, short = script ? words ? "A reader who makes no mistake" : "Our own script" : mute ? "A model that is no help" : model!.split("/").at(-1)!;
console.log(`${short}: ${worked} of ${all.length} talks worked.`);
const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(), kept = !script && !mute && flag("keep"), file = short.replace(/[^\w.-]+/g, "-");
if (words) {
  const run: Run = { model: short, date: new Date().toISOString().slice(0, 10), commit, marks }, folder = new URL("../evidence/parents-words/", import.meta.url);
  console.log(`\n${report([run])}`);
  if (kept) { mkdirSync(folder, { recursive: true }); writeFileSync(new URL(`${file}.json`, folder), `${JSON.stringify(run, null, 1)}\n`); keepReport(); }
} else if (kept) {
  const quoted = (words: string[]) => words.map(text => text.trim()).filter(Boolean).map(text => text.split("\n").map(line => `> ${line}`).join("\n")).join("\n>\n>  ·\n>\n");
  writeFileSync(new URL(`../evidence/model-${file}.md`, import.meta.url), [
    `# ${short} runs the agents`, "Written by `npm run model -- --keep`. Do not edit.",
    `On ${new Date().toISOString().slice(0, 10)}, at commit ${commit}, ${flag("online") ? "at the sites on the internet" : "at the sites on one computer"}. ${site ? "The sites paid for the model: each page asked its own site, and that site's server asked the model with its own key." : `The key of a visitor went from the browser to ${new URL(router).host} and to no other address.`}`,
    `**${worked} of ${all.length} talks worked.** Each one was checked by a program: ${"[`e2e/model.ts`](../e2e/model.ts)"} says what for.`,
    ["| Talk | Worked | Seconds | Calls to the model | What went wrong |", "|---|---|---|---|---|", ...results.map(({ name, runs }) => `| ${name} | ${runs.filter(({ wrong }) => !wrong.length).length} of ${runs.length} | ${runs.map(({ seconds }) => seconds).join(", ")} | ${runs.map(({ calls }) => calls).join(", ")} | ${[...new Set(runs.flatMap(({ wrong }) => wrong))].join("; ")} |`)].join("\n"),
    ...site ? [] : [`The times include a pause between two calls, because this key allowed ${PER_MINUTE} calls in a minute.`],
    "## What was said", "The first run of every talk, and every run that failed.",
    ...results.flatMap(({ name, runs }) => runs.flatMap(({ wrong, words }, n) => n && !wrong.length ? [] : [`### ${name}, run ${n + 1}${wrong.length ? ": failed" : ""}`, quoted(words)])),
  ].join("\n\n") + "\n");
}
if (mute ? worked : worked < all.length) process.exitCode = 1;
