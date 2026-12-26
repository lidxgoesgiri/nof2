import { failed, no } from "../page/api.js";
import { guideFor, went } from "../page/guide.js";
import { home } from "../page/home.js";
import { inWords, TERMS } from "../page/terms.js";
import { NOTHING, register, takes } from "./schema.js";

const names = { type: "array", minItems: 1, maxItems: 6, items: { type: "string", minLength: 2, maxLength: 40 } };

/** The order does not matter, a difference does. @param {string[]} a @param {string[]} b */
const same = (a, b) => a.length === b.length && new Set(a).size === a.length && a.every(one => b.includes(one));
/** Words compare without capitals, extra spaces and the shape of a quotation mark. @param {string} text */
const bare = text => text.toLowerCase().replace(/[‘’‚`´]/g, "'").replace(/[“”„«»]/g, '"').replace(/\s+/g, " ").trim();

/** @typedef {ReturnType<typeof import("../page/home.js").createHome>} Home */
/** The registries of one question by name, each with what became of it. @param {Home} home @returns {(ask: import("../page/home.js").Ask) => { registry: string, state: string }[]} */
const envelopesAt = home => ask => home.envelopesOf(ask).map(({ registry_id, state }) => ({ registry: home.get().registries.find(({ id }) => id === registry_id)?.name ?? registry_id, state }));

/** What a parent can expect of a question now, and where this demo goes on. Until a letter comes it is the same for every question, because no page here learns whether a child is close. Short, so that a phone shows all of it. @param {Home} home @returns {(ask: import("../page/home.js").Ask) => { next?: string }} */
const nextOf = home => ask => {
  const { samples, registries } = home.get(), { id, name, sample_id } = ask, child = samples[sample_id], paper = child.source === "published", states = home.envelopesOf(ask).map(({ state }) => state), { desk, follows, waits } = guideFor(ask, child);
  if (!states.includes("sealed")) return {};
  if (states.includes("letter_came")) return { next: `The other registries keep ${name} sealed, and compare it whenever a child joins.` };
  const then = paper ? "No letter can come: this child is from a paper, so there is no family to write to." : "If it leads to a first contact, a letter comes here, under Letters.", goesOn = follows && !waits && !(paper && went().includes(id));
  return { next: `**What happens next:** a coordinator reads ${name} only when a child on the list is close, now or later. You are not told, to protect that child. ${then}\n\n${goesOn
    ? `**Demo guide:** press “Sit at ${registries.find(one => one.id === desk)?.name}'s desk” under Sent to see the other side.` : "The demo guide under Sent says how to go on."}` };
};

/** This page answers a registry for the parent later, so the question shows by what before the signs go, and nobody can say yes to wishes that it could not read. Behind a paper there is no family that somebody could write to. @param {Home} home @returns {Partial<import("../page/parts.js").Asking>} */
const answersBy = home => {
  const { samples, terms, sample } = home.get(), wishes = terms[sample]?.kept;
  if (samples[sample]?.source === "published") return {};
  return wishes ? {
    about: ["Your wishes for a first contact", "If a registry proposes one, this page answers for you by this list, and does not ask you again. This demo filled it in to begin with. To change it, press Don't send and open Wishes.", "Next: your wishes"],
    details: Object.fromEntries(inWords(wishes)),
  } : { confirm: undefined, warning: "This page could not read your wishes for a first contact yet, so nothing will be sent. Try again in a moment." };
};

/**
 * What the parent reads before an action that cannot be undone: the words the agent gave, as they are. When the page says something else,
 * the action would refuse, so the parent reads that here and cannot say yes. The page's own buttons ask with the same words.
 * @param {Home} home @returns {Record<"ask_registries" | "take_back", (args: any) => import("../page/parts.js").Asking>}
 */
export const dialogsOf = home => ({
  ask_registries: (/** @type {{ registries: string[], signs: string[] }} */ { registries, signs }) => {
    const { ready } = home, right = same(registries, ready().registries) && same(signs, ready().signs);
    const answers = right ? { confirm: "Send the signs", ...answersBy(home) } : { warning: "This is not what is ticked on the page, so nothing will be sent." };
    return {
      title: "Send this question?", sentence: "Only these signs go to these registries: no story and no name. You can take them back at any time.", decline: "Don't send",
      lists: [[`These ${signs.length} signs go`, signs], ["These stay here", ["The story", "Every name", "Where the family lives", ...("about" in answers ? ["Your list of wishes"] : [])]]],
      to: `To ${registries.join(", ")}, under the rules shown on this page. In this demo nobody can read them after 72 hours.`,
      ...answers,
    };
  },
  take_back: (/** @type {{ ask: string, registries: string[] }} */ { ask, registries }) => {
    const found = home.get().asks.find(({ name }) => name === ask);
    return {
      title: "Take this question back?", sentence: "The registries delete the signs. A letter that was already sent stays.", decline: "Keep it", details: { Question: ask, Registries: registries.join(", ") },
      ...(found && same(registries, envelopesAt(home)(found).map(({ registry }) => registry)) ? { confirm: "Take it back" } : { warning: "This is not what the page shows, so nothing will be taken back." }),
    };
  },
});

/** @param {Home} home */
export const actionsOf = home => {
  const envelopesOf = envelopesAt(home), next = nextOf(home);
  const chosen = () => { const { samples, sample } = home.get(); return { id: sample, ...samples[sample] }; };
  return [
    {
      name: "read_story", effect: "read", inputSchema: NOTHING,
      description: "Read the story the parent chose on this page. A child from a medical paper has no story: then you get the signs the paper names. Changes nothing.",
      execute: async () => {
        const { id, story, signs } = chosen();
        return story ? { ok: true, sample: id, story } : { ok: true, sample: id, story: null, signs: (signs ?? []).map(({ id, plain }) => ({ id, plain })) };
      },
    }, {
      name: "find_signs", effect: "read",
      description: "Look up short English phrases, such as \"does not sweat\", in the public list of signs. Returns up to five signs for each phrase, the nearest first. Changes nothing.",
      inputSchema: takes({ phrases: { type: "array", minItems: 1, maxItems: 16, items: { type: "string", minLength: 3, maxLength: 80 } } }),
      execute: async ({ phrases }) => {
        const list = await home.vocabulary().catch(() => null);
        return list ? { ok: true, results: phrases.map(phrase => ({ phrase, signs: list.search(phrase) })) } : no("offline");
      },
    }, {
      name: "draft_signs", effect: "write",
      description: "Mark signs on this page, each with the words of the story it came from. The parent ticks the ones that are right. Sends nothing.",
      inputSchema: takes({ signs: { type: "array", minItems: 1, maxItems: 12, items: takes({
        id: { type: "string", minLength: 10, maxLength: 10, description: "The code of the sign, such as HP:0000966." }, quote: { type: "string", minLength: 3, maxLength: 200, description: "Words copied from the story, letter by letter." },
      }) } }),
      execute: async ({ signs }) => {
        const { story, signs: offered } = chosen(), kept = [], left_out = [];
        if (!story) return no("no_story");
        for (const { id, quote } of signs) {
          const sign = offered.find(one => one.id === id);
          if (!sign) left_out.push({ id, reason: (await home.vocabulary().catch(() => null))?.ids.has(id) === false ? "unknown_sign" : "not_offered_for_this_sample" });
          else if (!bare(story).includes(bare(quote))) left_out.push({ id, reason: "quote_not_in_story" });
          else kept.push({ id, plain: sign.plain, quote });
        }
        if (kept.length) home.quote(kept);
        return { ok: true, kept, left_out };
      },
    }, {
      name: "show_asks", effect: "read", inputSchema: NOTHING,
      description: "Show what is ticked on this page, under ready, the registries with their addresses, and what happened to each question. The newest open question also says what comes next. Call it before you ask the registries or take a question back. Changes nothing.",
      execute: async () => {
        const answer = await home.refresh();
        if (!answer.ok) return failed(answer);
        const { registries, asks } = home.get(), newest = asks.find(({ taken_back_at }) => !taken_back_at);
        return { ok: true, ready: home.ready(), registries: registries.map(({ name, origin }) => ({ name, url: origin })), asks: asks.map(ask => ({ ask: ask.name, sent_at: ask.created_at, envelopes: envelopesOf(ask), ...(ask === newest && next(ask)) })) };
      },
    }, {
      name: "ask_registries", effect: "irreversible",
      description: "Send the ticked signs to the ticked registries. Repeat the registries and signs exactly as website_show_asks lists them under ready: the parent reads them before saying yes. Only the signs are sent, no story and no name.",
      inputSchema: takes({ registries: names, signs: { type: "array", minItems: 4, maxItems: 12, items: { type: "string", minLength: 3, maxLength: 120 } } }),
      execute: async ({ registries, signs }) => {
        const ready = home.ready();
        if (!same(registries, ready.registries) || !same(signs, ready.signs)) return no("differs_from_page", { ready });
        const answer = await home.ask();
        if (!answer.ok) return failed(answer);
        const ask = home.get().asks.find(({ id }) => id === answer.id);
        return { ok: true, ask: ask.name, envelopes: envelopesOf(ask), ...next(ask) };
      },
    }, {
      name: "take_back", effect: "irreversible",
      description: "Take one question back from every registry that got it. Name the question, and repeat its registries exactly as website_show_asks lists them: the parent reads them before saying yes.",
      inputSchema: takes({ ask: { type: "string", minLength: 2, maxLength: 4, description: "The short name of the question, such as A1." }, registries: names }),
      execute: async ({ ask, registries }) => {
        const found = home.get().asks.find(({ name }) => name === ask);
        if (!found) return no("no_such_question");
        const holders = envelopesOf(found).map(({ registry }) => registry);
        if (!same(registries, holders)) return no("differs_from_page", { registries: holders });
        const answer = await home.takeBack(found.id);
        return answer.ok ? { ok: true, ask, envelopes: envelopesOf(home.get().asks.find(({ id }) => id === found.id)) } : failed(answer);
      },
    }, {
      name: "draft_contact_terms", effect: "write",
      description: "Put the parent's wishes for a first contact on this page. Give only the terms the parent spoke about, each as a list with the best choice first. The parent keeps them with a button. Sends nothing.",
      inputSchema: takes(Object.fromEntries(Object.entries(TERMS).map(([term, { label, options }]) => {
        const values = Object.keys(options);
        return [term, { type: "array", description: `${label}: ${Object.entries(options).map(([value, words]) => `${value} = ${words}`).join("; ")}.`, minItems: 1, maxItems: values.length, items: { type: "string", enum: values } }];
      })), []),
      execute: async wishes => {
        const unique = Object.fromEntries(Object.entries(wishes).map(([term, list]) => [term, [...new Set(list)]]));
        return home.draftTerms(unique) ? { ok: true, shown: true } : no("no_family");
      },
    },
  ];
};

/** @param {{ register: (action: object) => void }} actions */
export const registerActions = actions => register(actions, actionsOf(home));
