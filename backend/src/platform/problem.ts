import type { Context } from "hono";

/** Every way a request can be turned down: its status and the title a person reads. */
export const PROBLEMS = {
  "invalid-request": [400, "The request is not valid"],
  "no-seat": [401, "This visit is over. Reload the page to start a new one."],
  "bad-signature": [401, "The signature was not accepted"],
  "pass-not-valid": [401, "This link can no longer be used"],
  "origin-not-allowed": [403, "Only this site's own page may do this"],
  "not-found": [404, "Not found"],
  "already-asked": [409, "This child already has an open question"],
  "same-id-different-body": [409, "This number was already used for something else"],
  "policy-changed": [409, "The registry has changed its rules"],
  "not-accepted": [409, "The registry needs more signs"],
  "verdict-needed": [409, "Decide on this pair first"],
  "already-decided": [409, "This pair was already decided"],
  "contact-exists": [409, "This pair already has a contact"],
  "published-child": [409, "A child from a paper has no family to contact here"],
  "terms-not-accepted": [409, "These terms were not accepted"],
  "letter-changed": [409, "The letter has changed"],
  "already-sent": [409, "The letter was already sent"],
  "contact-closed": [409, "This contact is closed"],
  "taken-back": [410, "The family took this question back"],
  "door-closed": [410, "This door is closed"],
  "payload-too-large": [413, "The request is too large"],
  "sign-not-in-sample": [422, "Sign not offered for this sample"],
  "sample-cannot-ask": [422, "This sample cannot ask from here"],
  "more-than-agreed": [422, "More than the two families agreed to share"],
  "pass-not-offered": [422, "This site gives no link to that place"],
  "rate-limited": [429, "Too many requests"],
  "too-many-proposals": [429, "This family has answered enough proposals"],
  "internal": [500, "Something went wrong on our side"],
  "unavailable": [503, "Not available right now"],
} as const satisfies Record<string, readonly [number, string]>;

export type ProblemKind = keyof typeof PROBLEMS;
export type FieldProblem = { field: string; problem: string };

/** Thrown anywhere in a request; the app turns it into an RFC 9457 answer. */
export class Problem extends Error {
  readonly kind: ProblemKind;
  readonly detail: string | undefined;
  readonly errors: FieldProblem[] | undefined;
  readonly retryAfter: number | undefined;
  constructor(kind: ProblemKind, more: { detail?: string; errors?: FieldProblem[]; retryAfter?: number } = {}) {
    super(kind);
    this.kind = kind;
    this.detail = more.detail;
    this.errors = more.errors;
    this.retryAfter = more.retryAfter;
  }
}

export const problemAnswer = (c: Context, { kind, detail, errors, retryAfter }: Problem, requestId: string): Response => {
  const [status, title] = PROBLEMS[kind];
  return c.body(JSON.stringify({ type: `/problems/${kind}`, title, status, ...(detail ? { detail } : {}), request_id: requestId, ...(errors?.length ? { errors } : {}) }), status, {
    "Content-Type": "application/problem+json",
    ...(retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) }),
  });
};
