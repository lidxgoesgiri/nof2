// Everything that can be checked on one computer, from an empty start: npm run verify
// It needs the Postgres of compose.yaml and Chrome. Only a check that fails shows what it printed.
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DIRECTORY } from "../src/platform/directory.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url)), LAST_SITE = `${Object.values(DIRECTORY.local).at(-1)!.origin}/api/v1/health`;
const seconds = (since: number) => `${((performance.now() - since) / 1000).toFixed(0)} s`;
const answers = () => fetch(LAST_SITE).then(({ ok }) => ok, () => false);
const output = (child: ChildProcess) => { let text = ""; for (const stream of [child.stdout, child.stderr]) stream?.on("data", part => { text += part; }); return () => text; };

const check = async (name: string, command: string): Promise<boolean> => {
  const since = performance.now(), child = spawn(command, { cwd: ROOT, shell: true }), printed = output(child);
  const good = await new Promise<number | null>(done => child.on("close", done)) === 0;
  console.log(`${good ? "ok  " : "FAIL"} ${name} (${seconds(since)})${good ? "" : `\n${printed()}`}`);
  return good;
};
/** Goes on only when everything so far is good. */
const all = async (...checks: Promise<boolean>[]) => { if ((await Promise.all(checks)).includes(false)) throw new Error("Not everything works."); };

if (await answers()) throw new Error("The sites are running. Stop `npm run dev` first: this command empties their databases.");
const since = performance.now();
let sites: ChildProcess | undefined;
try {
  await all(
    check("types", "npm run typecheck"),
    check("tests", "npm test"),
    check("the data files and the contract are what the scripts write", "npm run reference -- --check && npm run measure -- --check && npm run contract -- --check && npm run words -- --check"),
  );
  await all(check("an empty database for every site", "npm run reset"));
  // Without a key a script answers instead of a model, so every run sees the same answers.
  sites = spawn(process.execPath, ["--env-file-if-exists=.env", "backend/scripts/dev.ts"], { cwd: ROOT, env: { ...process.env, LLM_API_KEY: "" } });
  const printed = output(sites);
  while (!await answers()) { if (sites.exitCode !== null) throw new Error(`The sites did not start.\n${printed()}`); await new Promise(done => setTimeout(done, 200)); }
  await all(check("one visit over plain HTTP", "npm run smoke"));
  await all(check("whole stories in Chrome", "npm run e2e"));
  await all(check("the talks for a real model, with a script in its place", "npm run model -- --script"));
  await all(check("the texts for a real model, with a reader who makes no mistake in its place", "npm run model -- --words --script"));
  await all(check("the contest's own checker", "npm run conformance"));
} finally { sites?.kill(); }
// Alone, because it measures time.
await all(check("no answer gives a match away", "npm run leak"));
console.log(`Everything works (${seconds(since)}).`);
