import { button, choice, el, link, listOf, paper, section, startOver, when } from "./panel.js";
import { TERMS } from "./terms.js";
import { factsInWords, REFUSALS, STATES } from "./words.js";

/** @typedef {ReturnType<typeof import("./home.js").createHome>} Home */
/** @param {number} n @param {string} one */
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Everything a family can see and do without an assistant. @param {Home} home */
export const homePanel = home => () => {
  const { samples, sample, registries, chosen, asks, seen, terms, letters } = home.get(), child = samples[sample], ready = home.ready(), wishes = terms[sample];
  const nameOf = (/** @type {string} */ id) => registries.find(one => one.id === id)?.name ?? id;
  const signs = new Map(Object.values(samples).flatMap(({ signs }) => signs.map(sign => [sign.id, sign.plain])));
  const go = async (/** @type {string} */ to) => { const answer = await home.passTo(to); if (answer.ok) location.assign(answer.url); return answer.ok ? "Opening the other page." : answer; };

  const need = Math.max(4, ...registries.filter(({ id }) => chosen.includes(id)).map(({ policy }) => policy?.min_signs ?? 0)), can = ready.signs.length >= need && ready.registries.length > 0;
  const asking = [
    section("The signs", el("fieldset", {}, el("legend", {}, "Tick the signs that are right. Nothing goes to a registry before you ask."), home.signs().map(({ id, plain, quote, ticked }) =>
      choice("checkbox", { id: `sign-${id}`, checked: ticked, onchange: event => home.tick(id, event.target.checked) }, plain, quote && [", from ", el("q", {}, quote)])))),
    section("The registries", el("fieldset", {}, el("legend", {}, "Tick the registries you want to ask"), registries.map(({ id, name, origin, policy }) => el("div", {},
      choice("checkbox", { id: `registry-${id}`, checked: chosen.includes(id) && Boolean(policy), disabled: !policy, onchange: event => home.choose(id, event.target.checked) }, name),
      policy ? el("details", { id: `rules-${id}` }, el("summary", {}, `The rules of ${name} in short`), listOf(factsInWords(policy.facts, policy.min_signs)), el("p", {}, link(origin, `Read all rules of ${name}`))) : el("p", {}, `${name} does not answer right now.`))))),
    section("Ask", el("p", {}, can ? `This goes to ${ready.registries.join(", ")}: ${ready.signs.join("; ")}. The story and the child's name do not.` : `Tick at least ${need} signs and one registry first.`),
      button(`ask-${sample}`, can ? `Ask ${count(ready.registries.length, "registry", "registries")} about ${count(ready.signs.length, "sign")}` : "Ask the registries", async () => {
        const answer = await home.ask();
        return answer.ok ? "Your question is on its way. Its state is under Your questions." : answer;
      }, { disabled: !can })),
  ];

  const question = (/** @type {import("./home.js").Ask} */ ask) => el("article", {}, el("h3", {}, `Question ${ask.name}: ${samples[ask.sample_id]?.label ?? ask.sample_id}`), el("p", {}, "Sent ", when(ask.created_at), `. Signs: ${ask.signs.map(id => signs.get(id) ?? id).join("; ")}.`),
    listOf(ask.envelopes.map(({ registry_id, state, refusal }) => [`${nameOf(registry_id)} ${STATES[state]}`, state === "refused" && [" ", REFUSALS[refusal ?? ""], " ",
      refusal === "policy-changed" && button(`agree-${ask.id}-${registry_id}`, `Agree to the new rules of ${nameOf(registry_id)}`, async () => { const answer = await home.agree(ask.id, registry_id); return answer.ok ? `${nameOf(registry_id)} was asked again.` : answer; })]])),
    seen[ask.id] && el("details", { id: `seen-${ask.id}`, open: true }, el("summary", {}, "What each registry holds, read a moment ago"), listOf(seen[ask.id].map(({ registry_id, answer, row }) =>
      answer === "holds" ? [`${nameOf(registry_id)} holds ${count(row.signs.length, "sign")} and no name: ${row.signs.map((/** @type {string} */ id) => signs.get(id) ?? id).join("; ")}. It deletes them by `, when(row.expires_at), "."] : `${nameOf(registry_id)} ${answer === "holds_nothing" ? "holds nothing" : "did not answer"}.`))),
    button(`look-${ask.id}`, `See what each registry holds of ${ask.name}`, async () => { const answer = await home.look(ask.id); return answer.ok ? "Every registry was asked what it holds." : answer; }), " ",
    !ask.taken_back_at && button(`take-back-${ask.id}`, `Take ${ask.name} back`, async () => { const answer = await home.takeBack(ask.id); return answer.ok ? `${ask.name} is being taken back. A letter that was already sent stays.` : answer; }));

  const wish = (/** @type {string} */ term, /** @type {string[]} */ list) => el("fieldset", {}, el("legend", {}, TERMS[/** @type {keyof typeof TERMS} */ (term)].label), Object.entries(TERMS[/** @type {keyof typeof TERMS} */ (term)].options).map(([value, words]) =>
    choice("checkbox", { id: `wish-${term}-${value}`, checked: list.includes(value), onchange: event => home.draftTerms({ [term]: event.target.checked ? [...list, value] : list.filter(one => one !== value) }) }, words, list.includes(value) && ` (choice ${list.indexOf(value) + 1})`)));
  const now = wishes?.draft ?? wishes?.kept, empty = now && Object.entries(now).filter(([, list]) => !list.length).map(([term]) => TERMS[/** @type {keyof typeof TERMS} */ (term)].label);

  return [
    section("The child", el("fieldset", {}, el("legend", {}, "Whose page is this?"), Object.entries(samples).map(([id, { label }]) => choice("radio", { id: `sample-${id}`, name: "sample", checked: id === sample, onchange: () => home.pick(id) }, label))),
      child?.story ? el("blockquote", { id: "story" }, child.story) : child?.pmid ? el("p", {}, "This child is described in a medical paper: ", paper(child.pmid), ". The signs below are the ones the paper names.") : el("p", {}, "This child is on the list of a registry already, so there is nothing to ask from here. A letter from that registry shows up below.")),
    child?.can_ask && asking,
    asks.length > 0 && section("Your questions", el("p", {}, "Sealed means that a registry keeps the question to itself. A coordinator only gets to read it when a child on its list is close, and it is compared again whenever a child joins. This page never learns which of the two it is."), asks.map(question)),
    wishes && section("Your wishes for a first contact", el("p", {}, "Tick everything that suits you, the best first. No other family ever sees this list: a registry only hears yes or no to what it proposes, and what you would rather have. The registry carries the letter, so it can also read a name or a country that you allow in it."), Object.entries(now ?? {}).map(([term, list]) => wish(term, list)),
      wishes.draft && el("p", {}, empty?.length ? `Tick at least one choice under ${empty.join(" and ")}.` : "These changes are not kept yet.", " ",
        button(`keep-wishes-${sample}`, "Keep these wishes", async () => { const answer = await home.keepTerms(); return answer.ok ? "Your wishes are kept." : answer; }, { disabled: Boolean(empty?.length) }), " ", button(`drop-wishes-${sample}`, "Drop the changes", async () => { home.dropTerms(); return "The changes are gone."; }))),
    section("Letters", letters.length ? letters.map(({ registry_name, opened_at, shared_signs, terms, other }) => el("article", {}, el("h3", {}, `A letter from the ${registry_name} registry`), el("p", {}, "Opened ", when(opened_at), "."),
      el("p", {}, "Another family's child has these signs too: ", shared_signs.map((/** @type {any} */ { plain, name }) => plain ?? name).join("; "), "."),
      el("p", {}, other.first_name ? `The other child is called ${other.first_name}${other.country ? ` and lives in ${other.country}` : ""}.` : "The other family did not tell a name, as you both agreed."),
      el("p", {}, "What you both agreed on:"), listOf(Object.entries(terms).map(([term, value]) => { const { label, options } = TERMS[/** @type {keyof typeof TERMS} */ (term)]; return `${label}: ${/** @type {Record<string, string>} */ (options)[/** @type {string} */ (value)]}`; })))) : el("p", {}, "No letter yet.")),
    child?.can_ask && section("The other side of this demo", asks.length ? [el("p", {}, "Sit down at the desk of a registry you asked, and see what its coordinator sees."), asks.flatMap(({ envelopes }) => envelopes.map(({ registry_id }) => registry_id)).filter((id, n, all) => all.indexOf(id) === n).map(id => [button(`desk-${id}`, `Go to the desk of ${nameOf(id)}`, () => go(id)), " "])] : el("p", {}, "Ask a question first. Then you can sit down at a registry's desk and see what its coordinator sees.")),
    startOver(home),
  ];
};
