// Puts the newest commit of main on all eight sites, and walks one visit through them.
// Usage: npm run release             needs `npm run keys -- --push` once before
//        npm run release -- --build  only builds the eight sites, without an account and without sending anything
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadConfig } from "../src/platform/config.ts";
import { DIRECTORY, isRegistryId, SITE_IDS, type SiteId } from "../src/platform/directory.ts";
import { fewAtOnce } from "./lib/few-at-once.ts";
import { limitTime, migrate } from "./lib/migrate.ts";
import { secretsOf } from "./lib/secrets.ts";
import { seedChildren } from "./lib/seed.ts";
import { projectOf, vercel } from "./lib/vercel.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url)), AT_ONCE = 4, onlyBuild = process.argv.includes("--build");
const run = (command: string) => execSync(command, { cwd: ROOT, encoding: "utf8" }).trim(), commit = run("git rev-parse --short HEAD");

if (run("git status --porcelain")) throw new Error("Commit your changes first: only a commit can be released.");
if (!onlyBuild) {
  run("git fetch --quiet origin main");
  if (run("git rev-parse HEAD") !== run("git rev-parse origin/main")) throw new Error("Only the newest commit of main can be released.");
  // The server's own check: a wrong or missing secret stops here and not online.
  for (const id of SITE_IDS) loadConfig({ ...secretsOf(id), VERCEL: "1" });
  // A sign-in lasts eight hours. Whichever program comes next renews it, and on Windows several at once stop each other.
  await vercel("whoami");
}

const work = mkdtempSync(path.join(tmpdir(), "nof2-release-"));
const each = async (name: string, todo: (id: SiteId, copy: string) => Promise<unknown>) => {
  const since = performance.now();
  await fewAtOnce(SITE_IDS, AT_ONCE, id => todo(id, path.join(work, id)));
  console.log(`ok   ${name} (${Math.round((performance.now() - since) / 1000)} s)`);
};
try {
  // Every site is built from its own fresh copy of the commit, so nothing that is only on this computer can go along.
  await each(`eight builds of ${commit}`, async (id, copy) => {
    run(`git clone --quiet --local . "${copy}"`);
    if (onlyBuild) {
      mkdirSync(path.join(copy, ".vercel"));
      writeFileSync(path.join(copy, ".vercel/project.json"), JSON.stringify({ projectId: "none", orgId: "none", settings: { framework: null } }));
    } else await vercel(`link --yes --project ${projectOf(id)}`, { cwd: copy });
    await vercel("build --prod --yes", { cwd: copy, env: { SITE_ID: id } });
  });
  if (!onlyBuild) {
    await each("databases up to date, lists filled", async id => {
      const pool = new pg.Pool({ connectionString: secretsOf(id).MIGRATION_DATABASE_URL, max: 1 });
      try { await limitTime(pool); await migrate(pool, DIRECTORY.sites[id].kind); if (isRegistryId(id)) await seedChildren(pool, id); } finally { await pool.end(); }
    });
    await each("eight deployments", (_, copy) => vercel(`deploy --prebuilt --prod --yes --env COMMIT_SHA=${commit}`, { cwd: copy }));
    await each("every site runs this commit", async id => {
      const { origin } = DIRECTORY.production[id], running = async () => (await (await fetch(`${origin}/api/v1/health`)).json() as { commit: string }).commit;
      // An address can lead to the deployment before this one for some seconds more.
      for (let tries = 1, now; (now = await running()) !== commit; tries++) { if (tries === 10) throw new Error(`${origin} runs ${now}, not ${commit}`); await wait(3000); }
    });
    console.log(run("npm run --silent smoke -- --online"));
  }
} finally {
  // Windows may still hold a file. That must not take the place of the reason why a release stopped.
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (error) { console.error(`Could not delete ${work}: ${(error as Error).message}`); }
}
