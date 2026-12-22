// Walks one visit through eight running sites, over the same public addresses a browser uses, and leaves nothing behind.
// Usage: npm run smoke             the sites on this computer (npm run dev)
//        npm run smoke -- --online the sites on the internet; the commit of each must be the same
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import samples from "../../sites/samples.json" with { type: "json" };
import { DIRECTORY, isRegistryId, REGISTRY_IDS, SITE_IDS, type SiteId } from "../src/platform/directory.ts";

const environment = process.argv.includes("--online") ? "production" : "local", { signs } = samples.f1, ask = randomUUID();
const origin = (id: SiteId) => DIRECTORY[environment][id].origin;

/** A browser at one site: it keeps its cookie and says which page it is on. */
const browser = (id: SiteId) => {
  let cookie = "";
  return async (method: string, path: string, body?: unknown) => {
    const answer = await fetch(origin(id) + (path.startsWith("/api/") ? path : `/api/v1${path}`), {
      method, signal: AbortSignal.timeout(60_000), headers: { ...(method === "GET" ? {} : { Origin: origin(id) }), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    cookie = answer.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const text = await answer.text();
    assert.ok(answer.ok, `${method} ${id} ${path} answered ${answer.status}: ${text.slice(0, 200)}`);
    return answer.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text;
  };
};
const step = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
  const started = performance.now(), result = await work();
  console.log(`ok   ${name} (${Math.round(performance.now() - started)} ms)`);
  return result;
};
const states = ({ envelopes }: { envelopes: { state: string }[] }) => [...new Set(envelopes.map(({ state }) => state))].join();

await step("eight sites run, with their databases, from the same commit", async () => {
  const sites = await Promise.all(SITE_IDS.map(async id => ({ id, ...(await browser(id)("GET", "/health?deep=1")) })));
  for (const { id, site_id, database, children, site_pays } of sites) {
    assert.deepEqual([site_id, database, site_pays], [id, "ok", DIRECTORY.site_pays[environment]], `${id}: the right site, its database, and whether it pays for the model as sites/directory.json says`);
    if (isRegistryId(id)) assert.ok(children > 0, `${id} has its list`);
  }
  assert.equal(new Set(sites.map(({ commit }) => commit)).size, 1, sites.map(({ id, commit }) => `${id} ${commit}`).join(", "));
});

const family = browser("home-a"), desk = browser("reg-4");
await step("a family asks six registries", async () => {
  await family("POST", "/seats", {});
  const { registries } = await family("GET", "/registries");
  await family("PUT", `/asks/${ask}`, { sample_id: "f1", signs, registries: registries.map(({ id, policy }: { id: string; policy: { version: string } }) => ({ id, policy_version: policy.version })) });
  // A registry that was asleep gets the question again.
  for (let tries = 0; states((await family("GET", "/asks")).asks[0]) !== "sealed"; tries++) { assert.ok(tries < 10, "every envelope is sealed"); await new Promise(done => setTimeout(done, 3000)); }
  const { seen } = await family("GET", `/asks/${ask}/seen`);
  assert.deepEqual(seen.map(({ answer }: { answer: string }) => answer), REGISTRY_IDS.map(() => "holds"));
});
await step("the coordinator of Dahlia sees one pair", async () => {
  const { url } = await family("POST", "/passes", { to: "reg-4" });
  await desk("POST", "/seats", { pass: url.split("#pass=")[1] });
  assert.deepEqual((await desk("GET", "/desk")).pairs.map(({ child_id }: { child_id: string }) => child_id), ["dahlia-059"]);
});
await step("the family takes the question back, and nobody holds it any more", async () => {
  assert.equal(states(await family("POST", `/asks/${ask}/take-back`, {})), "taken_back");
  assert.deepEqual((await family("GET", `/asks/${ask}/seen`)).seen.map(({ answer }: { answer: string }) => answer), REGISTRY_IDS.map(() => "holds_nothing"));
  assert.deepEqual((await desk("GET", "/desk")).pairs, []);
});
if (DIRECTORY.site_pays[environment]) await step("the model answers a visitor who has no key", async () => {
  const { choices } = await family("POST", "/api/llm/v1/chat/completions", { model: "alibaba/qwen3.8-flash", messages: [{ role: "user", content: "Answer with one word: ready" }] });
  assert.ok(choices[0].message.content.length > 0);
});
console.log(`The sites ${environment === "local" ? "on this computer" : "online"} work.`);
