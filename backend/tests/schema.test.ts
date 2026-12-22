import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { limitTime } from "../scripts/lib/migrate.ts";
import { makePool } from "../src/platform/db.ts";
import { startSites, type Sites } from "./harness.ts";

// The rules the product relies on are kept by the database itself, not only by the code in front of it.
let sites: Sites<"home-a" | "reg-1">, home: pg.Pool, registry: pg.Pool;
const HASH = Buffer.alloc(32, 7), FOUR = ["HP:0000001", "HP:0000002", "HP:0000003", "HP:0000004"];
const world = id(), otherWorld = id();
before(async () => {
  sites = await startSites(["home-a", "reg-1"]);
  home = sites.db("home-a"); registry = sites.db("reg-1");
  for (const db of [home, registry]) await db.query("INSERT INTO worlds (id, kind, expires_at) VALUES ($1, 'visitor', now() + interval '72 hours'), ($2, 'visitor', now() + interval '72 hours')", [world, otherWorld]);
});
after(() => sites.stop());

const accepts = (db: pg.Pool, sql: string, values: unknown[] = []) => db.query(sql, values);
const refuses = async (code: string, db: pg.Pool, sql: string, values: unknown[] = []) => {
  await assert.rejects(db.query(sql, values), (error: { code?: string }) => { assert.equal(error.code, code, `${sql} ${JSON.stringify(values)}`); return true; });
};
const CHECK = "23514", UNIQUE = "23505", FOREIGN = "23503", MISSING = "23502";

test("worlds and seats", async () => {
  await refuses(CHECK, home, "INSERT INTO worlds (id, kind, expires_at) VALUES ($1, 'visitor', now() - interval '1 hour')", [id()]);
  await refuses(CHECK, home, "INSERT INTO seats VALUES ($1, $2, 'admin')", [HASH, world]);
});

test("a question holds four to twelve signs and no words, and a child has one open question at a time", async () => {
  const ask = "INSERT INTO asks (id, world_id, sample_id, source, signs, body_hash) VALUES ($1, $2, $3, 'fictional', $4, $5)", first = id();
  await accepts(home, ask, [first, world, "f1", FOUR, HASH]);
  await refuses(UNIQUE, home, ask, [id(), world, "f1", FOUR, HASH]);
  await accepts(home, ask, [id(), otherWorld, "f1", FOUR, HASH]);
  for (const signs of [FOUR.slice(1), Array(13).fill("HP:0000001"), [...FOUR, "he never sweats"], [...FOUR, null]]) await refuses(CHECK, home, ask, [id(), world, "f2", signs, HASH]);
  await accepts(home, "UPDATE asks SET taken_back_at = now() WHERE id = $1", [first]);
  await accepts(home, ask, [id(), world, "f1", FOUR, HASH]);
});

