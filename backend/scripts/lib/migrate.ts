import { readdirSync, readFileSync } from "node:fs";
import type pg from "pg";
import { transaction } from "../../src/platform/db.ts";

const FOLDER = new URL("../../migrations/", import.meta.url);

/** Runs the migrations of one kind of site that its database has not seen yet, each in its own transaction. */
export const migrate = async (pool: pg.Pool, kind: "home" | "registry"): Promise<string[]> => {
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done: string[] = [];
  for (const name of readdirSync(FOLDER).filter(file => file.endsWith("_shared.sql") || file.endsWith(`_${kind}.sql`)).sort()) {
    await transaction(pool, async tx => {
      await tx.query("LOCK TABLE schema_migrations IN EXCLUSIVE MODE");
      if ((await tx.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name])).rowCount) return;
      await tx.query(readFileSync(new URL(name, FOLDER), "utf8"));
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      done.push(name);
    });
  }
  return done;
};
