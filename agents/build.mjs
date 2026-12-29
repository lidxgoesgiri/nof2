// Writes the public folders of one site: its pages, its agent networks, and the contest's runtime beside them.
// Usage: node agents/build.mjs   SITE_ID chooses the site. On Vercel it is built for its public address, elsewhere for this computer.
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import directory from "../sites/directory.json" with { type: "json" };
import samples from "../sites/samples.json" with { type: "json" };
import { frame } from "./frame.mjs";
import { coordinatorDesk } from "./networks/coordinator-desk.js";
import { familyDoor } from "./networks/family-door.js";
import { familyHelper } from "./networks/family-helper.js";
import { registryFront } from "./networks/registry-front.js";
import { READING } from "./networks/shared.js";
import vocabulary from "./page/vocabulary.json" with { type: "json" };
import { parseHocon } from "./runtime/hocon.js";

const HERE = path.dirname(fileURLToPath(import.meta.url)), OTARI = "https://api.otari.ai/api/v1", MODEL = "alibaba/qwen3.8-flash";
const SIGNS = new Map(vocabulary.map(({ id, name, plain }) => [id, { id, name, plain: plain[0] ?? name }]));

/**
 * The children one page shows, each with the signs that may be ticked. The names of the families never reach a page.
 * @param {string} site @returns {Record<string, import("./page/home.js").Sample>}
 */
export const samplesFor = site => Object.fromEntries(Object.entries(samples).filter(([, { home }]) => home === site).map(([id, { source, label, pmid, story, can_ask, signs, also_ok }]) =>
  [id, { source, label, pmid, story, can_ask, signs: [...signs, ...also_ok].map(sign => SIGNS.get(sign)) }]));

/** @param {string} id @param {"local" | "production"} environment @param {string | false} [pays] Who runs the model that this site pays for, for visitors without a key. False when a script answers them. */
export const networksOf = (id, environment, pays = directory.site_pays) => {
  const { sites } = directory, place = id => ({ id, name: sites[id].name, slug: sites[id].slug, origin: directory[environment][id].origin }), site = place(id);
  const of = kind => Object.keys(sites).filter(id => sites[id].kind === kind).map(place), where = { site, homes: of("home"), registries: of("registry"), asks: Object.values(samples).some(({ home, can_ask }) => home === id && can_ask) };
  // A visitor's own key goes straight to the provider. Without one, the page asks this site: it passes the call on with its own key, or a script answers.
  const router = { base_url: `${site.origin}/api/llm/v1`, ...(pays ? { mock: false, publisher_funded: true } : { mock: true }), byok_router: OTARI };
  return (sites[id].kind === "home" ? [familyHelper, familyDoor] : [registryFront, coordinatorDesk]).map(network => ({ ...network(where), site_name: network === registryFront || network === coordinatorDesk ? `${site.name} registry` : site.name, router, pays, site, first_home: where.homes[0].origin }));
};
/** @typedef {ReturnType<typeof networksOf>[number]} Published */

/** The contest's own rules for asking another site's agent, with the action that gives a partner's link. */
const PARTNER_RULES = parseHocon(await readFile(path.join(HERE, "builder/templates/network.hocon"), "utf8")).commondefs.replacement_strings.partner_rules;

/** @param {Published} network */
const hoconOf = ({ description, sample_queries, agents, partners = [], agentTools, site_name }) => ({
  metadata: { description, sample_queries }, llm_config: { model_name: MODEL }, max_steps: 12,
  ...(partners.length && { link_labels: Object.fromEntries(partners.map(({ url, label }) => [url, label])) }),
  commondefs: { replacement_strings: { site_name, reading_rules: READING, ...(agents.some(({ instructions }) => instructions.includes("{partner_rules}")) && { partner_rules: PARTNER_RULES.replace("website_<read_action>", `website_${agentTools.find(name => name.startsWith("show_"))}`) }) } },
  tools: agents,
});

/** @param {Published} network */
const manifestOf = ({ name, front_man, brand, description, sample_queries, partners = [], agentTools, router }) => ({
  brand, networks: [{ name, front_man, hocon: `./${name}.network.json`, description, tags: ["agentified-website"], sample_queries }],
  llm_router: router, allowed_peers: [...new Set(partners.map(({ url }) => new URL(url).origin))], peer_policy: { mode: "closed", deny_origins: [], note: "Only the partner sites in allowed_peers." },
  agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network: name, front_man, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
  theme: { primary: "#12352B" },
  linking: { protocol: "nsdeploy-link/v1", exports: [{ network: name, front_man, aliases: [name, front_man], url: name }], imports: [], link_updates: { mode: "browser-local" } },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools },
});

