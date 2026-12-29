// What answers a visitor without a key when this site has none either, or when its model does not answer. It plays the agents of the networks from fixed rules, with their own tools.
/** The runtime marks an answer from a model with this name as "no real model", so nobody takes it for one. */
const NAME = "neuro-san-mock-n-of-2";
/** For whatever it does not know. It must not look as if somebody had understood. */
const UNKNOWN = "A script answers here, not a language model. It only knows the questions suggested on this page. To ask anything else, add your own key under AI model settings. Every step also works with the buttons.";
/** How the script numbers the tools it calls. */
const OWN = "script-";

type Message = { role: string, content: string | null, tool_calls?: { id?: string | undefined, function: { name: string } }[] | undefined, tool_call_id?: string | undefined };
type Asked = { messages: Message[], tools?: { function: { name: string } }[] | undefined, stream?: boolean | undefined };
/** What one agent knows when it is its turn: the request, its tools, and what they answered since that request. */
type Turn = { said: string, tools: string[], answers: { tool: string, text: string, result: any }[] };
type Reply = string | [tool: string, args?: object][];

/** Words of the two made-up stories, and what to look up for them. */
const STORIES: [quote: string, phrase: string][] = [
  ["her skin stays dry when the other children are dripping", "decreased sweating"], ["On warm days she goes red and floppy within minutes", "heat intolerance"],
  ["Her eyelids have always hung low", "drooping upper eyelid"], ["her hands shake when she reaches for a cup", "tremor"], ["she is awake until two, and again at four", "difficulty sleeping"],
  ["She walks as if the floor were moving", "unsteady walk"], ["Her voice comes through her nose", "nasal speech"],
  ["light hurts his eyes", "sensitivity to light"], ["has grown thick and stiff", "thickened skin"], ["it itches so badly", "itching"], ["Sores come up inside his mouth", "mouth sore"],
  ["still chokes on dry food", "poor swallowing"], ["His knees and wrists ache", "joint pain"], ["he runs a fever", "fever"],
];
/** Every registry numbers its rules in the same order. */
const RULES: [about: RegExp, number: string][] = [[/compan|share/i, "4"], [/research/i, "3"], [/take.*back/i, "6"], [/\bcontact/i, "5"], [/who.*read/i, "2"], [/how long|keep/i, "1"]];
const LETTERS = /letters only/i, REFUSED = "The coordinator did not allow this call.", NO_ANSWER = /^(Skipped|Error|$)/;
/** Longer than the piece of a request that the runtime puts on a consent card by itself. */
const COMPANIES = "Do you share questions with companies? A parent does not want a company to read a child's signs. Please name the section of your rules that says so.";
/** What is in the way, by the reason an action gives. */
const WHY: Record<string, string> = {
  no_open_contact: "There is no open contact yet. Open the pair, choose Look closer, and open a contact. Then ask me again.",
  no_such_pair: "This pair is not on the desk. Its family may have taken the question back.",
  no_family: "This child comes from a paper, so there is no family whose wishes could be kept.",
  "no-seat": "This visit is over. Load the page again to open a new one.",
  "door-closed": "One of the homes has closed its door for this pair.",
  "too-many-proposals": "One of the homes has answered as many packages as it takes for one contact.",
  "rate-limited": "Too many requests came from here. Wait a few minutes, then ask me again.",
};
/** Why nothing happened, when nothing did. What else a program says about itself is not for a person to read. */
const trouble = ({ text, result }: Turn["answers"][number]) => result?.ok === true ? undefined
  : result?.reason ? `Nothing changed. ${WHY[result.reason] ?? "This site did not answer as it should. Load the page again, then ask me once more."}`
  : text.includes('"status":"cancelled"') ? "You said no, so nothing changed." : "That did not work as it should. Look at the page to see where things stand, then ask me again.";

const names = (all: string[]) => new Intl.ListFormat("en-GB").format(all);
/** Who fits a parent who wants no companies, who does not, and whom the helper could not ask. */
const compared = (answers: Turn["answers"]): string => {
  const told = answers.map(({ tool, text }) => ({ name: tool[0]!.toUpperCase() + tool.slice(1, -"_front".length), text, rule: /section (\w+): (Yes|No)\. (.+)$/s.exec(text) ?? [] }));
  const saying = (word: string) => told.filter(({ rule }) => rule[2] === word), fit = saying("No"), refused = told.filter(({ text }) => text.startsWith("The user declined")), silent = told.filter(({ text }) => NO_ANSWER.test(text));
  return [
    ...fit.length > 1 ? [`**These ${fit.length} fit:** ${names(fit.map(({ name, rule }) => `${name} (section ${rule[1]})`))}. They share questions with nobody outside.`] : fit.map(({ name, rule }) => `**${name} fits** (section ${rule[1]}). It shares questions with nobody outside.`),
    ...saying("Yes").map(({ name, rule }) => `**${name} does not fit.** Its section ${rule[1]} says: “${rule[3]}”`),
    // A language model may have answered there, in words of its own.
    ...told.filter(one => !one.rule[2] && !refused.includes(one) && !silent.includes(one)).map(({ name, text }) => `**${name}** answered: “${text.trim()}”`),
    ...refused.length ? [`You did not let me ask ${names(refused.map(({ name }) => name))}.`] : [],
    ...silent.length ? [`${names(silent.map(({ name }) => name))} did not answer.`] : [],
    fit.length ? "Tick the ones you want under The registries." : "The table under The registries shows the rules of each one too.",
  ].join("\n\n");
};

