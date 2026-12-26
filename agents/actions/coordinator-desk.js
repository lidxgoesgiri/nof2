import { failed } from "../page/api.js";
import { desk } from "../page/desk.js";
import { inWords as termsInWords, TERMS } from "../page/terms.js";
import { NOTHING, register, takes } from "./schema.js";

const PAIR = { type: "string", minLength: 2, maxLength: 4, description: "The short name of the pair, such as P1." };
/** @param {import("../page/desk.js").Sign} sign */
const inWords = ({ plain, name }) => plain ?? name;

/** @param {ReturnType<typeof import("../page/desk.js").createDesk>} desk */
export const actionsOf = desk => [
  {
    name: "read_desk", effect: "read", inputSchema: NOTHING,
    description: "Show the pairs that wait for the coordinator, and how many questions stay sealed because no child is close to them. Changes nothing.",
    execute: async () => {
      const answer = await desk.refresh();
      if (!answer.ok) return failed(answer);
      const { sealed, pairs } = desk.get().desk;
      return { ok: true, sealed, pairs: pairs.map(({ name, same, close, asked, verdict, contact }) => ({ pair: name, same, close, asked, verdict: verdict?.verdict ?? null, contact: contact?.state ?? null })) };
    },
  }, {
    name: "read_pair", effect: "read", inputSchema: takes({ pair: PAIR }),
    description: "Read one pair sign by sign. Each row has a name such as S1, says how near the two signs are, and how many children of the reference have the sign both share. Changes nothing.",
    execute: async ({ pair }) => {
      const answer = await desk.read(pair);
      if (!answer.ok) return answer;
      const { signs, only_listed, seen_out_of } = answer;
      return { ok: true, pair, signs: signs.map(({ ref, asked, listed, relation, seen_in }) => ({ ref, asked: inWords(asked), listed: inWords(listed), relation, seen_in })), only_listed: only_listed.map(inWords), seen_out_of };
    },
  }, {
    name: "draft_note", effect: "write",
    description: "Put a short note about one pair on this page. Every sentence names the rows it rests on. The coordinator uses it or not. Sends nothing.",
    inputSchema: takes({ pair: PAIR, sentences: { type: "array", minItems: 1, maxItems: 5, items: takes({
      text: { type: "string", minLength: 3, maxLength: 240 }, refs: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", minLength: 2, maxLength: 3 }, description: "The rows this sentence rests on, such as S1." },
    }) } }),
    execute: async ({ pair, sentences }) => {
      const answer = await desk.open(pair);
      if (!answer.ok) return failed(answer);
      const rows = new Set(answer.signs.map(({ ref }) => ref)), kept = sentences.filter(({ refs }) => refs.every(ref => rows.has(ref)));
      if (kept.length) desk.setNote(pair, kept);
      return { ok: true, kept, left_out: sentences.filter(sentence => !kept.includes(sentence)).map(({ text }) => text) };
    },
  }, {
    name: "draft_package", effect: "read", slyData: { reads: ["asker_answer", "listed_answer"], writes: ["asker_door", "listed_door", "package"] },
    description: "Work out the next package of contact terms from what the two homes answered, and hand it to the couriers privately. in_words is the package as a person reads it. Fixed rules decide, not a model. Sends no letter.",
    inputSchema: takes({ prefer: { ...takes(Object.fromEntries(Object.entries(TERMS).map(([term, { options }]) => [term, { type: "string", enum: Object.keys(options) }])), []), description: "Only what the coordinator asked for in their own words." } }, []),
    execute: async ({ prefer }, { slyData: { asker_answer: asker, listed_answer: listed } }) => {
      const { contact, result } = await desk.propose({ asker, listed }, prefer);
      if (!result.ok) return failed(result);
      const { package: terms, none_left } = result;
      return { ...result, none_left: none_left && TERMS[none_left].label, in_words: termsInWords(terms).map(line => line.join(": ")), sly_data: { asker_door: contact.asker.door, listed_door: contact.listed.door, package: terms } };
    },
  },
];

/** @param {{ register: (action: object) => void }} actions */
export const registerActions = actions => register(actions, actionsOf(desk));
