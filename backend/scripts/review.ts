// The blind review: somebody who knows patient registries decides on twenty pairs at Aster. Ten are right, and nobody says which.
// Usage: npm run review:pass                          a link for one reviewer. It works for three weeks, as often as they like
//        npm run review:results -- "<link>" "<who>"   once all twenty are decided: writes evidence/blind-review.json
//        add --online for the site on the internet
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DIRECTORY } from "../src/platform/directory.ts";
import { LOCAL_SITE_KEY, siteKeys } from "../src/platform/keys.ts";
import { signPass } from "../src/platform/passes.ts";
import { VERDICTS } from "../src/registry/pairs.ts";
import { browser, ENVIRONMENT } from "./lib/browser.ts";
import { keep } from "./lib/keep.ts";
import { secretsOf } from "./lib/secrets.ts";

const [what, link = "", who = ""] = process.argv.slice(2).filter(word => word !== "--online"), DAYS = 21;

if (what === "pass") {
  const { SITE_KEY } = secretsOf("reg-1");
  if (ENVIRONMENT === "production" && !SITE_KEY) throw new Error("Aster signs this link, so its SITE_KEY has to be in .env.production.reg-1");
  const ends = new Date(Date.now() + DAYS * 86_400_000), keys = siteKeys(ENVIRONMENT === "production" ? Buffer.from(SITE_KEY!, "base64url") : LOCAL_SITE_KEY("reg-1"));
  const pass = signPass(keys, { id: randomUUID(), iss: "reg-1", aud: "reg-1", kind: "review", world: { id: randomUUID(), expires_at: ends.toISOString() }, exp: Math.floor(ends.getTime() / 1000) });
  console.log(`${DIRECTORY[ENVIRONMENT]["reg-1"].origin}/desk/#pass=${pass}\n\nFor one reviewer, until ${ends.toISOString().slice(0, 10)}. Keep the link: the results are read with it.`);
} else if (what === "results" && link.includes("#pass=") && who) {
  const reviewer = browser("reg-1");
  await reviewer("POST", "/api/v1/seats", { pass: link.split("#pass=")[1] });
  const { pairs, review } = await reviewer("GET", "/api/v1/desk");
  if (review.decided < review.total) throw new Error(`${review.decided} of ${review.total} pairs are decided. The answers stay closed until the last one.`);
  const answers: { asked_by: string; child_id: string; same_diagnosis: boolean; verdict: (typeof VERDICTS)[number] }[] = [];
  for (const { question_id, child_id } of pairs) {
    const { papers, verdict } = await reviewer("GET", `/api/v1/desk/pairs/${question_id}/${child_id}`);
    answers.push({ asked_by: `PMID ${papers.question.pmid}`, child_id, same_diagnosis: papers.same_diagnosis, verdict: verdict.verdict });
    // What the reviewer wrote is for us to learn from. It is not published.
    if (verdict.comment) console.log(`${papers.same_diagnosis ? "same     " : "different"} ${verdict.verdict}: ${verdict.comment}`);
  }
  const count = (same: boolean) => Object.fromEntries(VERDICTS.map(verdict => [verdict, answers.filter(answer => answer.same_diagnosis === same && answer.verdict === verdict).length]));
  const result = { reviewer: who, site: DIRECTORY[ENVIRONMENT]["reg-1"].origin, read_on: new Date().toISOString().slice(0, 10), same_diagnosis: count(true), another_diagnosis: count(false), answers };
  assert.equal([result.same_diagnosis, result.another_diagnosis].flatMap(kind => Object.values(kind)).reduce((a, b) => a + b), review.total);
  keep("evidence/blind-review.json", `${JSON.stringify(result, null, 2)}\n`);
  console.log({ same_diagnosis: result.same_diagnosis, another_diagnosis: result.another_diagnosis });
} else throw new Error("Use `npm run review:pass`, or `npm run review:results -- \"<link>\" \"<who the reviewer is, as they want to be described>\"`");