type Envelope = { registry: string, state: string };
const STATES: Record<string, string> = { waiting: "is on its way to", sealed: "is sealed at", letter_came: "led to a letter from", refused: "was turned down by", taking_back: "is being deleted by", taken_back: "was deleted by" };
/** What became of one question. When it is the same everywhere, a long row of names is only their number. */
const became = (ask: string, envelopes: Envelope[]) => `${ask} ${[...Map.groupBy(envelopes, ({ state }) => state)].map(([state, at]) => `${STATES[state]} ${at.length === envelopes.length && at.length > 3 ? `all ${at.length} registries` : names(at.map(({ registry }) => registry))}`).join(", and ")}.`;

/** One script for each agent, found by the first words of its instructions. */
const AGENTS: Record<string, (turn: Turn) => Reply> = {
  "You are the helper": ({ said, tools, answers }) => {
    const last = answers.at(-1);
    if (/story/i.test(said)) return last ? `${last.text} Please tick the ones that are right.` : [["story_listener", { request: said }]];
    if (/registries fit|companies/i.test(said)) return last ? compared(answers) : tools.filter(tool => tool.endsWith("_front")).map(tool => [tool, { request: COMPANIES }]);
    if (LETTERS.test(said)) return last ? trouble(last) ?? "Your wish is on the page. Keep it with the button there." : [["website_draft_contact_terms", { channel: ["letters"] }]];
    const back = /take.*back/i.test(said), ask_now = /ticked/i.test(said);
    if (!back && !ask_now && !/happened/i.test(said)) return UNKNOWN;
    if (!last) return [["website_show_asks"]];
    if (trouble(last)) return trouble(last)!;
    type Question = { ask: string, envelopes: Envelope[], next?: string };
    const { ready, asks, ask, envelopes, next } = last.result as Question & { ready: { signs: string[], registries: string[] }, asks: Question[] };
    if (last.tool !== "website_show_asks") return [`Done. ${became(ask, envelopes)}`, next].filter(Boolean).join("\n\n");
    if (back && asks[0]) return [["website_take_back", { ask: asks[0].ask, registries: asks[0].envelopes.map(({ registry }) => registry) }]];
    if (ask_now) return ready.signs.length < 4 || !ready.registries.length ? "Tick at least four signs and one registry first." : [["website_ask_registries", { registries: ready.registries, signs: ready.signs }]];
    if (!asks.length) return "You have not asked anything yet.";
    const wrote = asks.some(one => one.envelopes.some(({ state }) => state === "letter_came"));
    return [...asks.map(one => became(one.ask, one.envelopes)), ...wrote ? ["The letter is on this page, under Letters."] : [], ...asks.flatMap(({ next = [] }) => next)].join("\n\n");
  },
  "You read a parent's story": ({ answers }) => {
    const [read, found, marked] = answers;
    if (!read) return [["website_read_story"]];
    if (!read.result?.story) return "This child comes from a paper: its signs are on the page already.";
    const parts = STORIES.filter(([quote]) => read.result.story.includes(quote));
    if (!found) return [["website_find_signs", { phrases: parts.map(([, phrase]) => phrase) }]];
    if (!marked) return [["website_draft_signs", { signs: found.result.results.flatMap(({ signs }: { signs: { id: string }[] }, n: number) => signs[0] ? [{ id: signs[0].id, quote: parts[n]![0] }] : []) }]];
    return trouble(marked) ?? `I marked ${marked.result.kept.length} signs.`;
  },
  "You are the front desk": ({ said, answers: [rules] }) => {
    const number = RULES.find(([about]) => about.test(said))?.[1];
    if (!number) return UNKNOWN;
    if (!rules) return [["website_read_policy"]];
    const section = rules.result?.sections?.find(({ id }: { id: string }) => id.slice(1) === number);
    const plainly = number !== "4" ? "" : rules.result?.facts?.shares_outside === "never" ? "No. " : "Yes. ";
    return section ? `${rules.result.registry}, section ${section.id}: ${plainly}${section.text_en ?? section.text}` : trouble(rules) ?? "The rules do not say.";
  },
  "You are the desk clerk": ({ said, answers }) => {
    const last = answers.at(-1), pair = said.match(/\bP\d+\b/)?.[0];
    if (/send/i.test(said)) return 'Only you can send a letter: use the button "Send the letter to both families".';
    if (/note/i.test(said) && pair) return last ? last.text : [["pair_reader", { request: `Read ${pair} and write a note.` }]];
    if (!/terms|my eyes/i.test(said)) return UNKNOWN;
    if (!/terms/i.test(said)) return !last ? [["website_read_desk"]] : trouble(last) ?? `${last.result.pairs.map((one: { pair: string, same: number, close: number }) => `${one.pair}: ${one.same} the same, ${one.close} close.`).join(" ") || "No pair waits."} Sealed questions: ${last.result.sealed}.`;
    if (answers.some(({ text }) => /n[o'’]t allow/i.test(text))) return "You did not allow a call, so nothing was settled.";
    if (last?.tool !== "website_draft_package") return [["website_draft_package", !last && LETTERS.test(said) ? { prefer: { channel: "letters" } } : {}]];
    const { settled, none_left, waiting_for = [], in_words = [] } = last.result ?? {}, tries = answers.filter(({ result }) => result?.waiting_for?.length).length;
    if (trouble(last)) return trouble(last)!;
    if (settled) return `These terms suit both families:\n${in_words.map((line: string) => `- ${line}`).join("\n")}\n\nThe button "Send the letter to both families" sends it.`;
    if (none_left) return `The two families have nothing in common under "${none_left}", so no letter can go out.`;
    if (tries > 1) return `${waiting_for.length > 1 ? "Neither home answered" : `The ${waiting_for[0] === "asker" ? "asking" : "listed"} family's home did not answer`}. Ask me again in a moment.`;
    return (waiting_for.length ? waiting_for : ["asker", "listed"]).map((side: string): [string, object] => [`courier_${side}`, { request: "Take the current package." }]);
  },
  "You read one pair": ({ said, answers: [read, note] }) => {
    const pair = said.match(/\bP\d+\b/)?.[0] ?? "P1";
    if (!read) return [["website_read_pair", { pair }]];
    if (trouble(read)) return trouble(read)!;
    type Row = { ref: string, asked: string, listed: string, relation: string, seen_in: number };
    const rows: Row[] = read.result.signs, [rarest] = rows.filter(({ relation }) => relation === "same").sort((a, b) => a.seen_in - b.seen_in), near = rows.find(({ relation }) => relation === "close");
    if (note) return trouble(note) ?? note.result.kept.map(({ text }: { text: string }) => text).join(" ");
    return [["website_draft_note", { pair, sentences: [
      ...rarest ? [{ text: `Both children have this sign: ${rarest.asked}. It was seen in ${rarest.seen_in} of ${read.result.seen_out_of} published cases.`, refs: [rarest.ref] }] : [],
      ...near ? [{ text: `These two are only close: ${near.asked}, and ${near.listed}.`, refs: [near.ref] }] : [],
    ] }]];
  },
  "You are the courier": ({ tools, answers: [reply] }) => !reply ? [[tools[0]!, { request: "Does this package suit your family?" }]] : reply.text.startsWith("The user declined") ? REFUSED : NO_ANSWER.test(reply.text) ? "The home did not answer." : "The home answered.",
  "You keep the door": ({ answers: [checked] }) => !checked ? [["website_check_proposal"]] : trouble(checked) ? "This door has no answer to give." : checked.result.all_ok ? "All of it suits the family." : "Not all of it suits the family.",
};

/** An action answers with a result, another agent with a text, and a tool that failed with plain words. */
const parsed = (content: string) => { try { const { text = content, result = null } = JSON.parse(content); return { text, result }; } catch { return { text: content, result: null }; } };
/** Reads a conversation the way an agent would, and answers from its script. */
export const play = (messages: Message[], tools: string[]): Reply => {
  const from = messages.findLastIndex(({ role }) => role === "user"), since = messages.slice(from + 1), calls = new Map(since.flatMap(({ tool_calls }) => tool_calls ?? []).map(({ id, function: { name } }) => [id, name]));
  const script = Object.entries(AGENTS).find(([first]) => messages[0]?.content?.startsWith(first))?.[1];
  const answers = since.filter(({ role }) => role === "tool").map(({ tool_call_id, content }) => ({ tool: calls.get(tool_call_id!) ?? "", ...parsed(content ?? "") }));
  return script?.({ said: messages[from]?.content ?? "", tools, answers }) ?? UNKNOWN;
};

/** Whether the script made this step of a conversation. */
export const isFromScript = ({ tool_calls }: Message) => !!tool_calls?.some(({ id }) => id?.startsWith(OWN));

/** Answers in the OpenAI format. */
export const scriptedAnswer = ({ messages, tools = [], stream }: Asked): Response => {
  const reply = play(messages, tools.map(tool => tool.function.name)), said = typeof reply === "string";
  const message = said ? { role: "assistant", content: reply } : { role: "assistant", content: "", tool_calls: reply.map(([name, args = {}], index) => ({ index, id: `${OWN}${crypto.randomUUID()}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) };
  const finish_reason = said ? "stop" : "tool_calls";
  if (!stream) return Response.json({ model: NAME, choices: [{ index: 0, message, finish_reason }] });
  const line = (choice: object) => `data: ${JSON.stringify({ model: NAME, choices: [{ index: 0, ...choice }] })}\n\n`;
  return new Response(`${line({ delta: message })}${line({ delta: {}, finish_reason })}data: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
};
