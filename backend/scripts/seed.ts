// Fills the list of one online registry: SITE_ID and MIGRATION_DATABASE_URL say which. Safe to run again.
import pg from "pg";
import { isRegistryId } from "../src/platform/directory.ts";
import { seedChildren } from "./lib/seed.ts";

const { SITE_ID: id, MIGRATION_DATABASE_URL: url } = process.env;
if (!isRegistryId(id) || !url) throw new Error("SITE_ID of a registry and MIGRATION_DATABASE_URL are needed");
const pool = new pg.Pool({ connectionString: url, max: 1 });
console.log(`${id}: ${await seedChildren(pool, id)} children`);
await pool.end();
