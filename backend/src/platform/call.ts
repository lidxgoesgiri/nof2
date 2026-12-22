import type { SiteId } from "./directory.ts";
import { signedHeaders } from "./signature.ts";
import type { Site } from "./site.ts";

const SECONDS = 8, MAX_ANSWER_BYTES = 64 * 1024;

type Call = {
  to: SiteId; method: "GET" | "PUT" | "POST" | "DELETE";
  /** as the log shows it; the number that replaces :id is never logged */
  route: string; id?: string; query?: string;
  body?: unknown; headers?: Record<string, string>; requestId: string; seconds?: number; signal?: AbortSignal;
};
export type Reply = { status: number; body: any };

const readUpTo = async (response: Response, limit: number): Promise<string | undefined> => {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) return;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};

/**
 * Asks another site from the directory something, signed with this site's key.
 * No answer in time, a broken line, a redirect, an oversized answer and a 5xx all come back as undefined:
 * the other site may or may not have done what was asked, so the caller has to ask again with the same number.
 */
export const callSite = async (site: Site, { to, method, route, id = "", query = "", body, headers = {}, requestId, seconds = SECONDS, signal }: Call): Promise<Reply | undefined> => {
  const { config, keys } = site, path = `/api/v1${route.replace(":id", id)}${query}`, raw = body === undefined ? "" : JSON.stringify(body), started = performance.now();
  let status: number | "timeout" | "lost" = "lost", reply: Reply | undefined;
  try {
    const response = await config.fetch(config.directory[config.environment][to].origin + path, {
      method, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(seconds * 1000), ...(signal ? [signal] : [])]),
      headers: { ...(raw ? { "Content-Type": "application/json" } : {}), "X-Request-Id": requestId, ...signedHeaders(keys, site.id, to, method, path, raw), ...headers },
      ...(raw ? { body: raw } : {}),
    });
    status = response.status;
    const text = await readUpTo(response, MAX_ANSWER_BYTES);
    if (status < 500 && !response.redirected && text !== undefined) reply = { status, body: text ? JSON.parse(text) : undefined };
  } catch (error) {
    if (["TimeoutError", "AbortError"].includes((error as Error)?.name)) status = "timeout";
  }
  config.log(JSON.stringify({ time: new Date().toISOString(), request_id: requestId, site: site.id, to, method, route, status, ms: Math.round(performance.now() - started) }));
  return reply;
};
