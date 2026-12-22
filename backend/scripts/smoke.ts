// Walks one visit through eight running sites, over the same public addresses a browser uses, and takes its question back.
// Usage: npm run smoke [-- --online]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import samples from "../../sites/samples.json" with { type: "json" };
import { isRegistryId, SITE_IDS } from "../src/platform/directory.ts";
import { browser, ENVIRONMENT } from "./lib/browser.ts";

const step = async (name: string, work: () => Promise<unknown>): Promise<void> => {
  const since = performance.now(), more = await work();
  console.log(`ok   ${name}${typeof more === "string" ? `: ${more}` : ""} (${Math.round(performance.now() - since)} ms)`);
};
const ask = `/api/v1/asks/${randomUUID()}`, family = browser("home-a"), desk = browser("reg-4");
const answers = async () => new Set((await family("GET", `${ask}/seen`)).seen.map(({ answer }: { answer: string }) => answer));
const states = async () => new Set((await family("GET", "/api/v1/asks")).asks[0].envelopes.map(({ state }: { state: string }) => state));

await step(`${SITE_IDS.length} sites run, each with its own database, all from the same commit`, async () => {
  const commits = await Promise.all(SITE_IDS.map(async id => {
    const [{ site_id, database, children, site_pays, commit }, { llm_router }] = await Promise.all([browser(id)("GET", "/api/v1/health?deep=1"), browser(id)("GET", "/agent-manifest.json")]);
    assert.deepEqual({ site_id, database, mock: llm_router.mock }, { site_id: id, database: "ok", mock: !site_pays }, "the right site, its database, and a page that knows whether a model or a script answers");
    if (isRegistryId(id)) assert.ok(children > 0, `${id} has its list`);
    return commit;
  }));
  assert.equal(new Set(commits).size, 1, `one commit everywhere, not ${commits.join(", ")}`);
  return commits[0];
});
await step("a family asks every registry, and each of them holds the question", async () => {
  await family("POST", "/api/v1/seats", {});
  const { registries } = await family("GET", "/api/v1/registries");
  await family("PUT", ask, { sample_id: "f1", signs: samples.f1.signs, registries: registries.map(({ id, policy }: { id: string; policy: { version: string } }) => ({ id, policy_version: policy.version })) });
  // Reading the list sends a question again to a registry whose database was asleep.
  for (let tries = 1; !(await states().then(found => found.size === 1 && found.has("sealed"))); tries++) { assert.ok(tries < 10, "every envelope is sealed within half a minute"); await wait(3000); }
  assert.deepEqual(await answers(), new Set(["holds"]));
});
await step("the coordinator of Dahlia sees the pair", async () => {
  const { url } = await family("POST", "/api/v1/passes", { to: "reg-4" });
  await desk("POST", "/api/v1/seats", { pass: url.split("#pass=")[1] });
  assert.deepEqual((await desk("GET", "/api/v1/desk")).pairs.map(({ child_id }: { child_id: string }) => child_id), ["dahlia-059"]);
});
await step("the family takes the question back, and nobody holds it any more", async () => {
  await family("POST", `${ask}/take-back`, {});
  assert.deepEqual([await states(), await answers()], [new Set(["taken_back"]), new Set(["holds_nothing"])]);
  assert.deepEqual((await desk("GET", "/api/v1/desk")).pairs, []);
});
await step("a visitor without a key gets an answer", async () => {
  const { model, choices } = await family("POST", "/api/llm/v1/chat/completions", { model: "alibaba/qwen3.8-flash", messages: [{ role: "user", content: "Answer with one word: ready" }] });
  assert.ok(choices[0].message.content.length > 0);
  return `from ${model}`;
});
console.log(`The sites ${ENVIRONMENT === "local" ? "on this computer" : "on the internet"} work.`);
