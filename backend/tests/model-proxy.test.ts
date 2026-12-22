import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { after, before, beforeEach, test } from "node:test";
import { sha256 } from "../src/platform/keys.ts";
import { LIMITS, LOCAL_LIMITS } from "../src/platform/limits.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";

// T19: the site pays for a visitor's model calls, and nothing else gets through. A site without a key answers from a script.
const PATH = "/api/llm/v1/chat/completions", MODEL = "alibaba/qwen3.8-flash";
const STREAM = `data: {"model":"${MODEL}","choices":[{"index":0,"delta":{"content":"Hello."}}]}\n\ndata: [DONE]\n\n`;
const streamed = () => new Response(STREAM, { headers: { "Content-Type": "text/event-stream", "Set-Cookie": "provider=1", "X-RateLimit-Remaining": "12" } });

let sites: Sites<"home-a" | "home-b" | "reg-1">, calls: Request[] = [], provider: (request: Request) => Response | Promise<Response> = streamed;
const asked = async (n = 0) => await calls[n]!.clone().json();

before(async () => {
  sites = await startSites(["home-a", "home-b", "reg-1"], id => ({
    fetch: async (input, init) => { const request = new Request(input as string, init); calls.push(request); return provider(request); },
    limits: { ...LOCAL_LIMITS },
    model: { baseUrl: "https://provider.test/v1", apiKey: id === "home-b" ? "" : "the key of this site" },
  }));
});
beforeEach(() => { calls = []; provider = streamed; });
after(() => sites.stop());

const seated = async (id: "home-a" | "home-b" | "reg-1") => { const visitor = sites.visitor(id); await visitor.post("/seats"); return visitor; };
const refused = (answer: Answer, status: number, words: RegExp, id: "home-a" | "home-b" | "reg-1" = "home-a") => {
  assert.equal(answer.status, status, answer.text);
  assert.match(answer.headers.get("content-type")!, /^text\/plain/);
  assert.match(answer.text, words);
  assert.ok(answer.text.length <= 300, `${answer.text.length} characters`);
  assert.equal(answer.headers.get("access-control-allow-origin"), sites.origin(id));
};
const HELLO = { model: MODEL, messages: [{ role: "user", content: "Hello" }], stream: true };

test("a call goes out with the site's key and only the fields the site forwards", async () => {
  const visitor = await seated("home-a"), tools = [{ type: "function", function: { name: "find_signs", description: "…", parameters: { type: "object", properties: {} } } }];
  const answer = await visitor.call("POST", PATH, { ...HELLO, tools, tool_choice: "auto", max_tokens: 90_000, n: 5, mcp_servers: [{ url: "https://elsewhere.test" }], user: "me" }, { Authorization: "Bearer the visitor's own key" });
  assert.equal(answer.status, 200);
  assert.equal(answer.text, STREAM);
  assert.equal(answer.headers.get("content-type"), "text/event-stream");
  assert.equal(answer.headers.get("access-control-allow-origin"), sites.origin("home-a"));
  assert.equal(answer.headers.get("set-cookie"), null);
  assert.equal(answer.headers.get("x-ratelimit-remaining"), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://provider.test/v1/chat/completions");
  assert.equal(calls[0]!.headers.get("authorization"), "Bearer the key of this site");
  assert.equal(calls[0]!.headers.get("cookie"), null);
  assert.deepEqual(await asked(), { ...HELLO, tools, tool_choice: "auto", max_tokens: 1200 });
});

test("a conversation in which the model used a tool is passed on untouched", async () => {
  const messages = [
    { role: "system", content: "You help." }, { role: "user", content: "She falls a lot" },
    { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "find_signs", arguments: "{}" }, extra_content: { google: { thought_signature: "abc" } } }] },
    { role: "tool", tool_call_id: "c1", name: "find_signs", content: "[]" },
  ];
  assert.equal((await (await seated("reg-1")).post(PATH, { ...HELLO, messages })).status, 200);
  assert.deepEqual((await asked()).messages, messages);
});

