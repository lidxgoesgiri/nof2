import { fillDesk } from "../registry/first-questions.ts";
import type { Queryable } from "./db.ts";
import type { Site } from "./site.ts";

/** A visitor's private, temporary copy of the demo. Eight sites know it by the same number. */
export type World = { id: string; kind: "visitor" | "review"; expiresAt: Date };

/**
 * Makes a world here, unless this site already has it. A registry's desk is never empty: other homes have asked before.
 * Returns the world as this site knows it, or nothing when it is over or of the other kind.
 */
export const openWorld = async (tx: Queryable, site: Site, world: World): Promise<World | undefined> => {
  const { rowCount } = await tx.query("INSERT INTO worlds (id, kind, expires_at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING", [world.id, world.kind, world.expiresAt]);
  if (rowCount && site.kind === "registry") await fillDesk(tx, site, world);
  const { rows: [here] } = await tx.query<{ expires_at: Date }>("SELECT expires_at FROM worlds WHERE id = $1 AND kind = $2 AND expires_at > now()", [world.id, world.kind]);
  return here && { ...world, expiresAt: here.expires_at };
};
