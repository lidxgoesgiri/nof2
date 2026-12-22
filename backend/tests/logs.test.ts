import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import samples from "../../sites/samples.json" with { type: "json" };
import { REFERENCE } from "../src/reference/data.ts";
import { LogLine, startSites, type Sites } from "./harness.ts";
import { matched, STORIES } from "./story.ts";

let sites: Sites<"home-a" | "home-b" | "reg-4">;
before(async () => { sites = await startSites(["home-a", "home-b", "reg-4"]); });
after(() => sites.stop());

test("the log of a whole visit holds nothing that a family or a coordinator said, and no key (T18)", async () => {
  const story = await matched(sites), { family, desk } = story, { asker, listed } = (await story.make()).body, other = sites.visitor("home-b"), { story: told, signs, family: names } = samples.f1;
  const pass = (await desk.post("/passes", { to: "home-b" })).body.url.split("#pass=")[1];
  await other.post("/seats", { pass });
  await other.post("/seats", { pass });
  await family.put("/contact-terms/f1", { terms: samples.f1.contact_terms });
  await family.post("/api/llm/v1/chat/completions", { model: "alibaba/qwen3.8-flash", messages: [{ role: "user", content: told }] });
  await family.post("/api/llm/v1/chat/completions", { model: told });
  await family.put("/asks/not-a-number", { signs });
  await story.ask(STORIES.f1.first);
  await story.send();
  assert.equal((await family.get("/letters")).body.letters.length, 1);
  const [asked] = (await family.get("/asks")).body.asks;
  await story.takeBack();
  await sites.send("reg-4", "GET", `/nowhere/${signs[0]}?told=${encodeURIComponent(told!)}`);

  const log = sites.log.join("\n");
  for (const route of ["/asks/:ask_id", "/questions/:id", "/doors/:id/letter", "/passes", "/letters", '"to":"model"', '"problem":"pass-not-valid"', '"problem":"not-found"']) assert.ok(log.includes(route), `the visit went by ${route}`);
  const said = [
    ...signs, ...signs.flatMap(sign => { const { name, plain } = REFERENCE.sign(sign); return [name, plain ?? name]; }), ...told!.split(/[.!?] /), names!.first_name, names!.country, "look_closer", "within_a_month",
    ...asker.door.split("."), ...listed.door.split("."), story.id, asked.id, story.question_id, story.world.id, story.child_id, pass, ...[family, desk, other].map(({ cookie }) => cookie().split("=")[1]!), "not-a-number", "local",
  ];
  assert.deepEqual([said.length > 30, said.filter(word => word.length < 4)], [true, []], "there is something to look for");
  for (const word of said) assert.ok(!log.includes(word), word);
});

test("a line that says more than it may is noticed", () => {
  const line = { time: new Date().toISOString(), request_id: "req_1a2b3c4d", site: "reg-4", method: "PUT", route: "/api/v1/questions/:question_id", status: 202, ms: 3 };
  assert.ok(LogLine.safeParse(line).success);
  for (const more of [{ route: "/api/v1/questions/0190f3a2-7c1e-4b52-9a55-0b9a3e1f2c44" }, { route: "/api/v1/questions/HP:0000966" }, { address: "203.0.113.7" }, { problem: "Nora is tired" }, { status: "Nora" }, { request_id: "0190f3a2-7c1e-4b52-9a55-0b9a3e1f2c44" }, { error: { name: "Error", stack: "Error: Nora\n    at here" } }])
    assert.ok(!LogLine.safeParse({ ...line, ...more }).success, JSON.stringify(more));
});
