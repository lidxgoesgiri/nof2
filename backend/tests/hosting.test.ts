import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import vercel from "../../vercel.json" with { type: "json" };
import { fewAtOnce } from "../scripts/lib/few-at-once.ts";
import { headersFor, pagesIn } from "../scripts/lib/pages.ts";
import { DIRECTORY, SITE_IDS } from "../src/platform/directory.ts";

const ONLINE = SITE_IDS.map(id => DIRECTORY.production[id].origin), csp = (path: string) => headersFor(path, "production").filter(([name]) => name === "Content-Security-Policy").map(([, value]) => value);
const rules = (path: string) => Object.fromEntries(csp(path)[0]!.split("; ").map(rule => { const [name, ...values] = rule.split(" "); return [name!, values]; }));
const PAGES = ["/", "/door/", "/desk/", "/index.html", "/desk/index.html"], FOLDERS = ["/", "/door/", "/desk/"];

test("every file gets exactly one content policy, whichever folder it is in", () => {
  for (const folder of FOLDERS) for (const file of ["", "index.html", "page/start-home.js", "runtime/index.js", "runtime/sandbox-worker.js", "bridge/action-bridge.html", "bridge/bridge-actions.js", "agent-manifest.json", ".well-known/nsdeploy.json"]) assert.equal(csp(folder + file).length, 1, folder + file);
  assert.equal(csp("/api/v1/health").length, 1);
});

test("a page talks to the sites of the directory and to the providers a visitor can choose, and to nobody else", () => {
  for (const page of PAGES) {
    const { "connect-src": connect, "frame-src": frame, "script-src": script, "frame-ancestors": ancestors } = rules(page);
    assert.deepEqual(frame, ONLINE, page);
    assert.deepEqual(connect!.slice(0, ONLINE.length + 1), ["'self'", ...ONLINE]);
    assert.ok(connect!.slice(ONLINE.length + 1).every(origin => /^https:\/\/(eu\.)?(api\.(otari\.ai|groq\.com|openai\.com|anthropic\.com)|openrouter\.ai|generativelanguage\.googleapis\.com)$/.test(origin.replace("eu.api", "api"))), connect!.join(" "));
    assert.deepEqual([script, ancestors], [["'self'"], ["'none'"]]);
  }
});

test("another site may open the bridge in a hidden frame, and nothing else", () => {
  for (const folder of FOLDERS) {
    assert.ok(!("frame-ancestors" in rules(`${folder}bridge/action-bridge.html`)));
    assert.deepEqual(rules(`${folder}runtime/sandbox-worker.js`)["connect-src"], ["'none'"]);
  }
  for (const path of ["/", "/bridge/action-bridge.html", "/runtime/index.js"]) assert.ok(!headersFor(path, "production").some(([name]) => name === "X-Frame-Options"), path);
});

test("only the files that describe an agent are open to every site", () => {
  // The host online opens every other public file as well. Those are the same for everybody, and an answer of the API is never opened.
  const open = (path: string) => headersFor(path, "production").some(([name, value]) => name === "Access-Control-Allow-Origin" && value === "*");
  for (const folder of FOLDERS) for (const file of ["agent-manifest.json", "family_helper.network.json", "links.json", "agent-mcp.json", ".well-known/nsdeploy.json"]) assert.ok(open(folder + file), folder + file);
  for (const path of ["/", "/index.html", "/samples.json", "/page/home.js", "/bridge/bridge-actions.js", "/api/v1/policy", "/api/v1/desk"]) assert.ok(!open(path), path);
});

test("every answer says not to guess its type, not to pass its address on, and to stay on https", () => {
  for (const path of ["/", "/desk/runtime/index.js", "/bridge/action-bridge.html", "/api/v1/health"]) assert.deepEqual(headersFor(path, "production").filter(([name]) => !/^(Content-Security|Access)/.test(name)), [["X-Content-Type-Options", "nosniff"], ["Referrer-Policy", "no-referrer"], ["Strict-Transport-Security", "max-age=63072000; includeSubDomains"]], path);
});

test("a font is fetched once and kept, and nothing else is", () => {
  const kept = (path: string) => headersFor(path, "production").filter(([name]) => name === "Cache-Control").map(([, value]) => value);
  assert.deepEqual(kept("/fonts/besley.woff2"), ["public, max-age=31536000, immutable"]);
  for (const path of ["/", "/page.css", "/page/start-home.js", "/api/v1/health"]) assert.deepEqual(kept(path), [], path);
});

test("on this computer the same rules name this computer's addresses", () => {
  const local = headersFor("/", "local").find(([name]) => name === "Content-Security-Policy")![1];
  for (const id of SITE_IDS) assert.ok(local.includes(DIRECTORY.local[id].origin));
  assert.ok(!local.includes(".vercel.app"));
});

test("this computer packs what a browser can unpack, as the host online does", async () => {
  const serve = pagesIn(fileURLToPath(new URL("../../frontend/", import.meta.url))), packed = { headers: { "Accept-Encoding": "gzip, deflate, br" } };
  const ask = async (path: string, more = {}) => { const answer = await serve(new Request(`http://localhost:4101${path}`, more)); return { packing: answer.headers.get("Content-Encoding"), size: (await answer.arrayBuffer()).byteLength }; };
  const [plain, small] = [await ask("/base.css"), await ask("/base.css", packed)];
  assert.deepEqual([plain.packing, small.packing], [null, "gzip"]);
  assert.ok(small.size < plain.size / 2, `${small.size} of ${plain.size} bytes`);
  assert.equal((await ask("/social.png", packed)).packing, null, "a picture is packed already");
});

test("a folder without its last slash leads to the folder, so that its files are found", () => {
  assert.deepEqual(vercel.redirects, [{ source: "/:folder(door|desk)", destination: "/:folder/", permanent: false }]);
  assert.deepEqual(vercel.rewrites, [{ source: "/api/(.*)", destination: { service: "backend" } }, { source: "/(.*)", destination: { service: "frontend" } }]);
});

test("a release that fails halfway starts nothing new, waits for what still runs, and names the first reason", async () => {
  const begun: string[] = [], ended: string[] = [];
  await assert.rejects(fewAtOnce(SITE_IDS, 3, async id => {
    begun.push(id);
    await wait(id === "home-b" ? 10 : 40);
    if (id !== "home-a") throw new Error(`${id} did not work`);
    ended.push(id);
  }), { message: "home-b did not work" });
  assert.deepEqual([begun, ended], [["home-a", "home-b", "reg-1"], ["home-a"]]);
  const all: string[] = [];
  await fewAtOnce(SITE_IDS, 3, async id => { all.push(id); });
  assert.deepEqual(all, SITE_IDS);
});
