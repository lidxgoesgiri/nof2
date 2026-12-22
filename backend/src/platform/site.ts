import type { Config } from "./config.ts";
import { makePool } from "./db.ts";
import { siteKeys } from "./keys.ts";

/** One running site: its settings, its own database and its own keys. Nothing is shared between two sites. */
export const createSite = (config: Config, db = makePool(config)) => {
  const { kind, name } = config.directory.sites[config.siteId];
  return { id: config.siteId, kind, name, origin: config.directory[config.environment][config.siteId].origin, config, db, keys: siteKeys(config.siteKey) };
};
export type Site = ReturnType<typeof createSite>;
