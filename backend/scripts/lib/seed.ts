import { readFileSync } from "node:fs";
import type pg from "pg";
import { transaction } from "../../src/platform/db.ts";
import type { RegistryId } from "../../src/platform/directory.ts";

const COLUMNS = ["source", "label", "signs", "pmid", "paper_title", "published_diagnosis", "home_id", "home_sample_id", "arrives_later", "reference_bar", "reference_version"];

/** Brings one registry's list in line with its file. Adds and updates, never deletes: verdicts and contacts hang on these rows. */
export const seedChildren = (pool: pg.Pool, id: RegistryId): Promise<number> => transaction(pool, async tx => {
  const text = readFileSync(new URL(`../../../sites/${id}/children.json`, import.meta.url), "utf8"), ids = (JSON.parse(text) as { id: string }[]).map(child => child.id);
  const { rows: strangers } = await tx.query<{ id: string }>("SELECT id FROM children WHERE id <> ALL ($1)", [ids]);
  if (strangers.length) throw new Error(`The database of ${id} holds children that are not in its file: ${strangers.map(child => child.id).join(", ")}`);
  await tx.query(`INSERT INTO children (id, ${COLUMNS.join(", ")}) SELECT id, ${COLUMNS.join(", ")} FROM jsonb_populate_recordset(NULL::children, $1::jsonb)
    ON CONFLICT (id) DO UPDATE SET ${COLUMNS.map(column => `${column} = EXCLUDED.${column}`).join(", ")}`, [text]);
  return ids.length;
});
