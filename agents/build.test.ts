import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import samples from "../sites/samples.json" with { type: "json" };
import { DIRECTORY, HOME_IDS, REGISTRY_IDS, SITE_IDS, type SiteId } from "../backend/src/platform/directory.ts";
import { build, networksOf, writeFolder } from "./build.mjs";
import { ROOMS } from "./page/place.js";
import { ActionRegistry } from "./runtime/actions.js";
import { AgentNetwork } from "./runtime/kernel.js";
import { buildToolTable } from "./runtime/runner.js";

let out: string;
before(async () => { out = await mkdtemp(path.join(tmpdir(), "nof2-")); await Promise.all(SITE_IDS.map(id => build(id, "local", path.join(out, id), false))); });
after(() => { rmSync(out, { recursive: true, force: true }); });

const FOLDERS = SITE_IDS.flatMap(id => [[id, ""], [id, DIRECTORY.sites[id].kind === "home" ? "door" : "desk"]] as [SiteId, string][]);
const at = (id: string, ...parts: string[]) => path.join(out, id, ...parts);
const json = (id: string, ...parts: string[]) => JSON.parse(readFileSync(at(id, ...parts), "utf8"));
const origin = (id: SiteId) => DIRECTORY.local[id].origin;
const files = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name));

test("every site publishes two folders, each with one network that has a name of its own", () => {
  const names = FOLDERS.map(([id, folder]) => { const { networks } = json(id, folder, "agent-manifest.json"); assert.equal(networks.length, 1); return networks[0].name; });
  assert.deepEqual([...new Set(names)].sort(), [...REGISTRY_IDS.map(id => `${DIRECTORY.sites[id].slug}_front`), "coordinator_desk", "family_door", "family_helper"].sort());
  for (const [id, folder] of FOLDERS) for (const file of ["index.html", "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", "bridge/action-bridge.html", "runtime/index.js", "site-actions.js"]) assert.ok(existsSync(at(id, folder, file)), `${id}/${folder}/${file}`);
});

test("what is published is the same program as its source, without the notes to its readers and the indents", () => {
  const ts = createRequire(new URL("../backend/package.json", import.meta.url))("typescript"), plain = ts.createPrinter({ removeComments: true });
  // A page's words run over several lines, so an indent there is part of the program. A browser shows it as one space either way.
  const program = (text: string) => plain.printFile(ts.createSourceFile("one.js", text.replace(/^[ \t]+/gm, ""), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS));
  for (const [id, folder] of FOLDERS) {
    const published = files(at(id, folder)).map(file => path.relative(at(id, folder), file).replaceAll("\\", "/")).filter(file => /^(page|actions)\/[\w-]+\.js$/.test(file));
    assert.ok(published.length > 10, `${id}/${folder}`);
    for (const file of published) {
      const text = readFileSync(at(id, folder, file), "utf8");
      assert.equal(program(text), program(readFileSync(new URL(file, import.meta.url), "utf8")), file);
      assert.doesNotMatch(text, /^[ \t]*(\/\/|\/\*\*(?:(?!\*\/)[^])*\*\/[ \t]*$)/m, `${file} still holds a line that is only a note`);
    }
  }
});

test("an agent only reaches the sites its job needs", () => {
  const peers = (id: SiteId, folder = "") => json(id, folder, "agent-manifest.json").allowed_peers;
  for (const id of HOME_IDS) assert.deepEqual([peers(id), peers(id, "door")], [REGISTRY_IDS.map(origin), []], id);
  for (const id of REGISTRY_IDS) assert.deepEqual([peers(id), peers(id, "desk")], [[], HOME_IDS.map(origin)], id);
  for (const [id, folder] of FOLDERS) assert.equal(json(id, folder, "agent-manifest.json").peer_policy.mode, "closed");
});

test("each courier carries the key to one door and brings one home's answer back", () => {
  const { tools } = json("reg-4", "desk", "coordinator_desk.network.json"), rules = (name: string) => { const { allow, tools: [door] } = tools.find((agent: { name: string }) => agent.name === name); return { allow, door }; };
  assert.deepEqual(rules("courier_asker"), { door: `${origin("home-a")}/door/family_door`, allow: { to_downstream: { sly_data: { asker_door: "door_ref", package: "package" } }, from_downstream: { sly_data: { door_answer: "asker_answer" } } } });
  assert.deepEqual(rules("courier_listed"), { door: `${origin("home-b")}/door/family_door`, allow: { to_downstream: { sly_data: { listed_door: "door_ref", package: "package" } }, from_downstream: { sly_data: { door_answer: "listed_answer" } } } });
  const others = tools.filter(({ name }: { name: string }) => !name.startsWith("courier_"));
  assert.ok(others.every((agent: { allow?: object }) => !agent.allow), "no other agent sends anything private anywhere");
  assert.deepEqual(json("home-a", "door", "family_door.network.json").tools[0].allow, { to_upstream: { sly_data: ["door_answer"] } });
});

