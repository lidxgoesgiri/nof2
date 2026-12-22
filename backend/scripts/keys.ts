// Makes the secrets of the eight online sites in .env.production.<site>, and writes the public keys into sites/directory.json.
// Usage: npm run keys             a key that exists stays, because the other sites know its public half
//        npm run keys -- --push   also copies the secrets into each site's Vercel project
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { loadConfig } from "../src/platform/config.ts";
import { DIRECTORY, SITE_IDS } from "../src/platform/directory.ts";
import { siteKeys } from "../src/platform/keys.ts";
import { keep } from "./lib/keep.ts";
import { secretFile, secretsOf } from "./lib/secrets.ts";
import { projectOf, vercel } from "./lib/vercel.ts";

const fresh = () => randomBytes(32).toString("base64url"), directory = structuredClone(DIRECTORY);
for (const id of SITE_IDS) {
  const have = secretsOf(id), missing = Object.entries({ SITE_ID: id, DATABASE_URL: "", MIGRATION_DATABASE_URL: "", SITE_KEY: fresh(), CRON_SECRET: fresh() }).filter(([name, value]) => !have[name] && (value || !(name in have)));
  // Added at the end, so nothing that somebody filled in by hand is ever lost.
  if (missing.length) appendFileSync(secretFile(id), `\n${missing.map(line => line.join("=")).join("\n")}\n`, { mode: 0o600 });
  directory.production[id].public_key = siteKeys(Buffer.from(secretsOf(id).SITE_KEY!, "base64url")).publicKey;
}
keep("sites/directory.json", `${JSON.stringify(directory, null, 2)}\n`);

const empty = SITE_IDS.flatMap(id => ["DATABASE_URL", "MIGRATION_DATABASE_URL"].filter(name => !secretsOf(id)[name]).map(name => `${name} in .env.production.${id}`));
if (empty.length) console.log(`Still empty:\n  ${empty.join("\n  ")}`);

if (process.argv.includes("--push")) for (const id of SITE_IDS) {
  const { MIGRATION_DATABASE_URL: _onlyForScripts, ...own } = secretsOf(id), values = { ...secretsOf("shared"), ...own };
  // The server's own check: a wrong value stops here and not online.
  loadConfig({ ...values, VERCEL: "1" }, directory);
  // This fails when the project exists. If it fails for another reason, so does the next line.
  await vercel(`project add ${projectOf(id)}`).catch(() => {});
  for (const [name, value] of Object.entries(values)) if (value) await vercel(`env add ${name} production --force --sensitive --yes --project ${projectOf(id)}`, { input: value });
  console.log(`${projectOf(id)} has its secrets`);
}