test("only the site's own page may call, and only with a seat that is not a reviewer's", async () => {
  const visitor = await seated("home-a");
  for (const from of ["https://elsewhere.test", sites.origin("reg-1"), ""]) refused(await visitor.call("POST", PATH, HELLO, { Origin: from }), 403, /own page/);
  refused(await sites.visitor("home-a").post(PATH, HELLO), 401, /Reload/);
  const token = "a reviewer's token", world = randomUUID();
  await sites.db("reg-1").query("INSERT INTO worlds (id, kind, expires_at) VALUES ($1, 'review', now() + interval '1 day')", [world]);
  await sites.db("reg-1").query("INSERT INTO seats (token_hash, world_id, role) VALUES ($1, $2, 'reviewer')", [sha256(token), world]);
  refused(await sites.send("reg-1", "POST", PATH, HELLO, { Origin: sites.origin("reg-1"), Cookie: `seat-reg-1=${encodeURIComponent(token)}` }), 401, /review/, "reg-1");
  assert.equal(calls.length, 0);
});

test("what the site does not offer is refused before it is counted", async () => {
  const visitor = await seated("home-a"), counted = async () => (await sites.db("home-a").query("SELECT coalesce(sum(hits), 0)::int AS n FROM rate_counters WHERE bucket LIKE 'model%'")).rows[0].n;
  const before = await counted(), with_ = (change: object) => ({ ...HELLO, ...change });
  for (const body of [
    with_({ model: "someone/expensive" }), with_({ model: undefined }), with_({ messages: [] }), with_({ messages: undefined }),
    with_({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://elsewhere.test/x.png" } }] }] }),
    with_({ messages: [{ role: "user", content: null }] }), with_({ messages: [{ role: "assistant", content: null }] }), with_({ messages: [{ role: "assistant", content: null, tool_calls: [] }] }),
    with_({ tools: [{ type: "web_search" }] }), with_({ stream: "yes" }), "not json", "null",
  ]) refused(await visitor.call("POST", PATH, body), 400, /cannot be answered/);
  refused(await visitor.call("POST", PATH, with_({ messages: [{ role: "user", content: "x".repeat(128 * 1024) }] })), 413, /too long/);
  assert.equal(calls.length, 0);
  assert.equal(await counted(), before);
});

test("the limits stop a visitor and then the whole site, in words a visitor can use", async () => {
  const site = sites.sites["reg-1"].site, visitor = await seated("reg-1"), full = { max: 0, seconds: 86400 }, usual = { ...site.config.limits };
  try {
    for (const [name, words] of [["modelPerHour", /hour/], ["modelPerDay", /today/], ["modelRegistryPerDay", /today.*your own AI key.*every step works without a model/s]] as const) {
      Object.assign(site.config.limits, usual, { [name]: full });
      const answer = await visitor.post(PATH, HELLO);
      refused(answer, 429, words, "reg-1");
      assert.ok(Number(answer.headers.get("retry-after")) >= 1);
    }
    Object.assign(site.config.limits, usual, { modelHomePerDay: full });
    assert.equal((await visitor.post(PATH, HELLO)).status, 200, "a registry has its own budget");
  } finally { Object.assign(site.config.limits, usual); }
  assert.equal(calls.length, 1);
  assert.ok(LIMITS.modelPerDay.max >= 20 * 55, "20 full visits a day from one address");
  assert.ok(LIMITS.modelPerHour.max >= 6 * 55, "six of them in one hour");
  assert.ok(3 * LIMITS.modelPerHour.max < LIMITS.modelRegistryPerDay.max, "three addresses cannot use up a site's day in one hour");
});

test("what goes wrong at the provider is never shown", async () => {
  const visitor = await seated("home-a"), secret = "Incorrect API key provided: sk-abc. Budget left: $0.12";
  for (const [status, ours] of [[401, 502], [402, 502], [404, 502], [500, 502], [429, 429], [204, 502], [302, 502]] as const) {
    provider = () => new Response(status === 204 ? null : secret, { status, headers: { "Retry-After": "7", Location: "https://elsewhere.test" } });
    const answer = await visitor.post(PATH, HELLO);
    refused(answer, ours, /every step works without a model/);
    assert.doesNotMatch(answer.text, /sk-|Budget left|Incorrect/);
  }
  provider = () => { throw new TypeError("fetch failed"); };
  refused(await visitor.post(PATH, HELLO), 502, /every step works without a model/);
});

const STORY = { ...HELLO, messages: [{ role: "system", content: "You are the helper on the page of a home." }, { role: "user", content: "Read my story." }], tools: [{ type: "function", function: { name: "story_listener" } }] };

test("a site without a key answers from a script that uses the page's tools, under a name the page shows as no real model", async () => {
  const visitor = await seated("home-b"), { status, headers, text } = await visitor.post(PATH, STORY);
  assert.deepEqual([status, headers.get("content-type"), headers.get("access-control-allow-origin")], [200, "text/event-stream", sites.origin("home-b")]);
  assert.match(text, /^data: \{"model":"neuro-san-mock-n-of-2".*"name":"story_listener".*\n\ndata: \[DONE\]\n\n$/s);
  const { body } = await visitor.post(PATH, { ...STORY, stream: false });
  assert.deepEqual([body.model, body.choices[0].finish_reason, body.choices[0].message.tool_calls[0].function.name], ["neuro-san-mock-n-of-2", "tool_calls", "story_listener"]);
  assert.equal(calls.length, 0);
});

test("the script is guarded and counted like a model", async () => {
  const visitor = await seated("home-b"), { limits } = sites.sites["home-b"].site.config, { modelPerHour } = limits;
  refused(await visitor.call("POST", PATH, STORY, { Origin: "https://elsewhere.test" }), 403, /own page/, "home-b");
  refused(await sites.visitor("home-b").post(PATH, STORY), 401, /Reload/, "home-b");
  for (const odd of [{ tools: [{ type: "function" }] }, { messages: [{ role: "assistant", content: "", tool_calls: [{ id: "c1" }] }] }]) refused(await visitor.post(PATH, { ...STORY, ...odd }), 400, /cannot be answered/, "home-b");
  try { limits.modelPerHour = { max: 0, seconds: 3600 }; refused(await visitor.post(PATH, STORY), 429, /hour/, "home-b"); } finally { limits.modelPerHour = modelPerHour; }
});

test("a browser may ask first", async () => {
  const { status, headers } = await sites.send("home-a", "OPTIONS", PATH, undefined, { Origin: sites.origin("home-a"), "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" });
  assert.equal(status, 204);
  assert.equal(headers.get("access-control-allow-origin"), sites.origin("home-a"));
  assert.match(headers.get("access-control-allow-methods")!, /POST/);
  assert.match(headers.get("access-control-allow-headers")!, /Content-Type/i);
});

test("the log says which model, how long and how much, never what was said", async () => {
  const visitor = await seated("home-a"), from = sites.log.length;
  await visitor.post(PATH, { ...HELLO, messages: [{ role: "user", content: "a very private story" }] });
  const lines = sites.log.slice(from), line = lines.map(text => JSON.parse(text)).find(({ to }) => to === "model");
  assert.equal(line.model, MODEL);
  assert.equal(line.status, 200);
  assert.equal(line.bytes, STREAM.length);
  assert.equal(typeof line.ms, "number");
  assert.doesNotMatch(lines.join(), /private story|Hello\.|key of this site/);
});

const page = (visitor: { cookie: () => string }, signal?: AbortSignal) => sites.sites["home-a"].app.request(sites.origin("home-a") + PATH, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: sites.origin("home-a"), Cookie: visitor.cookie() }, body: JSON.stringify(HELLO), ...(signal ? { signal } : {}),
});

test("the provider is stopped when the visitor leaves before the answer", { timeout: 5000 }, async () => {
  const visitor = await seated("home-a"), leave = new AbortController(), from = sites.log.length;
  provider = ({ signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  const answer = page(visitor, leave.signal);
  while (!calls.length) await wait(1);
  leave.abort();
  assert.equal((await answer).status, 502);
  assert.ok(sites.log.slice(from).some(line => line.includes('"status":"left"')));
});

test("a stream that the visitor stops reading is stopped at the provider too", { timeout: 5000 }, async () => {
  const visitor = await seated("home-a"), stopped = Promise.withResolvers<void>(), from = sites.log.length;
  provider = () => new Response(new ReadableStream({ pull: async line => { await wait(1); line.enqueue(new TextEncoder().encode("data: {}\n\n")); }, cancel: () => stopped.resolve() }), { headers: { "Content-Type": "text/event-stream" } });
  const answer = await page(visitor);
  const reader = answer.body!.getReader();
  await reader.read();
  await reader.cancel();
  await stopped.promise;
  while (!sites.log.slice(from).some(line => line.includes('"to":"model"'))) await wait(1);
});
