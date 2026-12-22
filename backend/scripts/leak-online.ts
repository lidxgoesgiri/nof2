// The first check of leak.ts again, on the registries on the internet: our own asking home leaves questions there, signed with its real key.
// Usage: npm run leak:online [-- --out evidence/leak-online.json]     needs the secrets of home-a that `npm run keys` made
import { randomUUID } from "node:crypto";
import { DIRECTORY, REGISTRY_IDS, type RegistryId } from "../src/platform/directory.ts";
import { siteKeys } from "../src/platform/keys.ts";
import { signedHeaders } from "../src/platform/signature.ts";
import { REFERENCE } from "../src/reference/data.ts";
import { pairsOfQuestions, type Asked } from "./leak.ts";
import { dealer } from "./lib/cohort.ts";
import { secretsOf } from "./lib/secrets.ts";

/** What the control adds to the time of a match. It says which difference can still be found over this network. */
const ADDED_MS = 10;

export default async () => {
  const keys = siteKeys(Buffer.from(secretsOf("home-a").SITE_KEY!, "base64url")), shuffle = dealer(Math.floor(Math.random() * 2 ** 31));
  const rules = Object.fromEntries(await Promise.all(REGISTRY_IDS.map(async id => [id, await (await fetch(`${DIRECTORY.production[id].origin}/api/v1/policy`)).json()]))) as Record<RegistryId, { version: string; min_signs: number }>;
  const questions = pairsOfQuestions(id => rules[id].min_signs);
  // A visit of its own that is over in an hour, so the nightly round deletes these questions.
  const world = { id: randomUUID(), expires_at: new Date(Date.now() + 3_600_000).toISOString() };
  const leave = async ({ registry, signs }: Asked, added = 0) => {
    const path = `/api/v1/questions/${randomUUID()}`, body = JSON.stringify({ world, source: "fictional", signs, policy_version: rules[registry].version });
    const request = { method: "PUT", body, headers: { "Content-Type": "application/json", ...signedHeaders(keys, "home-a", registry, "PUT", path, body) } }, started = performance.now();
    const response = await fetch(DIRECTORY.production[registry].origin + path, request), text = await response.text();
    if (response.status !== 202) throw new Error(`${registry} answered ${response.status}: ${text}`);
    return { status: response.status, headers: response.headers, body: text, ms: performance.now() - started + added };
  };
  // Six registries are six servers, so each has its own queue. In every queue the two kinds are mixed, in another order for every run, and go out one at a time.
  const asked = (added = 0) => async () => {
    const answers = { match: [] as Awaited<ReturnType<typeof leave>>[], none: [] as Awaited<ReturnType<typeof leave>>[] };
    await Promise.all(REGISTRY_IDS.map(async id => {
      const queue = (["match", "none"] as const).flatMap(kind => questions[kind].filter(({ registry }) => registry === id).map(one => ({ kind, one })));
      for (const { kind, one } of shuffle(queue)) answers[kind].push(await leave(one, kind === "match" ? added : 0));
    }));
    return { match: answers.match.map(answer => async () => answer), none: answers.none.map(answer => async () => answer) };
  };
  // The first question of a visit opens the visit at that registry, and the connection. It does not count.
  await Promise.all(REGISTRY_IDS.map(id => leave(questions.none.find(({ registry }) => registry === id)!)));

  return {
    about: { reference_version: REFERENCE.version, where: "the six registries on the internet, asked from one computer far away, signed by a home" },
    checks: [
      { name: "Leaving a question, with and without a close child in the list", ignore: ["x-vercel-id"], round: asked() },
      { name: `The same, with ${ADDED_MS} ms added when there is a close child`, control: true, ignore: ["x-vercel-id"], round: asked(ADDED_MS) },
    ],
  };
};
