import { OpenAPIHono, z } from "@hono/zod-openapi";
import { randomBytes } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { isDatabaseDown } from "./db.ts";
import type { SiteId } from "./directory.ts";
import { BODY_BYTES } from "./limits.ts";
import { Problem, problemAnswer, PROBLEMS, type ProblemKind } from "./problem.ts";
import type { Seat } from "./seats.ts";
import type { Site } from "./site.ts";

export type Env = { Variables: { requestId: string; failure?: { problem: string; error?: { name: string; code?: string; stack?: string } }; seat: Seat; caller: SiteId } };

/** A part of the app. A request whose shape is wrong is answered here, with the place of every mistake. */
export const router = () => new OpenAPIHono<Env>({
  defaultHook: result => {
    if (!result.success) throw new Problem("invalid-request", { errors: result.error.issues.map(issue => ({ field: issue.path.join("."), problem: issue.message })) });
  },
});

export const smallBody: MiddlewareHandler = bodyLimit({ maxSize: BODY_BYTES, onError: () => { throw new Problem("payload-too-large"); } });

/** Without this, the framework would read a body of another type as an empty one. */
export const jsonOnly: MiddlewareHandler = async (c, next) => {
  if (["PUT", "POST"].includes(c.req.method) && !/^application\/json\s*(;|$)/i.test(c.req.header("content-type") ?? "")) throw new Problem("invalid-request", { detail: "Send the body as application/json." });
  await next();
};

/** Request number, protective headers and one log line. The line holds the route, never the address, body or visitor. */
export const envelope = (site: Site): MiddlewareHandler<Env> => async (c, next) => {
  const given = c.req.header("x-request-id") ?? "", started = performance.now();
  const requestId = /^[A-Za-z0-9_-]{1,32}$/.test(given) ? given : `req_${randomBytes(4).toString("hex")}`;
  c.set("requestId", requestId);
  await next();
  c.header("X-Request-Id", requestId);
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Frame-Options", "DENY");
  site.config.log(JSON.stringify({ time: new Date().toISOString(), request_id: requestId, site: site.id, method: c.req.method, route: routePath(c, -1), status: c.res.status, ms: Math.round(performance.now() - started), ...c.get("failure") }));
};

export const toProblem = (error: unknown): Problem =>
  error instanceof Problem ? error
    : error instanceof HTTPException && error.status < 500 ? new Problem("invalid-request")
      : isDatabaseDown(error) ? new Problem("unavailable")
        : new Problem("internal");

/** Keeps for the log line what went wrong. Only our own faults keep their error: its name and place. Its message can hold what a family wrote. */
export const noted = (c: Context<Env>, error: unknown): Problem => {
  const problem = toProblem(error), { name, stack, code } = error as Error & { code?: string };
  c.set("failure", { problem: problem.kind, ...(PROBLEMS[problem.kind][0] >= 500 ? { error: { name, ...(code ? { code } : {}), stack: stack?.split("\n").filter(line => /^ {4}at /.test(line)).slice(0, 5).join("\n") } } : {}) });
  return problem;
};

export const install = (app: OpenAPIHono<Env>) => {
  app.notFound(c => { c.set("failure", { problem: "not-found" }); return problemAnswer(c, new Problem("not-found"), c.get("requestId")); });
  app.onError((error, c) => problemAnswer(c, noted(c, error), c.get("requestId")));
};

const ProblemShape = z.object({
  type: z.string(), title: z.string(), status: z.number(), detail: z.string().optional(), request_id: z.string(),
  errors: z.array(z.object({ field: z.string(), problem: z.string() })).optional(),
}).openapi("Problem");

/** Declares the ways an endpoint can turn a request down, for the generated contract. */
export const refusals = (...kinds: ProblemKind[]) => {
  const byStatus: Record<number, string[]> = {};
  for (const kind of ["invalid-request", ...kinds] as ProblemKind[]) (byStatus[PROBLEMS[kind][0]] ??= []).push(kind);
  return Object.fromEntries(Object.entries(byStatus).map(([status, names]) => [status, { description: [...new Set(names)].join(", "), content: { "application/problem+json": { schema: ProblemShape } } }])) as {};
};

export const answer = <T extends z.ZodType>(schema: T, description: string) => ({ description, content: { "application/json": { schema } } });
export const body = <T extends z.ZodType>(schema: T) => ({ body: { required: true, content: { "application/json": { schema } } } }) as const;
