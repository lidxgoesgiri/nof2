// One pair of a coordinator's list: the two children sign by sign, the verdict, and after it where the two cases come from.
import { html } from "./html.js";
import { button, paper, toNumbers, wentWrong } from "./parts.js";
import { VERDICTS } from "./words.js";

/** @typedef {import("./panel-desk.js").Desk} Desk */
/** @typedef {import("./desk.js").OpenPair} OpenPair */
/** @param {import("./desk.js").Sign} sign */
const inWords = ({ plain, name }) => plain ?? name;

/** What somebody wrote about a pair stays while the page is open, also when the pair is put away. @type {Map<string, string>} */
const drafts = new Map();
/** Reads what was written so far. A drawing can take the box away, so this comes before each. */
export const keepDrafts = () => document.querySelectorAll("textarea").forEach(({ id, value }) => { drafts.set(id, value); });

/** What came of a step on the open pair. Its card shows that already, right where somebody pressed. When the pair itself is gone, only the slip can still say it. @param {Desk} desk @param {{ ok: boolean, reason?: string, words?: string }} answer @param {string} [words] What to say when it went well. */
export const besideIt = (desk, answer, words) => ({ ...answer, ...(answer.ok && words && { words }), beside: Boolean(desk.get().open) });

/** The server says "loose", a person reads "far". The lines grow in this order. */
const NEAR = { same: "same", close: "close", loose: "far" }, ORDER = Object.keys(NEAR);
/** @param {OpenPair} pair @param {{ blind: boolean, fresh: boolean }} as */
const sides = ({ child, signs, seen_out_of }, { blind, fresh }) => {
  const turn = [...signs].sort((a, b) => ORDER.indexOf(a.relation) - ORDER.indexOf(b.relation));
  return html`<table class="sides${fresh && " fresh"}" role="table" aria-label="The two children, sign by sign"><thead role="rowgroup"><tr role="row">${["The asking child", "How near", blind ? "The listed child" : child.label, "Seen in published cases"].map(head => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead>
    <tbody role="rowgroup">${signs.map(sign => html`<tr role="row" class="${NEAR[sign.relation]}" style="--i:${Math.min(turn.indexOf(sign), 7)}"><th scope="row" role="rowheader"><i>${sign.ref}</i> <span>${inWords(sign.asked)}</span></th><td role="cell" class="tie"><u></u><b>${NEAR[sign.relation]}</b></td><td role="cell">${inWords(sign.listed)}</td><td role="cell" class="seen">${sign.seen_in} of ${seen_out_of}</td></tr>`)}</tbody></table>`;
};

/** The assistant's sentences, each with the rows it rests on. @param {Desk} desk @param {OpenPair} pair @param {boolean} deciding Whether there is a box to put them in. */
const note = (desk, { name }, deciding) => {
  const sentences = desk.get().notes[name]?.map(({ text, refs }) => `${text.trim().replace(/\.$/, "")} (${refs.join(", ")}).`);
  // A comment holds 500 characters. No sentence is cut.
  const whole = sentences?.map((_, n) => sentences.slice(0, n + 1).join(" ")).findLast(({ length }) => length <= 500) ?? "";
  return sentences && html`<div class="note"><div><h4>A note by the assistant</h4><p>${sentences.join(" ")}</p></div>${deciding && button(`use-note-${name}`, "Use it as my comment", async () => {
    const box = /** @type {HTMLTextAreaElement} */ (document.getElementById(`comment-${name}`));
    box.value = whole;
    box.focus();
  }, { free: true })}</div>`;
};

