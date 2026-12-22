import { z } from "@hono/zod-openapi";
import type { Queryable } from "../platform/db.ts";
import { Problem } from "../platform/problem.ts";
import type { World } from "../platform/worlds.ts";
import { REFERENCE } from "../reference/data.ts";
import { closest, listed, picture } from "../reference/match.ts";

type Source = "fictional" | "published";
export const ChildId = z.string().regex(/^[a-z0-9-]{3,40}$/);
export const VERDICTS = ["look_closer", "not_related", "cannot_tell"] as const;
export const CONTACT_STATES = ["opening", "talking", "sending", "sent", "closed"] as const;
export const CLOSE_REASONS = ["no_common_terms", "taken_back", "coordinator"] as const;

type Child = {
  id: string; source: Source; label: string; signs: string[]; pmid: string | null; paper_title: string | null; published_diagnosis: string | null;
  reference_bar: number; arrives_later: boolean; arrived_at: Date | null;
};
type Decided = {
  child_id: string; verdict: (typeof VERDICTS)[number]; comment: string | null; decided_at: string;
  contact: { id: string; state: (typeof CONTACT_STATES)[number]; close_reason: (typeof CLOSE_REASONS)[number] | null } | null;
};
type Question = { id: string; source: Source; pmid: string | null; signs: string[]; received_at: Date; decided: Decided[] };
export type Pair = { question: Question; child: Child; decided: Decided | null };
type Look = { children: Child[]; later: Child[]; questions: Question[]; pairs: Pair[] };

/**
 * Compares the questions of one visit with the list. This happens when a coordinator looks, never when a question arrives.
 * A pair is what the rule lets through now, or what was decided before; nothing else on the desk can be opened.
 */
export const lookAt = async (db: Queryable, world: World): Promise<Look> => {
  const { rows: list } = await db.query<Child>(
    `SELECT c.id, c.source, c.label, c.signs, c.pmid, c.paper_title, c.published_diagnosis, c.reference_bar, c.arrives_later, a.arrived_at
     FROM children c LEFT JOIN arrivals a ON a.child_id = c.id AND a.world_id = $1 ORDER BY c.id`, [world.id]);
  const { rows: questions } = await db.query<Question>(
    `SELECT id, source, pmid, signs, received_at, coalesce((
       SELECT json_agg(json_build_object('child_id', v.child_id, 'verdict', v.verdict, 'comment', v.comment, 'decided_at', v.decided_at,
         'contact', CASE WHEN k.id IS NOT NULL THEN json_build_object('id', k.id, 'state', k.state, 'close_reason', k.close_reason) END) ORDER BY v.child_id)
       FROM verdicts v LEFT JOIN contacts k ON k.question_id = v.question_id AND k.child_id = v.child_id WHERE v.question_id = q.id), '[]') AS decided
     FROM questions q WHERE world_id = $1 AND expires_at > now() ORDER BY received_at DESC, id`, [world.id]);
  const children = list.filter(child => !child.arrives_later || child.arrived_at), byId = new Map(children.map(child => [child.id, child]));
  const pictures = listed(REFERENCE, children.map(({ id, signs, reference_bar }) => ({ id, signs, bar: reference_bar })));
  const pairs = questions.flatMap(question => {
    const near = closest(REFERENCE, picture(REFERENCE, question.signs), pictures), ids = new Set([...(near?.isCandidate ? [near.child.id] : []), ...question.decided.map(({ child_id }) => child_id)]);
    return [...ids].map(id => ({ question, child: byId.get(id)!, decided: question.decided.find(({ child_id }) => child_id === id) ?? null }));
  });
  return { children, later: list.filter(child => child.arrives_later), questions, pairs };
};

export const findPair = ({ pairs }: Look, questionId: string, childId: string): Pair => {
  const pair = pairs.find(({ question, child }) => question.id === questionId && child.id === childId);
  if (!pair) throw new Problem("not-found");
  return pair;
};
