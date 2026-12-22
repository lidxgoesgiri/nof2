import review from "../../../sites/reg-1/review.json" with { type: "json" };
import samples from "../../../sites/samples.json" with { type: "json" };
import type { Queryable } from "../platform/db.ts";
import type { Site } from "../platform/site.ts";
import type { World } from "../platform/worlds.ts";
import { policyOf } from "./policy.ts";

/** A home that is not part of the demo. Its questions are published cases, so nothing in them is private. */
export const OTHER_HOME = "home-z";
const PUBLISHED = Object.values(samples).filter(({ source }) => source === "published");

/** Puts the questions on a new desk that other families asked before: three for a visitor, and the twenty of the blind review for a reviewer. */
export const fillDesk = async (tx: Queryable, site: Site, { id, kind, expiresAt }: World): Promise<void> => {
  const questions = (kind === "review" ? review : PUBLISHED).map(({ pmid, signs }) => ({ pmid, signs }));
  await tx.query(`INSERT INTO questions (id, world_id, home_id, source, pmid, signs, policy_version, body_hash, received_at, expires_at)
    SELECT gen_random_uuid(), $1, $2, 'published', pmid, signs, $3, sha256(convert_to(pmid, 'UTF8')), now() - interval '1 hour', $4
    FROM jsonb_to_recordset($5) AS q (pmid text, signs text[])`, [id, OTHER_HOME, policyOf(site).version, expiresAt, JSON.stringify(questions)]);
};
