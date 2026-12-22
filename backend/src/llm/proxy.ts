import { z } from "@hono/zod-openapi";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { Readable } from "node:stream";
import { noted, type Env } from "../platform/http.ts";
import { MODEL_BODY_BYTES } from "../platform/limits.ts";
import { addressOf, countUse } from "../platform/rate.ts";
import { seatOf } from "../platform/seats.ts";
import type { Site } from "../platform/site.ts";
import { scriptedAnswer } from "./script.ts";

/** The models this site pays for, and what the server adds to a call. A model that can reason also needs its reasoning turned off here. */
export const MODELS = { "alibaba/qwen3.8-flash": { max_tokens: 1200 } } as const;
const SECONDS = 90;

const BUTTONS = "the buttons on the page: every step works without a model.";
const OWN_KEY = `You can add your own AI key under "AI model settings", or use ${BUTTONS}`;
const SAYS = {
  origin: [403, "Only this site's own page may use its model."],
  seat: [401, "This page has no seat at this site yet. Reload it and try again."],
  reviewer: [401, "The review pages work without a model, so that every answer is the reviewer's own."],
  long: [413, `This chat has become too long. Start a new one, or use ${BUTTONS}`],
  shape: [400, `This message cannot be answered here. Start a new chat, or use ${BUTTONS}`],
  fast: [429, `Too many messages from your address within one hour. ${OWN_KEY}`],
  used: [429, `The assistant of this demo has answered as much as it can for today. ${OWN_KEY}`],
  busy: [429, `The model is busy. Try again in a moment, or use ${BUTTONS}`],
  lost: [502, `The model did not answer. Try again in a moment, or use ${BUTTONS}`],
  off: [503, `This site's assistant is not available right now. ${OWN_KEY}`],
  fault: [500, `Something went wrong on our side. Try again in a moment, or use ${BUTTONS}`],
} as const satisfies Record<string, readonly [ContentfulStatusCode, string]>;

/** Refusals are plain text, because the chat shows them to the visitor word for word. */
const refuse = (c: Context<Env>, why: keyof typeof SAYS, retryAfter?: number): Response => {
  c.set("failure", { ...c.get("failure"), problem: `model-${why}` });
  return c.text(SAYS[why][1], SAYS[why][0], retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) });
};

// Text only: a picture or a file would leave the page without the family having agreed to it, and costs far more.
// Keys inside a message that are not named here are kept, because some models refuse a conversation that lost them.
const Named = z.looseObject({ name: z.string() });
const Message = z.looseObject({ role: z.string(), content: z.string().nullable(), tool_call_id: z.string().optional(), tool_calls: z.array(z.looseObject({ id: z.string().optional(), function: Named })).optional() })
  .refine(({ role, content, tool_calls }) => content !== null || (role === "assistant" && !!tool_calls?.length));
const FunctionTool = z.looseObject({ type: z.literal("function"), function: Named });
const Asked = z.object({
  model: z.enum(Object.keys(MODELS) as (keyof typeof MODELS)[]),
  messages: z.array(Message).min(1),
  tools: z.array(FunctionTool).optional(),
  tool_choice: z.union([z.enum(["auto", "none", "required"]), FunctionTool]).optional(),
  stream: z.boolean().optional(),
});

/** Passes an answer on as it comes, and says how much it was once it ends or breaks off. */
async function* counted(answer: AsyncIterable<Uint8Array>, done: (whole: boolean, bytes: number) => void) {
  let bytes = 0, whole = false;
  try {
    for await (const chunk of answer) { bytes += chunk.byteLength; yield chunk; }
    whole = true;
  } finally { done(whole, bytes); }
}

/**
 * What answers a visitor without a key: the page calls this address, and the site's own key goes out from here. A site that has none answers from its script.
 * The browser's Authorization header and cookies stay here. A visitor's own key never comes by: the page sends it to the provider.
 */
export const modelProxy = (site: Site) => {
  const app = new Hono<Env>(), { config } = site;
  const siteDay = site.kind === "home" ? "modelHomePerDay" : "modelRegistryPerDay";

  app.onError((error, c) => refuse(c, noted(c, error).kind === "unavailable" ? "off" : "fault"));
  app.use(async (c, next) => { await next(); c.header("Access-Control-Allow-Origin", site.origin); });
  app.options("/chat/completions", c => c.body(null, 204, { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" }));
  app.post("/chat/completions",
    async (c, next) => {
      if (c.req.header("origin") !== site.origin) return refuse(c, "origin");
      const seat = await seatOf(c, site);
      if (!seat || seat.role === "reviewer") return refuse(c, seat ? "reviewer" : "seat");
      await next();
    },
    bodyLimit({ maxSize: MODEL_BODY_BYTES, onError: c => refuse(c, "long") }),
    async c => {
      const { data: asked } = Asked.safeParse(await c.req.json().catch(() => undefined));
      if (!asked) return refuse(c, "shape");
      const address = addressOf(c, site);
      for (const [limit, who, why] of [["modelPerHour", address, "fast"], ["modelPerDay", address, "used"], [siteDay, "everyone", "used"]] as const) {
        const wait = await countUse(site, `${limit}:${who}`, config.limits[limit]);
        if (wait !== undefined) return refuse(c, why, wait);
      }
      if (!config.model.apiKey) return scriptedAnswer(asked);

      const started = performance.now(), visitor = c.req.raw.signal, late = AbortSignal.timeout(SECONDS * 1000);
      const note = (status: number | undefined, bytes: number) => config.log(JSON.stringify({
        time: new Date().toISOString(), request_id: c.get("requestId"), site: site.id, to: "model", model: asked.model,
        status: status ?? (visitor.aborted ? "left" : late.aborted ? "timeout" : "lost"), ms: Math.round(performance.now() - started), bytes,
      }));
      let answer: Response;
      try {
        answer = await config.fetch(`${config.model.baseUrl}/chat/completions`, {
          method: "POST", redirect: "error", signal: AbortSignal.any([visitor, late]),
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.model.apiKey}` },
          body: JSON.stringify({ ...asked, ...MODELS[asked.model] }),
        });
      } catch { note(undefined, 0); return refuse(c, "lost"); }
      if (answer.status !== 200 || !answer.body) {
        // What the provider says here can hold part of the key, the account's name or its budget.
        await answer.body?.cancel();
        note(answer.status, 0);
        return refuse(c, answer.status === 429 ? "busy" : "lost");
      }
      const passed = Readable.toWeb(Readable.from(counted(answer.body, (whole, bytes) => note(whole ? 200 : undefined, bytes)))) as ReadableStream;
      return c.body(passed, 200, { "Content-Type": answer.headers.get("content-type") ?? "text/event-stream" });
    });
  return app;
};
