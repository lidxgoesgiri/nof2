import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadConfig } from "./config.ts";
import { DIRECTORY } from "./directory.ts";
import { siteKeys } from "./keys.ts";

const local = { SITE_ID: "reg-4", DATABASE_URL: "postgres://x" };
const key = randomBytes(32);
const directory = { ...DIRECTORY, production: { ...DIRECTORY.production, "reg-4": { origin: "https://example.test", public_key: siteKeys(key).publicKey } } };
const online = { ...local, VERCEL: "1", VERCEL_ENV: "production", SITE_KEY: key.toString("base64url"), CRON_SECRET: "c".repeat(16), COMMIT_SHA: "a1b2c3d" };

test("on this computer only the site and its database are needed", () => {
  const config = loadConfig(local);
  assert.equal(config.environment, "local");
  assert.equal(config.commit, "dev");
  assert.equal(config.siteId, "reg-4");
});

test("online the site starts with its own secrets", () => {
  const config = loadConfig(online, directory);
  assert.equal(config.environment, "production");
  assert.equal(config.commit, "a1b2c3d");
  assert.deepEqual(config.siteKey, key);
});

test("the site refuses to start when something is missing or wrong", () => {
  const refuses = (env: Record<string, string | undefined>, reason: RegExp) => assert.throws(() => loadConfig(env, directory), reason);
  refuses({ ...local, SITE_ID: undefined }, /SITE_ID/);
  refuses({ ...local, SITE_ID: "reg-9" }, /SITE_ID/);
  refuses({ ...local, DATABASE_URL: "" }, /DATABASE_URL/);
  refuses({ ...online, VERCEL_ENV: "preview" }, /preview/);
  refuses({ ...online, SITE_KEY: undefined }, /SITE_KEY/);
  refuses({ ...online, SITE_KEY: "c2hvcnQ" }, /SITE_KEY/);
  refuses({ ...online, SITE_KEY: randomBytes(32).toString("base64url") }, /directory/);
  refuses({ ...online, CRON_SECRET: "short" }, /CRON_SECRET/);
});

test("limits are a hundred times wider on this computer, and real online", () => {
  assert.equal(loadConfig(local).limits.newWorlds.max, 6000);
  assert.equal(loadConfig(online, directory).limits.newWorlds.max, 60);
});
