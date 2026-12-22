import assert from "node:assert/strict";
import { DIRECTORY, type Environment, type SiteId } from "../../src/platform/directory.ts";

/** The sites a script talks to: those on this computer, or with --online those on the internet. */
export const ENVIRONMENT: Environment = process.argv.includes("--online") ? "production" : "local";

/** A browser at one site: it keeps its cookie and says which page it is on. Every answer has to be a good one. */
export const browser = (id: SiteId) => {
  const { origin } = DIRECTORY[ENVIRONMENT][id];
  let cookie = "";
  return async (method: string, path: string, body?: unknown) => {
    const answer = await fetch(origin + path, {
      method, signal: AbortSignal.timeout(60_000), ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { ...(method === "GET" ? {} : { Origin: origin }), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    });
    cookie = answer.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const text = await answer.text();
    assert.ok(answer.ok, `${method} ${origin}${path} answered ${answer.status}: ${text.slice(0, 200)}`);
    return JSON.parse(text);
  };
};
