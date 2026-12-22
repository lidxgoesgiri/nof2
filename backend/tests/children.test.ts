import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { after, before, test } from "node:test";
import { seedChildren } from "../scripts/lib/seed.ts";
import { REFERENCE } from "../src/reference/data.ts";
import { startSites, type Sites } from "./harness.ts";

let sites: Sites<"home-a" | "reg-1" | "reg-4" | "reg-5">;
before(async () => { sites = await startSites(["home-a", "reg-1", "reg-4", "reg-5"]); });
after(() => sites.stop());
const deep = async (site: "home-a" | "reg-1" | "reg-4" | "reg-5") => (await sites.send(site, "GET", "/health?deep=1"));

test("each registry holds its own children, and its health check says how many and from which reference data", async () => {
  for (const [site, children] of [["reg-1", 59], ["reg-4", 59], ["reg-5", 59]] as const) {
    const { status, body } = await deep(site);
    assert.equal(status, 200);
    assert.deepEqual({ children: body.children, reference_version: body.reference_version, database: body.database }, { children, reference_version: REFERENCE.version, database: "ok" });
  }
  const home = (await deep("home-a")).body;
  assert.equal(home.database, "ok");
  assert.ok(!("children" in home) && !("reference_version" in home));
});

test("filling the lists again keeps every verdict and contact, and brings changed rows up to date", async () => {
  const db = sites.db("reg-4"), world = id(), question = id();
  await db.query("INSERT INTO worlds (id, kind, expires_at) VALUES ($1, 'visitor', now() + interval '1 hour')", [world]);
  await db.query("INSERT INTO questions (id, world_id, home_id, source, signs, policy_version, body_hash, expires_at) VALUES ($1, $2, 'home-a', 'fictional', $3, 'v1', $4, now() + interval '1 hour')", [question, world, ["HP:0000966", "HP:0002046", "HP:0000508", "HP:0001337"], Buffer.alloc(32)]);
  await db.query("INSERT INTO verdicts (question_id, child_id, verdict) VALUES ($1, 'dahlia-059', 'look_closer')", [question]);
  await db.query("INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id) VALUES ($1, $2, 'dahlia-059', $3, $4)", [id(), question, id(), id()]);
  await db.query("UPDATE children SET label = 'old', reference_version = 'old' WHERE id = 'dahlia-059'");
  assert.equal((await deep("reg-4")).status, 503, "a list from other reference data must not be used");

  await seedChildren(db, "reg-4");
  const { rows: [now] } = await db.query("SELECT (SELECT count(*)::int FROM children) AS children, (SELECT count(*)::int FROM verdicts) AS verdicts, (SELECT count(*)::int FROM contacts) AS contacts, (SELECT label FROM children WHERE id = 'dahlia-059') AS label");
  assert.deepEqual(now, { children: 59, verdicts: 1, contacts: 1, label: "Made-up child, six years old" });
  assert.equal((await deep("reg-4")).status, 200);
});

test("filling the lists stops at a child that is not in the file, and changes nothing", async () => {
  const db = sites.db("reg-5");
  await db.query("UPDATE children SET id = 'elm-900', label = 'kept' WHERE id = 'elm-001'");
  await assert.rejects(seedChildren(db, "reg-5"), /elm-900/);
  assert.equal((await db.query("SELECT 1 FROM children WHERE id = 'elm-001'")).rowCount, 0);
});
