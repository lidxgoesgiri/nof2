// How to ask our own registries, for tools/leak-check (T20). Every request is signed by a home and goes over HTTP; the sites and their tables are new for every run.
// Usage: npm run leak
import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { REGISTRY_IDS, type RegistryId } from "../src/platform/directory.ts";
import { signedHeaders } from "../src/platform/signature.ts";
import { REFERENCE } from "../src/reference/data.ts";
import { closest, listed, picture } from "../src/reference/match.ts";
import { policyOf } from "../src/registry/policy.ts";
import { startSites } from "../tests/harness.ts";
import { allClosed, matched } from "../tests/story.ts";
import { dealer, readOntology, readPapers } from "./lib/cohort.ts";

// Each question goes out three times. On a busy computer, once was too few to find the built-in leak: 2 of 12 runs missed it.
const QUESTIONS = 200, TIMES = 3, TAKEN_BACK = 150, SLOW_HOME_MS = 300;
type Child = { id: string; signs: string[]; reference_bar: number; arrives_later: boolean };
export type Asked = { registry: RegistryId; signs: string[] };
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));

/** Questions from real papers, two by two: one with a close child in that registry and one without, both with as many signs. */
export const pairsOfQuestions = (fewest: (registry: RegistryId) => number): { match: Asked[]; none: Asked[] } => {
  const shuffle = dealer(20), pairs: [Asked, Asked][] = [];
  const questions = readPapers(readOntology()).map(([first]) => [...new Set(first!.yes)].filter(sign => REFERENCE.has(sign)).slice(0, 12)).filter(signs => signs.length >= 4);
  for (const registry of REGISTRY_IDS) {
    const children = (JSON.parse(readFileSync(new URL(`../../sites/${registry}/children.json`, import.meta.url), "utf8")) as Child[]).filter(child => !child.arrives_later);
    const list = listed(REFERENCE, children.map(({ id, signs, reference_bar }) => ({ id, signs, bar: reference_bar })));
    for (let size = fewest(registry); size <= 12; size++) {
      const ofSize = shuffle(questions.filter(signs => signs.length === size)), looksAlike = (signs: string[]) => closest(REFERENCE, picture(REFERENCE, signs), list)!.isCandidate;
      const match = ofSize.filter(looksAlike), none = ofSize.filter(signs => !looksAlike(signs));
      for (let n = 0; n < Math.min(match.length, none.length); n++) pairs.push([{ registry, signs: match[n]! }, { registry, signs: none[n]! }]);
    }
  }
  const chosen = shuffle(pairs).slice(0, QUESTIONS);
  return { match: chosen.map(([one]) => one), none: chosen.map(([, other]) => other) };
};

