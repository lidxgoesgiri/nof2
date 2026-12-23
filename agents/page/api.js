/** @typedef {{ ok: boolean, status?: number, reason?: string, retry_after?: number } & Record<string, any>} Answer `retry_after`: how many seconds to wait. */

/** The longest a page waits for an answer, in milliseconds. This site's server may wait eight seconds for a registry itself. */
export const LONGEST = 15_000;
/** And for what this site has at hand itself. */
const SHORT = 8_000;
/** @param {string} path Behind these two nobody waits for another site. */
const limitOf = path => path === "/seats" || path === "/policy" ? SHORT : LONGEST;

/**
 * Talks to this site's own server. It never throws: what goes wrong comes back as { ok: false, reason },
 * so the page and the agents can say the same thing about it.
 * @param {(path: string, init: { method: string, headers: Record<string, string>, signal: AbortSignal, body?: string }) => Promise<Response>} send
 * @returns {(method: string, path: string, body?: object, headers?: Record<string, string>) => Promise<Answer>}
 */
export const apiOver = send => async (method, path, body, headers = {}) => {
  try {
    const reply = await send(`/api/v1${path}`, { method, headers: { ...(body && { "Content-Type": "application/json" }), ...headers }, signal: AbortSignal.timeout(limitOf(path)), ...(body && { body: JSON.stringify(body) }) });
    const text = await reply.text();
    if (reply.ok) return { ok: true, status: reply.status, ...(text && JSON.parse(text)) };
    const problem = await Promise.resolve(text).then(JSON.parse).catch(() => ({}));
    return { ok: false, reason: problem.type?.split("/").pop() || "unavailable", retry_after: Number(reply.headers.get("Retry-After")) || undefined };
  } catch {
    // Nothing came, it took too long, or it is not what this site's server says.
    return { ok: false, reason: "offline" };
  }
};

/** What a page in a real browser is made with. */
export const BROWSER = {
  call: apiOver((path, init) => fetch(path, init)),
  /** @param {string} name A file that is published with the page. */
  file: async name => (await fetch(new URL(`../${name}`, import.meta.url), { signal: AbortSignal.timeout(SHORT) })).json(),
};

/** What an action answers with when the page itself says no. @param {string} reason */
export const no = (reason, more = {}) => ({ ok: false, reason, ...more });
/** Only the reason of a failure goes to an agent. @param {Answer} answer */
export const failed = ({ reason }) => no(reason ?? "unavailable");
