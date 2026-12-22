/** @typedef {{ ok: boolean, status?: number, reason?: string, title?: string } & Record<string, any>} Answer */

/**
 * Talks to this site's own server. It never throws: what goes wrong comes back as { ok: false, reason },
 * so the page and the agents can say the same thing about it.
 * @param {(path: string, init: { method: string, headers: Record<string, string>, body?: string }) => Promise<Response>} send
 * @returns {(method: string, path: string, body?: object, headers?: Record<string, string>) => Promise<Answer>}
 */
export const apiOver = send => async (method, path, body, headers = {}) => {
  try {
    const reply = await send(`/api/v1${path}`, { method, headers: { ...(body && { "Content-Type": "application/json" }), ...headers }, ...(body && { body: JSON.stringify(body) }) });
    const data = await reply.json().catch(() => ({}));
    return reply.ok ? { ok: true, status: reply.status, ...data } : { ok: false, reason: data.type?.split("/").pop() || "unavailable", title: data.title };
  } catch {
    return { ok: false, reason: "offline" };
  }
};

/** What a page in a real browser is made with. */
export const BROWSER = {
  call: apiOver((path, init) => fetch(path, init)),
  /** @param {string} name A file that is published with the page. */
  file: async name => (await fetch(new URL(`../${name}`, import.meta.url))).json(),
};

/** What an action answers with when the page itself says no. @param {string} reason */
export const no = (reason, more = {}) => ({ ok: false, reason, ...more });
/** Only the reason of a failure goes to an agent. @param {Answer} answer */
export const failed = ({ reason }) => no(reason ?? "unavailable");
