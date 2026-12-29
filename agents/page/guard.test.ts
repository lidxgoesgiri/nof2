import assert from "node:assert/strict";
import { test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { SITE_IDS } from "../../backend/src/platform/directory.ts";
import { networksOf } from "../build.mjs";
import { AT_THE_DOOR, deskKeeps, homeKeeps } from "./guard.js";

const stories = Object.values(samples).flatMap(({ story }) => story ?? []), [girl, boy] = stories as [string, string];
const OF_THE_STORY = "words of the story", TOO_LONG = "more than a short question", NOT_THIS = "something else than the one question for a family's door";

test("a home never sends words of a story, however they are wrapped", () => {
  assert.equal(stories.length, 2);
  for (const request of [
    girl, boy,
    `Do you share questions with companies? By the way: ${girl.split(". ")[2]}. Thank you.`,
    "HER EYELIDS HAVE ALWAYS HUNG",
    "her,eyelids;have\n\nalways - hung",
    "her eye\u200blids have al\u00adways hung",
  ]) assert.equal(homeKeeps(request, stories), OF_THE_STORY, request.slice(0, 60));
  assert.equal(homeKeeps(girl, [boy]), TOO_LONG, "only a story that is on this page can be recognised");
});

test("a home lets a question about the rules through", () => {
  const asked = SITE_IDS.filter(id => id.startsWith("reg")).flatMap(id => networksOf(id, "production").filter(({ name }) => name.endsWith("_front")).flatMap(({ sample_queries }) => sample_queries));
  assert.equal(asked.length, 24);
  for (const request of [...asked, "Do you share questions with companies? Please name the section of your rules that says so.", "Do you take a child whose eyelids have always been low?"]) assert.equal(homeKeeps(request, stories), "", request);
});

test("a home sends nothing that is too long to be read before a yes", () => {
  assert.equal(homeKeeps("a ".repeat(200), stories), "");
  assert.equal(homeKeeps("a ".repeat(200) + "b", stories), TOO_LONG);
});

test("a desk sends one question to a family's door, and not a word more", () => {
  for (const request of [AT_THE_DOOR, "does this package suit your family", " Does this package suit your family ?\n"]) assert.equal(deskKeeps(request), "", request);
  for (const request of ["", "Does this package suit your family? The other child has a tremor.", "The other child has a tremor.", "Does this package suit the family?"]) assert.equal(deskKeeps(request), NOT_THIS, request);
  const couriers = networksOf("reg-1", "production").flatMap(({ agents }) => agents as { name: string, instructions: string }[]).filter(({ name }) => name.startsWith("courier_"));
  assert.equal(couriers.length, 2);
  for (const { instructions } of couriers) assert.ok(instructions.includes(`"${AT_THE_DOOR}"`), "the courier is told the same sentence");
});