/** The same program without what only speaks to whoever reads the source: whole lines, a type inside a line, and the indents. That is a quarter of what a visitor would load. */
const withoutNotes = text => text.replace(/^[ \t]*(?:\/\/.*|\/\*\*(?:(?!\*\/)[^])*\*\/[ \t]*)\r?\n/gm, "").replace(/\/\*\* @(?:(?!\*\/)[^])*\*\/ ?/g, "").replace(/^[ \t]+/gm, "");
/** Copies modules and whatever they load. They keep their paths, so the same files run here and in the tests. */
const copyModules = async (dir, names, done = new Set()) => {
  for (const name of names) {
    if (done.has(name)) continue;
    done.add(name);
    const text = await readFile(path.join(HERE, name), "utf8");
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), withoutNotes(text));
    await copyModules(dir, [...text.matchAll(/ from "(\.[^"]+)"/g)].map(([, to]) => path.posix.join(path.posix.dirname(name), to)), done);
  }
};

/** What only some pages need of the styles, by how the page begins. @type {Record<string, string[]>} */
const STYLES = { home: ["family"], desk: ["desk"] };

/** Writes one public folder and lets the contest's own script check it. Returns that script's warnings. @param {string} dir @param {Published} network */
export const writeFolder = async (dir, network) => {
  const { name, actions, shares, page } = network, write = (file, content) => writeFile(path.join(dir, file), typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  await mkdir(path.join(dir, "bridge"), { recursive: true });
  await Promise.all([
    cp(path.join(HERE, "runtime"), path.join(dir, "runtime"), { recursive: true }), copyModules(dir, ["page/early.js", `page/start-${page.start}.js`, `actions/${actions}.js`, ...page.front ? ["page/landing.js"] : []]),
    write("index.html", frame(network)), write("page.css", (await Promise.all(["base", "work", ...STYLES[page.start] ?? [], "assistant", ...page.front ? ["landing"] : []].map(name => readFile(path.join(HERE, `../frontend/${name}.css`), "utf8")))).join("\n")),
    write("links.json", { version: 1, networks: { [name]: {} } }), write(`${name}.hocon`, hoconOf(network)), write("agent-manifest.json", manifestOf(network)),
    page.front && cp(path.join(HERE, "../frontend/social.png"), path.join(dir, "social.png")),
    write("site-actions.js", `export { registerActions } from "./actions/${actions}.js";\n`),
    shares && write("bridge/bridge-actions.js", `// What this site shares with agents on other sites. Each runs in a hidden frame on this site's own address.
import { ${shares.list} } from "../actions/${actions}.js";
import { register } from "../actions/schema.js";
import { BROWSER } from "../page/api.js";

export const registerActions = actions => register(actions, ${shares.list}(BROWSER.call), { availability: "bridge", callerOrigins: ${JSON.stringify(shares.callers)} });
`),
  ]);
  const { stdout } = await promisify(execFile)(process.execPath, [path.join(HERE, "builder/scripts/build_network.mjs"), path.join(dir, `${name}.hocon`), "--manifest", path.join(dir, "agent-manifest.json")]).catch(error => { throw new Error(`${dir}\n${error.stdout}${error.stderr}`); });
  return stdout.split("\n").filter(line => line.startsWith("WARNING"));
};

/** @param {string} id @param {"local" | "production"} environment @param {string} out @param {string | false} [pays] */
export const build = async (id, environment, out, pays) => {
  await rm(out, { recursive: true, force: true });
  const networks = networksOf(id, environment, pays), warnings = await Promise.all(networks.map(network => writeFolder(path.join(out, network.folder), network)));
  await Promise.all(["fonts", "icons-LICENSE.txt"].map(name => cp(path.join(HERE, "../frontend", name), path.join(out, name), { recursive: true })));
  if (directory.sites[id].kind === "home") {
    await writeFile(path.join(out, "samples.json"), JSON.stringify(samplesFor(id)));
    await cp(path.join(HERE, "page/vocabulary.json"), path.join(out, "vocabulary.json"));
  }
  return warnings.flat();
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { SITE_ID = "", VERCEL } = process.env;
  if (!(SITE_ID in directory.sites)) throw new Error("SITE_ID must be one of the sites in sites/directory.json");
  const warnings = await build(SITE_ID, VERCEL ? "production" : "local", path.join(HERE, "../frontend/dist"));
  console.log([`Wrote the public folders of ${SITE_ID}.`, ...warnings].join("\n"));
}