test("envelopes, terms, doors and letters at a home", async () => {
  const ask = id(), question = id(), door = id(), envelope = "INSERT INTO envelopes (question_id, ask_id, registry_id, policy_version, state, refusal) VALUES ($1, $2, $3, 'v1', $4, $5)";
  await accepts(home, "INSERT INTO asks (id, world_id, sample_id, source, signs, body_hash) VALUES ($1, $2, 'f3', 'fictional', $3, $4)", [ask, world, FOUR, HASH]);
  await accepts(home, envelope, [question, ask, "reg-1", "waiting", null]);
  await refuses(UNIQUE, home, envelope, [id(), ask, "reg-1", "waiting", null]);
  await refuses(CHECK, home, envelope, [id(), ask, "reg-2", "refused", null]);
  await refuses(CHECK, home, envelope, [id(), ask, "reg-2", "sealed", "policy-changed"]);

  const terms = "INSERT INTO contact_terms (world_id, sample_id, language, channel, companion, first_share, photos, pace) VALUES ($1, 'f1', $2, '{letters}', '{coordinator_present}', '{shared_signs}', '{never}', '{no_deadline}')";
  await refuses(CHECK, home, terms, [world, ["klingon"]]);
  await refuses(CHECK, home, terms, [world, []]);
  await accepts(home, terms, [world, ["es", "en"]]);

  const makeDoor = "INSERT INTO doors (id, world_id, registry_id, side, sample_id, question_id, token_hash) VALUES ($1, $2, $3, $4, 'f1', $5, $6)";
  await refuses(CHECK, home, makeDoor, [id(), world, "reg-1", "asker", null, HASH]);
  await refuses(CHECK, home, makeDoor, [id(), world, "reg-1", "listed", question, HASH]);
  await refuses(FOREIGN, home, makeDoor, [id(), world, "reg-2", "asker", question, HASH]);
  await accepts(home, makeDoor, [door, world, "reg-1", "asker", question, HASH]);
  await accepts(home, makeDoor, [id(), world, "reg-1", "listed", null, HASH]);

  await refuses(CHECK, home, "INSERT INTO door_checks (door_id, proposal) VALUES ($1, 'letters|es')", [door]);
  const proposal = "INSERT INTO door_checks (door_id, proposal) VALUES ($1, 'es|letters|coordinator_present|shared_signs|never|no_deadline') ON CONFLICT DO NOTHING";
  assert.equal((await accepts(home, proposal, [door])).rowCount, 1);
  assert.equal((await accepts(home, proposal, [door])).rowCount, 0);

  await refuses(MISSING, home, "INSERT INTO letters (door_id, language, shared_signs) VALUES ($1, 'es', $2)", [door, FOUR]);
  await accepts(home, "INSERT INTO letters (door_id, language, channel, companion, first_share, photos, pace, shared_signs) VALUES ($1, 'es', 'letters', 'coordinator_present', 'shared_signs', 'never', 'no_deadline', $2)", [door, FOUR]);
  await refuses(CHECK, home, "UPDATE letters SET shared_signs = ARRAY['he never sweats'] WHERE door_id = $1", [door]);
  await refuses(CHECK, home, "UPDATE letters SET shared_signs = ARRAY['HP:0000001', NULL] WHERE door_id = $1", [door]);
  await refuses(CHECK, home, "UPDATE letters SET other_first_name = 'Rosa' WHERE door_id = $1", [door]);
  await accepts(home, "UPDATE letters SET first_share = 'first_names', other_first_name = 'Rosa' WHERE door_id = $1", [door]);
  await refuses(CHECK, home, "UPDATE letters SET other_country = 'Peru' WHERE door_id = $1", [door]);

  await accepts(home, "UPDATE envelopes SET state = 'refused', refusal = 'policy-changed' WHERE question_id = $1", [question]);
  await refuses(CHECK, home, "UPDATE envelopes SET state = 'taking_back' WHERE question_id = $1", [question]);
  await accepts(home, "UPDATE envelopes SET state = 'taking_back', refusal = NULL WHERE question_id = $1", [question]);
});

const VERDICT = "INSERT INTO verdicts (question_id, child_id, verdict) VALUES ($1, $2, $3)";
const CONTACT = "INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id) VALUES ($1, $2, $3, $4, $5)";
const made = id(), published = id();

test("children and questions at a registry are either from a paper or made up, never half of each", async () => {
  const child = "INSERT INTO children (id, source, label, signs, pmid, paper_title, published_diagnosis, home_id, home_sample_id, reference_bar, reference_version) VALUES ($1, $2, $1, $3, $4, $5, $6, $7, $8, 0.5, 'r1')";
  await accepts(registry, child, ["pub-1", "published", FOUR, "20979188", "A paper", "A diagnosis", null, null]);
  await accepts(registry, child, ["fic-1", "fictional", FOUR, null, null, null, "home-b", "b1"]);
  await refuses(CHECK, registry, child, ["pub-2", "published", FOUR, "1", "A", "D", "home-b", "b1"]);
  await refuses(CHECK, registry, child, ["fic-2", "fictional", FOUR, "1", "A", "D", "home-b", "b1"]);
  await refuses(CHECK, registry, child, ["pub-3", "published", FOUR, null, null, null, null, null]);
  const question = "INSERT INTO questions (id, world_id, home_id, source, pmid, signs, policy_version, body_hash, expires_at) VALUES ($1, $2, 'home-a', $3, $4, $5, 'v1', $6, now() + interval '72 hours')";
  await accepts(registry, question, [made, world, "fictional", null, FOUR, HASH]);
  await accepts(registry, question, [published, world, "published", "24613577", FOUR, HASH]);
  await refuses(CHECK, registry, question, [id(), world, "published", null, FOUR, HASH]);
});

