// Brings the database of one online site up to date: SITE_ID and MIGRATION_DATABASE_URL say which.
import pg from "pg";
import { DIRECTORY, isSiteId } from "../src/platform/directory.ts";
import { limitTime, migrate } from "./lib/migrate.ts";

const { SITE_ID: id, MIGRATION_DATABASE_URL: url } = process.env;
if (!isSiteId(id) || !url) throw new Error("SITE_ID and MIGRATION_DATABASE_URL are needed");
const pool = new pg.Pool({ connectionString: url, max: 1 });
await limitTime(pool);
const done = await migrate(pool, DIRECTORY.sites[id].kind);
await pool.end();
console.log(`${id}: ${done.length ? done.join(", ") : "nothing to do"}`);
