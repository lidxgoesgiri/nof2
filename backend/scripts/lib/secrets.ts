import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { SiteId } from "../../src/platform/directory.ts";

/** Where the secrets of the online sites are kept on this computer. Git never sees these files. */
export const secretFile = (name: SiteId | "shared") => new URL(`../../../.env.production.${name}`, import.meta.url);
export const secretsOf = (name: SiteId | "shared"): Record<string, string> => existsSync(secretFile(name)) ? parseEnv(readFileSync(secretFile(name), "utf8")) as Record<string, string> : {};