test("the visitor's own key goes to the provider, and the site itself only answers who has none", async () => {
  const router = (dir: string) => JSON.parse(readFileSync(path.join(dir, "agent-manifest.json"), "utf8")).llm_router, note = (dir: string) => /<p class="assistant-note" hidden>(.*?)<\/p>/.exec(readFileSync(path.join(dir, "index.html"), "utf8"))![1]!;
  const online = path.join(out, "online"), paid = path.join(out, "paid"), byok_router = "https://api.otari.ai/api/v1";
  // Marked as no real model: a script answers.
  assert.deepEqual(router(at("reg-4", "desk")), { base_url: `${origin("reg-4")}/api/llm/v1`, mock: true, byok_router });
  await Promise.all([build("home-a", "production", online, false), build("home-a", "production", paid, "Cloudflare")]);
  assert.deepEqual(router(online), { base_url: "https://n-of-2.vercel.app/api/llm/v1", mock: true, byok_router });
  assert.deepEqual(router(paid), { base_url: "https://n-of-2.vercel.app/api/llm/v1", mock: false, publisher_funded: true, byok_router });
  assert.equal(networksOf("home-a", "production")[0]!.router.mock, !DIRECTORY.site_pays, "what is deployed follows the directory");
  assert.match(note(online), /a script on this site answers.*With your own key.*straight to the provider/);
  assert.match(note(paid), /your messages go to a language model at Cloudflare that this site pays for, and a script on this site answers when that one does not\. With your own key.*straight to the provider/);
  assert.ok(!files(online).some(file => !file.includes(`${path.sep}runtime${path.sep}`) && readFileSync(file, "utf8").includes("localhost")), "nothing online points at this computer");
});

