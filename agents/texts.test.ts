import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { SITE_IDS } from "../backend/src/platform/directory.ts";
import measure from "../backend/data/measure.json" with { type: "json" };
import { build, networksOf } from "./build.mjs";

// What no page may say, whoever changes a sentence later.
const NEVER: [string, RegExp][] = [
  ["a question is never answered with a no", /\b(no|nobody|no other|no such) (match(es)?|results?)\b|\bno (other|such) child\b/i],
  ["nothing promises more than was measured", /\banonym\w*|\b100% private|\bsecure(ly)?\b|\bguarante\w+|\bno leaks?\b|\bstory never leaves\b/i],
  ["nothing advertises, and nothing raises hope", /\bAI-powered|\brevolutionary|\bseamless|\bempower|\bjourney|\bhope\w*/i],
  ["no word of the trade, and no code", /\bLLMs?\b|\bBYOK\b|\bpayloads?\b|\bendpoints?\b|\bHP:\d/],
];
/** A family is never told that there might be somebody, before a letter lies there. */
const HINT = /\b(possible|likely|good|close) match\b|\bwe (have )?found\b|\bmatch for you\b/i;

let out: string;
before(async () => { out = await mkdtemp(path.join(tmpdir(), "nof2-")); await Promise.all(SITE_IDS.map(id => build(id, "production", path.join(out, id)))); });
after(() => { rmSync(out, { recursive: true, force: true }); });

/** What a page says to the eye and to a screen reader, before any script runs. */
const said = (page: string) => [...page.replace(/<(style|script)\b.*?<\/\1>/gs, "").matchAll(/>([^<]+)</g), ...page.matchAll(/ (?:aria-label|alt|title|placeholder|content)="([^"]*)"/g)].map(([, words]) => words!.trim()).filter(Boolean);

const ts = createRequire(new URL("../backend/package.json", import.meta.url))("typescript");
/** Every text in a program, with its tags taken out. A name of a class, an address or a key has no space in it, and is no sentence. */
const written = (file: string) => {
  const all: string[] = [], source = ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), "utf8"), ts.ScriptTarget.Latest, false);
  const walk = (node: any) => { if (typeof node.text === "string" && (ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node))) all.push(...node.text.replace(/<[^>]*>?/g, "\n").split("\n")); ts.forEachChild(node, walk); };
  walk(source);
  return all.map(words => words.trim()).filter(words => /\w \w/.test(words));
};
const modules = (folder: string) => readdirSync(new URL(folder, import.meta.url)).filter(name => /\.(m?js|ts)$/.test(name) && !name.includes(".test.")).map(name => folder + name);

test("no page says what this demo must not say", () => {
  const pages = SITE_IDS.flatMap(id => ["index.html", ...(id.startsWith("home") ? ["door/index.html"] : ["desk/index.html"])].map(file => [`${id}/${file}`, said(readFileSync(path.join(out, id, file), "utf8"))] as const));
  const programs = [...modules("page/"), "landing.mjs", "frame.mjs", "../backend/src/llm/script.ts", "../backend/src/platform/problem.ts"].map(file => [file, written(file)] as const);
  const asked = SITE_IDS.flatMap(id => networksOf(id, "production").map(({ name, sample_queries, description }) => [name, [...sample_queries, description]] as const));
  // The model reads these too. For it a sign has a code.
  const actions = modules("actions/").map(file => [file, written(file).map(words => words.replace(/\bHP:\d+/g, ""))] as const);
  const all = [...pages, ...programs, ...asked, ...actions];
  assert.ok(pages.length === 16 && all.reduce((sum, [, texts]) => sum + texts.length, 0) > 500, "the sentences are read");
  assert.deepEqual(all.flatMap(([where, texts]) => texts.flatMap(words => NEVER.filter(([, rule]) => rule.test(words)).map(([why]) => `${where}: "${words.slice(0, 140)}" (${why})`))), []);
});

test("the page for the doctor names the numbers that were measured", () => {
  const least = (says: string) => Math.round(100 * Math.min(...measure.in_other_words.find(row => row.says === says)!.true_pairs_flagged)), sheet = written("page/panel-doctor.js").join(" ");
  const wrong = (says: string) => measure.in_other_words.find(row => row.says === says)!.wrong_per_question;
  assert.match(sheet, new RegExp(`found ${least("at most 8 medical names")} of 100 children with the same disease .* and ${least("at most 8 everyday names")} by everyday names`));
  assert.match(sheet, new RegExp(`more wrong pairs too, about ${wrong("at most 8 medical names")} instead of ${wrong("at most 8 everyday names")} for each question`), "what the better number costs");
});

test("a family is not told that there might be somebody", () => {
  const texts = [...["home-a/index.html", "home-a/door/index.html", "home-b/index.html", "home-b/door/index.html"].flatMap(file => said(readFileSync(path.join(out, file), "utf8"))), ...["page/home.js", "page/panel-home.js", "page/panel-question.js", "page/panel-sent.js", "page/panel-doctor.js", "page/panel-wishes.js", "page/guide.js", "landing.mjs"].flatMap(written)];
  assert.deepEqual(texts.filter(words => HINT.test(words)), []);
});