test("a contact needs a closer look, two made-up families, and happens once per pair", async () => {
  await refuses(FOREIGN, registry, CONTACT, [id(), made, "fic-1", id(), id()]);
  await accepts(registry, VERDICT, [made, "fic-1", "cannot_tell"]);
  await refuses(FOREIGN, registry, CONTACT, [id(), made, "fic-1", id(), id()]);
  await accepts(registry, "UPDATE verdicts SET verdict = 'look_closer' WHERE question_id = $1", [made]);
  await accepts(registry, VERDICT, [made, "pub-1", "look_closer"]);
  await accepts(registry, VERDICT, [published, "fic-1", "look_closer"]);
  await refuses(CHECK, registry, "INSERT INTO verdicts (question_id, child_id, verdict) VALUES ($1, 'pub-1', 'same_disease')", [published]);
  await refuses(FOREIGN, registry, CONTACT, [id(), made, "pub-1", id(), id()]);
  await refuses(FOREIGN, registry, CONTACT, [id(), published, "fic-1", id(), id()]);
  await refuses(CHECK, registry, "INSERT INTO contacts (id, question_id, question_source, child_id, asker_door_id, listed_door_id) VALUES ($1, $2, 'published', 'fic-1', $3, $4)", [id(), published, id(), id()]);

  const contact = id();
  await accepts(registry, CONTACT, [contact, made, "fic-1", id(), id()]);
  await refuses(UNIQUE, registry, CONTACT, [id(), made, "fic-1", id(), id()]);
  await refuses(FOREIGN, registry, "UPDATE verdicts SET verdict = 'not_related' WHERE question_id = $1 AND child_id = 'fic-1'", [made]);
  await refuses(FOREIGN, registry, "DELETE FROM children WHERE id = 'fic-1'");
  await refuses(CHECK, registry, "UPDATE contacts SET language = 'es' WHERE id = $1", [contact]);
  await refuses(CHECK, registry, "UPDATE contacts SET state = 'sending' WHERE id = $1", [contact]);
  await refuses(CHECK, registry, "UPDATE contacts SET state = 'closed' WHERE id = $1", [contact]);
  await accepts(registry, "UPDATE contacts SET state = 'sending', language = 'es', channel = 'letters', companion = 'coordinator_present', first_share = 'shared_signs', photos = 'never', pace = 'no_deadline' WHERE id = $1", [contact]);
});

test("deleting a world leaves nothing of it behind, except the doors that still have to be closed", async () => {
  await accepts(registry, "INSERT INTO door_closings (door_id, home_id) SELECT asker_door_id, 'home-a' FROM contacts");
  await refuses(CHECK, registry, "INSERT INTO door_closings (door_id, home_id) VALUES ($1, 'reg-1')", [id()]);
  const childrenBefore = Number((await registry.query("SELECT count(*) AS n FROM children")).rows[0].n);
  await accepts(registry, "DELETE FROM questions WHERE id = $1", [made]);
  assert.equal((await accepts(registry, "SELECT 1 FROM contacts")).rowCount, 0);
  for (const db of [home, registry]) await db.query("DELETE FROM worlds");
  const count = async (db: pg.Pool, tables: string[]) => Number((await db.query(`SELECT ${tables.map(t => `(SELECT count(*) FROM ${t})`).join(" + ")} AS n`)).rows[0].n);
  assert.equal(await count(home, ["asks", "envelopes", "doors", "door_checks", "letters", "contact_terms", "seats"]), 0);
  assert.equal(await count(registry, ["questions", "verdicts", "contacts", "arrivals", "seats"]), 0);
  assert.equal(await count(registry, ["door_closings"]), 1);
  assert.equal(await count(registry, ["children"]), childrenBefore);
});

test("every reference to another table can be followed quickly", async () => {
  for (const db of [home, registry]) {
    const { rows } = await db.query(`SELECT c.conrelid::regclass::text || '.' || c.conname AS missing FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indpred IS NULL AND i.indkey[0] = c.conkey[1])`);
    assert.deepEqual(rows, []);
  }
});

test("a statement that takes longer than fifteen seconds is stopped, and the database itself sees to that", async () => {
  const name = `t_${id().slice(0, 8)}`, url = new URL(sites.sites["home-a"].site.config.databaseUrl);
  url.pathname = `/${name}`;
  await home.query(`CREATE DATABASE ${name}`);
  try {
    const owner = new pg.Pool({ connectionString: url.href, max: 1 }), pool = makePool({ databaseUrl: url.href, environment: "local" });
    await limitTime(owner);
    await owner.end();
    assert.deepEqual((await pool.query("SHOW statement_timeout")).rows, [{ statement_timeout: "15s" }]);
    await pool.end();
  } finally { await home.query(`DROP DATABASE ${name} WITH (FORCE)`); }
});

test("running the migrations again changes nothing", async () => {
  const { migrate } = await import("../scripts/lib/migrate.ts");
  assert.deepEqual(await migrate(home, "home"), []);
});