export default async () => {
  const sites = await startSites(["home-a", "home-b", ...REGISTRY_IDS]), keys = sites.sites["home-a"].site.keys;
  let slow = false;
  sites.wire.before = async to => { if (slow && to === "home-b") await wait(SLOW_HOME_MS); };

  const open = async (fetch: (request: Request) => Response | Promise<Response>) => {
    const server = serve({ fetch, hostname: "127.0.0.1", port: 0 });
    await new Promise(done => server.once("listening", done));
    return { port: (server.address() as AddressInfo).port, close: () => server.close() };
  };
  const doors = Object.fromEntries(await Promise.all(REGISTRY_IDS.map(async id => [id, await open(request => sites.sites[id].app.fetch(request))]))) as Record<RegistryId, Awaited<ReturnType<typeof open>>>;

  // A home asks a registry. Only the time on the way and at the registry counts, not the signing.
  const ask = async (to: RegistryId, method: "GET" | "PUT" | "DELETE", id: string, body?: object, port = doors[to].port) => {
    const path = `/api/v1/questions/${id}`, raw = body ? JSON.stringify(body) : "";
    const request = { method, headers: { ...(raw ? { "Content-Type": "application/json" } : {}), ...signedHeaders(keys, "home-a", to, method, path, raw) }, ...(raw ? { body: raw } : {}) }, started = performance.now();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, request), text = await response.text();
    return { status: response.status, headers: response.headers, body: text, ms: performance.now() - started };
  };

  // One visit that has already been at every registry, so that no question has to open it there first.
  const family = sites.visitor("home-a"), questions = pairsOfQuestions(id => policyOf(sites.sites[id].site).min_signs), policies = {} as Record<RegistryId, string>;
  await family.post("/seats");
  const { rows: [world] } = await sites.db("home-a").query<{ id: string; expires_at: Date }>("SELECT id, expires_at FROM worlds"), desks = {} as Record<RegistryId, ReturnType<typeof sites.visitor>>;
  for (const { id, policy } of (await family.get("/registries")).body.registries) policies[id as RegistryId] = policy.version;
  for (const id of REGISTRY_IDS) { desks[id] = sites.visitor(id); await desks[id].post("/seats", { pass: (await family.post("/passes", { to: id })).body.url.split("#pass=")[1] }); }
  const leave = ({ registry, signs }: Asked, port: number) => () => ask(registry, "PUT", randomUUID(), { world: { id: world!.id, expires_at: world!.expires_at.toISOString() }, source: "fictional", signs, policy_version: policies[registry] }, port);

  const often = (asked: Asked[], at = doors) => Array.from({ length: TIMES }, () => asked.map(one => leave(one, at[one.registry].port))).flat();

  // The mistake this design avoids: a registry that writes a match down while it answers.
  const eager = Object.fromEntries(await Promise.all(REGISTRY_IDS.map(async id => {
    const matching = new Set(questions.match.filter(({ registry }) => registry === id).map(({ signs }) => signs.join()));
    return [id, await open(async request => {
      const { signs } = await request.clone().json() as { signs: string[] };
      if (matching.has(signs.join())) await sites.db(id).query("INSERT INTO rate_counters (bucket, window_start) VALUES ($1, now())", [randomUUID()]);
      return sites.sites[id].app.fetch(request);
    })];
  }))) as typeof doors;

  // Visits that asked Dahlia the same question. In half of them the coordinator has opened a contact.
  const visits = async (count: number, contact: boolean) => {
    const ids: string[] = [];
    await Promise.all(Array.from({ length: 5 }, async () => { while (ids.length < count) { const at = ids.push("") - 1, story = await matched(sites); if (contact) await story.make(); ids[at] = story.question_id; } }));
    return ids;
  };
  const talks = async () => {
    await allClosed(sites, "reg-4");
    slow = false;
    const [match, none] = [await visits(TAKEN_BACK, true), await visits(TAKEN_BACK, false)];
    slow = true;
    return { match, none };
  };
  let kept: Awaited<ReturnType<typeof talks>> | undefined;
  const each = (ids: string[], method: "GET" | "DELETE") => ids.map(id => async () => {
    const { body, ...answer } = await ask("reg-4", method, id);
    // Numbers and dates belong to the question itself, not to what the registry knows about it.
    return { ...answer, body: body.replace(/"(question_id|world_id|received_at|expires_at)":"[^"]+"/g, '"$1":"…"') };
  });

  return {
    about: { reference_version: REFERENCE.version, where: "on one computer, over HTTP, signed by a home" },
    checks: [
      { name: "Leaving a question, with and without a close child in the list", round: async () => ({ match: often(questions.match), none: often(questions.none) }) },
      { name: "The same, at a registry that writes a match down while it answers", control: true, round: async () => ({ match: often(questions.match, eager), none: often(questions.none, eager) }) },
      { name: "Reading a question back, with and without an open contact", round: async () => { kept ??= await talks(); return { match: each(kept.match, "GET"), none: each(kept.none, "GET") }; } },
      { name: "Taking a question back, with and without an open contact and a second home that is slow", round: async () => { const { match, none } = kept ?? await talks(); kept = undefined; return { match: each(match, "DELETE"), none: each(none, "DELETE") }; } },
    ],
    stop: async () => {
      slow = false;
      for (const { close } of [...Object.values(doors), ...Object.values(eager)]) close();
      await allClosed(sites, "reg-4");
      await sites.stop();
    },
  };
};
