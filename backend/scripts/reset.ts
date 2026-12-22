// Puts the local databases back to their first day. Works only on this computer.
import pg from "pg";
import { DIRECTORY, isRegistryId, SITE_IDS } from "../src/platform/directory.ts";
import { LOCAL_POSTGRES, isThisComputer, localDatabase } from "./lib/local.ts";
import { limitTime, migrate } from "./lib/migrate.ts";
import { seedChildren } from "./lib/seed.ts";

if (!isThisComputer(LOCAL_POSTGRES)) throw new Error("reset only works on a Postgres on this computer");
const admin = new pg.Client(LOCAL_POSTGRES);
await admin.connect();
for (const id of SITE_IDS) {
  const { name, password, url } = localDatabase(id);
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`DROP ROLE IF EXISTS ${name}`);
  await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}'`);
  await admin.query(`CREATE DATABASE ${name} OWNER ${name}`);
  await admin.query(`REVOKE CONNECT, TEMPORARY ON DATABASE ${name} FROM PUBLIC`);
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  await limitTime(pool);
  await migrate(pool, DIRECTORY.sites[id].kind);
  if (isRegistryId(id)) await seedChildren(pool, id);
  await pool.end();
}
await admin.end();
console.log(`${SITE_IDS.length} local databases are ready: no visitors yet, and every registry has its list`);