/** The three buttons, the one choice that is not kept yet, or what was decided. @param {Desk} desk @param {OpenPair} pair @param {boolean} blind */
const decision = (desk, { name, verdict, contact }, blind) => {
  const { choosing } = desk.get(), box = `comment-${name}`, draft = drafts.get(box) ?? verdict?.comment ?? "", quote = (/** @type {string} */ words) => words && html`<blockquote>${words}</blockquote>`;
  /** @param {string} chosen */
  const decide = async chosen => {
    keepDrafts();
    return besideIt(desk, await desk.decide(chosen, drafts.get(box)?.trim()), `Decided: ${VERDICTS[chosen]}.`);
  };
  const step = verdict && choosing !== "again" ? html`<h4>You decided: ${VERDICTS[verdict.verdict]}.</h4>${quote(verdict.comment ?? "")}${!contact && !blind && button(`change-${name}`, "Change the verdict", async () => desk.choose("again"), { look: "link", free: true })}`
    : blind && choosing ? html`<h4>Your verdict</h4><p>You chose: ${VERDICTS[choosing]}. It cannot be changed later.</p>${quote(draft.trim())}<div class="do">${button(`keep-${name}`, "Keep it", () => decide(choosing), { look: "main", busy: "Deciding…" })}${button(`again-${name}`, "Choose again", async () => desk.choose(""), { look: "link", free: true })}</div>`
    : html`<h4>Your verdict</h4><label class="field"><span>A comment, if you like</span><textarea id="${box}" rows="3" maxlength="500">${draft}</textarea></label><div class="do three">${Object.entries(VERDICTS).map(([chosen, words], n) =>
      blind ? button(`verdict-${name}-${chosen}`, words, async () => desk.choose(chosen), { free: true }) : button(`verdict-${name}-${chosen}`, words, () => decide(chosen), { look: n ? "" : "main", busy: "Deciding…" }))}</div>`;
  return html`<section class="verdict">${step}${wentWrong(`keep-${name}`, ...Object.keys(VERDICTS).map(chosen => `verdict-${name}-${chosen}`))}</section>`;
};

/** @param {string} who @param {{ pmid: string, title: string, diagnosis: string } | null} from */
const caseOf = (who, from) => html`<div><b>${who}</b><p>${from ? html`${paper(from.pmid)}: “${from.title.replace(/\.$/, "")}”. Diagnosis: ${from.diagnosis}.` : "This child is made up."}</p></div>`;
/** Two slips of paper. Those that name different diseases do not hold together. @param {OpenPair["papers"]} papers @param {boolean} last Whether nothing else waits on this desk. */
const cases = ({ question, child, same_diagnosis: same }, last) => html`<div class="source"><h4>Where the two cases come from</h4><div class="cases${same === false && " apart"}">${caseOf("The asking child", question)}${caseOf("The listed child", child)}</div>
  ${same !== null && html`<p>${same ? "The two papers name the same disease." : "The two papers name different diseases, so this pair was a false alarm."}</p>`}
  ${same !== null && html`<aside class="guide" aria-label="Demo guide"><p><b>Demo guide.</b> ${same ? "This pair is real: two papers, two people, one disease. The program put them side by side by comparing their signs." : "Most pairs that reach a desk are like this one. That is why a person decides before any family hears of it."}
    ${last && "This demo ends here. The front page tells how often the program is right, and how often it is wrong."}</p><div class="do">${toNumbers(last ? "main" : "")}</div></aside>`}</div>`;

/** @param {Desk} desk @param {OpenPair} pair @param {{ blind: boolean, last: boolean }} as Whoever reviews blindly decides alone, once, and reads nothing that could sway the next verdict. */
export const pairCard = (desk, pair, { blind, last }) => {
  const { name, only_listed, papers, verdict } = pair, { choosing, seen } = desk.get(), deciding = !verdict || choosing === "again";
  return html`<section class="card pair-of" aria-labelledby="pair-${name}"><h3 id="pair-${name}">Pair ${name}</h3><p>A program put these two side by side because of their signs. What that means is your decision.</p>
    ${sides(pair, { blind, fresh: !seen.includes(name) })}${only_listed.length > 0 && html`<p class="only">Only the listed child has: ${only_listed.map(inWords).join("; ")}.</p>`}
    ${note(desk, pair, deciding)}${decision(desk, pair, blind)}${papers && !blind && !deciding && cases(papers, last)}</section>`;
};