test("every page has a frame that works before any script runs", () => {
  for (const [id, folder] of FOLDERS) {
    const page = readFileSync(at(id, folder, "index.html"), "utf8"), where = `${id}/${folder}`, ids = [...page.matchAll(/ id="([^"]+)"/g)].map(([, one]) => one);
    // The first home has two views, and only one of them is ever shown.
    const views = page.split("<main ").slice(1), title = new RegExp(`<title>[^<]*${DIRECTORY.sites[id].name}[^<]*, N of 2</title>`);
    assert.deepEqual(views.map(view => [...view.matchAll(/<h1[ >]/g)].length), where === "home-a/" ? [1, 1] : [1], `${where}: one name for each view`);
    if (where === "home-a/") assert.match(views[1]!, /^id="content" [^>]*data-title="First family home, N of 2"/); else assert.match(page, title, where);
    assert.equal(new Set(ids).size, ids.length, `${where}: no id twice`);
    // A room of a home has an address, but nothing on the page may answer to it: a browser would jump there.
    const rooms: string[] = folder ? [] : (ROOMS[DIRECTORY.sites[id].slug] ?? []).map(([room]) => room);
    for (const [, target] of page.matchAll(/(?:href|url\()="?#([\w-]+)/g)) assert.equal(ids.includes(target!), !rooms.includes(target!), `${where}: #${target}`);
    for (const name of ["news", "panel", "assistant", "end"]) assert.ok(ids.includes(name), `${where}: #${name}`);
    // Nothing a page is dressed with comes from another address, and every font it names is published with it.
    const css = readFileSync(at(id, folder, "page.css"), "utf8"), fonts = [...css.matchAll(/url\("?(\/fonts\/[^")]+)/g)].map(([, font]) => font!);
    assert.ok(fonts.length >= 2, where);
    for (const font of fonts) assert.ok(existsSync(at(id, font)), `${where}: ${font}`);
    assert.doesNotMatch(css, /@import|url\("?(https?:)?\/\//, where);
  }
});

test("the licences of the typefaces and the icons are published with every site", () => {
  for (const id of SITE_IDS) for (const file of ["fonts/besley-OFL.txt", "fonts/atkinson-hyperlegible-next-OFL.txt", "icons-LICENSE.txt"]) assert.match(readFileSync(at(id, file), "utf8"), /copyright .*\d{4}/i, `${id}: ${file}`);
});

test("a home has one tab for each of its rooms, and its door has none", () => {
  const tabs = (id: SiteId, folder = "") => [.../<nav class="tabs" aria-label="This home">(.*?)<\/nav>/s.exec(readFileSync(at(id, folder, "index.html"), "utf8"))?.[1]?.matchAll(/<a href="#(\w+)"( aria-current="page")?>([^<]+)</g) ?? []].map(([, room, now, words]) => [room, words, Boolean(now)]);
  assert.deepEqual(tabs("home-a"), [["question", "New question", true], ["sent", "Sent", false], ["wishes", "Wishes", false], ["letters", "Letters", false]]);
  assert.deepEqual(tabs("home-b"), [["letters", "Letters", true], ["wishes", "Wishes", false]]);
  assert.deepEqual([tabs("home-a", "door"), tabs("reg-4")], [[], []]);
});

test("a door explains itself without a script", () => {
  const page = readFileSync(at("home-b", "door", "index.html"), "utf8");
  assert.match(page, /The door of Second family home/);
  assert.match(page, /It needs the key to this door/);
  assert.match(page, /<a [^>]*href="\.\.\/"[^>]*>The page of this family<\/a>/);
});

test("two partners whose networks share a name stop the build", async () => {
  const helper = networksOf("home-a", "local")[0]!, twin = { ...JSON.parse(JSON.stringify(helper).replaceAll("birch_front", "aster_front")) };
  await assert.rejects(writeFolder(path.join(out, "twin"), twin), /both become the tool aster_front/);
});

test("the instructions stay short enough for the visitor to pay for them on every call", async () => {
  for (const [id, folder] of FOLDERS) {
    const dir = at(id, folder), manifest = json(id, folder, "agent-manifest.json"), [{ name }] = manifest.networks, network = new AgentNetwork(json(id, folder, `${name}.network.json`), name), registry = new ActionRegistry(), scope = { base: origin(id), network: name };
    // The actions as the folder publishes them, from the sources they are copied from.
    const { registerActions } = await import(new URL(`./actions/${networksOf(id, "local").find(one => one.name === name)!.actions}.js`, import.meta.url).href);
    registerActions({ register: (action: object) => registry.register(scope, action) });
    for (const { name: agent, instructions } of network.config.tools) {
      if (!instructions) continue; // The page's own actions are listed here too.
      const spec = network.getAgentSpec(agent), context = { network, manifest, actions: registry, baseOrigin: scope.base, displayOrigin: "", isTop: true, confirmWebsiteActions: async () => true, trace: { note() {} } };
      const { toolSchemas, toolByName } = await buildToolTable(context, spec, [], null);
      assert.ok(spec.instructions.length <= 5_000, `${dir} ${agent}: ${spec.instructions.length} characters`);
      assert.ok(spec.instructions.length + JSON.stringify(toolSchemas).length <= 16_000, `${dir} ${agent}: ${spec.instructions.length + JSON.stringify(toolSchemas).length} characters with its tools`);
      assert.equal(toolByName.size, (spec.tools ?? []).length, `${dir} ${agent}: every tool it lists is there`);
    }
  }
});

test("a folder holds every module its own modules load, and nothing it does not need", () => {
  for (const [id, folder] of FOLDERS) {
    const own = files(at(id, folder)).filter(file => /[\\/](page|actions|bridge)[\\/][^\\/]+\.js$|site-actions\.js$/.test(file) && (folder || !/[\\/](door|desk)[\\/]/.test(file.slice(at(id).length))));
    for (const file of own) for (const [, to] of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?"(\.[^"]+)"/g)) assert.ok(existsSync(path.resolve(path.dirname(file), to!)), `${file} loads ${to}`);
    assert.ok(!own.some(file => file.endsWith(".test.js")));
  }
  const home = files(at("home-a")).map(file => path.relative(at("home-a"), file).replaceAll("\\", "/"));
  assert.ok(home.includes("page/home.js") && home.includes("vocabulary.json") && !home.some(file => file.endsWith("page/desk.js")));
});

test("no page holds a family's name or another home's children", () => {
  const names = Object.values(samples).flatMap(({ family }) => family ? [family.first_name] : []);
  assert.equal(names.length, 4);
  for (const file of files(out).filter(file => !/[\\/]runtime[\\/]|vocabulary\.json$/.test(file))) { const text = readFileSync(file, "utf8"); for (const name of names) assert.ok(!text.includes(name), `${file} holds ${name}`); }
  assert.deepEqual([Object.keys(json("home-a", "samples.json")), Object.keys(json("home-b", "samples.json")), existsSync(at("reg-4", "samples.json"))], [["f1", "f2", "p1", "p2", "p3"], ["b1", "b2"], false]);
});

test("a registry's agent answers any site, a family's door only the six registries", () => {
  const callers = (id: string, ...folder: string[]) => JSON.parse(/callerOrigins: (\[.*?\])/.exec(readFileSync(at(id, ...folder, "bridge", "bridge-actions.js"), "utf8"))![1]!);
  assert.deepEqual([callers("reg-2"), callers("home-b", "door")], [["*"], REGISTRY_IDS.map(origin)]);
  assert.ok(!existsSync(at("home-a", "bridge", "bridge-actions.js")) && !existsSync(at("reg-1", "desk", "bridge", "bridge-actions.js")), "nobody else shares an action");
});
