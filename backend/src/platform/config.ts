import { ASKED_FOR } from "../llm/models.ts";
import { DIRECTORY, isSiteId, type Directory, type Environment, type SiteId } from "./directory.ts";
import { LOCAL_SITE_KEY, siteKeys } from "./keys.ts";
import { LIMITS, LOCAL_LIMITS, type Limits } from "./limits.ts";

export type Config = {
  siteId: SiteId;
  environment: Environment;
  databaseUrl: string;
  siteKey: Buffer;
  cronSecret: string;
  /** what this site pays for. An answer that has not begun after `startSeconds` comes from the script */
  model: { baseUrl: string; apiKey: string; name: string; startSeconds: number };
  commit: string;
  directory: Directory;
  limits: Limits;
  /** how long a home remembers the rules it read from a registry */
  registryCacheSeconds: number;
  /** how old an unanswered question must be before it is sent again */
  retryAfterSeconds: number;
  /** reaches other sites; tests put their own network here, so requests are signed for real */
  fetch: typeof fetch;
  log: (line: string) => void;
};

export const loadConfig = (env: Record<string, string | undefined>, directory: Directory = DIRECTORY): Config => {
  const online = env.VERCEL === "1";
  if (env.VERCEL_ENV === "preview") throw new Error("A preview address is not in sites/directory.json, so other sites would refuse it. Deploy to production.");
  if (!isSiteId(env.SITE_ID)) throw new Error("SITE_ID must be one of the sites in sites/directory.json");
  const siteId = env.SITE_ID, environment: Environment = online ? "production" : "local";
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  const siteKey = env.SITE_KEY ? Buffer.from(env.SITE_KEY, "base64url") : online ? undefined : LOCAL_SITE_KEY(siteId);
  if (siteKey?.length !== 32) throw new Error("SITE_KEY must be 32 random bytes in base64url");
  if (siteKeys(siteKey).publicKey !== directory[environment][siteId].public_key) throw new Error(`SITE_KEY does not belong to the public key of ${siteId} in sites/directory.json`);
  const cronSecret = env.CRON_SECRET ?? (online ? "" : "local cron secret");
  if (cronSecret.length < 16) throw new Error("CRON_SECRET must have at least 16 characters");
  return {
    siteId, environment, siteKey, cronSecret, directory,
    databaseUrl: env.DATABASE_URL,
    model: { baseUrl: env.LLM_BASE_URL || "https://api.otari.ai/api/v1", apiKey: env.LLM_API_KEY ?? "", name: env.LLM_MODEL || ASKED_FOR, startSeconds: 20 },
    commit: env.COMMIT_SHA || "dev",
    limits: online ? LIMITS : LOCAL_LIMITS,
    registryCacheSeconds: 60,
    retryAfterSeconds: 10,
    fetch: (...args) => fetch(...args),
    log: line => console.log(line),
  };
};
