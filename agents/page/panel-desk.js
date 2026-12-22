import { button, el, listOf, paper, section, startOver, tryAgain, when } from "./panel.js";
import { TERMS } from "./terms.js";
import { VERDICTS } from "./words.js";

/** @typedef {ReturnType<typeof import("./desk.js").createDesk>} Desk */
const RELATION = { same: "same", close: "close", loose: "far" };
const CONTACT = { opening: "The two homes are being asked to open a door.", talking: "Both doors are open. No letter was sent yet.", sending: "The letter is on its way to both homes.", sent: "The letter is with both families.", closed: "This contact is closed." };
/** @type {Record<string, string>} */
const CLOSED = { coordinator: "You ended it.", no_common_terms: "The two families had no terms in common.", taken_back: "The asking family took its question back." };
/** @param {string} term @param {string} value */
const termInWords = (term, value) => /** @type {Record<string, string>} */ (TERMS[/** @type {keyof typeof TERMS} */ (term)].options)[value] ?? value;
/** @param {string} caption @param {string[]} heads @param {any[][]} rows The first cell names its row. */
const table = (caption, heads, rows) => el("table", {}, el("caption", {}, caption), el("thead", {}, el("tr", {}, heads.map(head => el("th", { scope: "col" }, head)))),
  el("tbody", {}, rows.map(([first, ...rest]) => el("tr", {}, el("th", { scope: "row" }, first), rest.map(cell => el("td", {}, cell))))));
const percent = (/** @type {number} */ share) => `${Math.round(share * 100)}%`;
/** @param {{ plain: string | null, name: string }} sign */
const inWords = ({ plain, name }) => plain ?? name;
/** @param {any} paper_ */
const about = paper_ => paper_ ? [paper(paper_.pmid), `: "${paper_.title}". Diagnosis: ${paper_.diagnosis}.`] : "This child is made up.";

/** Everything a coordinator can see and do without an assistant. @param {Desk} desk */
export const deskPanel = desk => () => {
  const { desk: now, open, notes, contact, trouble } = desk.get(), talk = desk.talk();
  if (!now) return trouble ? tryAgain(trouble) : [el("p", {}, "Opening the desk…")];
  const { rule, sealed, pairs, arrivals, review } = now, note = open ? notes[open.name] : undefined, comment = () => /** @type {HTMLTextAreaElement} */ (document.getElementById(`comment-${open?.name}`));
  const done = (/** @type {any} */ answer, /** @type {string} */ words) => answer.ok ? words : answer;

  const reading = open && section(`Pair ${open.name}`,
    table("The two children, sign by sign", ["Row", "The asking child", "How near", "The listed child", "Seen in"], open.signs.map(({ ref, asked, relation, listed, seen_in }) => [ref, inWords(asked), RELATION[relation], inWords(listed), `${seen_in} of ${open.seen_out_of} published children`])),
    open.only_listed.length > 0 && el("p", {}, `Only the listed child has: ${open.only_listed.map(inWords).join("; ")}.`),
    note && el("div", {}, el("h3", {}, "A note by the assistant"), listOf(note.map(({ text, refs }) => `${text} (${refs.join(", ")})`)), button(`use-note-${open.name}`, "Use it as my comment", async () => { comment().value = note.map(({ text }) => text).join(" ").slice(0, 500); comment().focus(); })),
    el("h3", {}, "Your verdict"), open.verdict && el("p", {}, `You decided: ${VERDICTS[open.verdict.verdict]}. `, open.verdict.comment && el("q", {}, open.verdict.comment)),
    !open.contact && el("div", {}, el("label", { htmlFor: `comment-${open.name}` }, "A comment, if you like"), el("br"), el("textarea", { id: `comment-${open.name}`, rows: 3, cols: 60, maxLength: 500, defaultValue: open.verdict?.comment ?? "" }), el("br"),
      Object.entries(VERDICTS).map(([verdict, words]) => [button(`verdict-${open.name}-${verdict}`, words, async () => done(await desk.decide(verdict, comment().value.trim()), `Decided: ${words}.`)), " "])),
    open.papers && el("div", {}, el("h3", {}, "Where the two cases come from"), el("p", {}, "The asking child. ", about(open.papers.question)), el("p", {}, "The listed child. ", about(open.papers.child)),
      open.papers.same_diagnosis !== null && el("p", {}, open.papers.same_diagnosis ? "The two papers name the same disease." : "The two papers name different diseases, so this pair was a false alarm.")));

  const made_up = open?.question.source === "fictional" && open.child.source === "fictional", over = contact?.state === "closed";
  const contacting = open?.verdict?.verdict === "look_closer" && section("First contact",
    !open.contact ? made_up ? [el("p", {}, "Opening a contact asks both homes for a door. Neither family learns anything about the other yet."), button(`open-contact-${open.name}`, "Open a contact", async () => done(await desk.openContact(), "Both homes were asked to open a door."))] : el("p", {}, "A child from a paper has no family to contact here.")
      : contact && [el("p", {}, CONTACT[contact.state], over && ` ${CLOSED[contact.close_reason ?? ""] ?? ""}`),
        talk && [talk.rounds.length > 0 && talk.rounds.map((round, n) => table(`Round ${n + 1}`, ["Term", "Proposed", "The asking family", "The listed family"], Object.entries(round.package).map(([term, value]) => [TERMS[/** @type {keyof typeof TERMS} */ (term)].label, termInWords(term, value), ...[round.asker, round.listed].map(home => home[term].ok ? "yes" : home[term].rather ? `no, rather: ${termInWords(term, home[term].rather)}` : "no")]))),
          talk.settled ? el("p", {}, "Both families accept these terms.") : talk.none_left ? el("p", {}, `The two families have nothing in common under "${TERMS[/** @type {keyof typeof TERMS} */ (talk.none_left)].label}", so no letter can go out.`) : talk.package && el("p", {}, `The next package: ${Object.entries(talk.package).map(([term, value]) => termInWords(term, value)).join("; ")}.`)],
        contact.state === "talking" && el("p", {}, !talk?.settled && !talk?.none_left && button(`ask-homes-${open.name}`, talk?.rounds.length ? "Ask both homes about the next package" : "Ask both homes about the first package", async () => {
          const step = await desk.askHomes();
          return !step.ok ? step : step.none_left ? "The two families have nothing in common under one term. You can end this contact." : step.settled ? "Both families accept these terms." : step.waiting_for?.length ? "One home did not answer. Ask again in a moment." : "Not everything suited both families. The next package is ready.";
        }), " ", talk?.settled && button(`send-${open.name}`, "Send the letter to both families", async () => done(await desk.send(), "The letter is on its way to both homes.")), " ", button(`end-${open.name}`, "End this contact without a letter", async () => done(await desk.close(talk?.none_left ? "no_common_terms" : "coordinator"), "This contact is closed."))),
        contact.terms && listOf(Object.entries(contact.terms).map(([term, value]) => `${TERMS[/** @type {keyof typeof TERMS} */ (term)].label}: ${termInWords(term, value)}`)),
        contact.state === "sent" && button("home-b", "Go to the other family's page", async () => { const answer = await desk.passTo("home-b"); if (answer.ok) location.assign(answer.url); return done(answer, "Opening the other page."); })]);

  return [
    section("What waits here", review && el("p", {}, `You decided on ${review.decided} of ${review.total} pairs.`),
      el("p", {}, `${now.children} children are on this list. ${sealed === 1 ? "1 question stays" : `${sealed} questions stay`} sealed: no child on the list is close, so nobody here has read ${sealed === 1 ? "it" : "them"}.`),
      pairs.length ? table("Pairs with close signs", ["Pair", "Same signs", "Close signs", "Asked about", "Received", "Verdict", "Contact", "Read it"], pairs.map(({ name, same, close, asked, received_at, verdict, contact }) =>
        [name, same, close, `${asked} signs`, when(received_at), verdict ? VERDICTS[verdict.verdict] : "none yet", contact?.state ?? "none", button(`open-${name}`, `Open ${name}`, async () => done(await desk.open(name), `${name} is open below.`))])) : el("p", {}, "No pair waits for you."),
      // Half of the pairs in a blind review are right, and this would push whoever decides on them.
      !review && el("p", {}, `How far to trust this list: in a test with published cases, one question to six registries found ${percent(rule.true_pairs_flagged[0])} to ${percent(rule.true_pairs_flagged[1])} of the real pairs, and brought about ${rule.wrong_per_question} wrong ones to all six desks together. If 15% of the families who ask have a match on one of the six lists, that is ${rule.wrong_per_right} wrong pairs for each right one.`)),
    reading, contacting,
    arrivals.length > 0 && section("Later in this demo", el("p", {}, "In real life a child joins a list months after a question came in. Here you decide when."), arrivals.map(({ child_id, label, arrived_at }) => arrived_at ? el("p", {}, `${label} joined the list `, when(arrived_at), ".") :
      el("p", {}, button(`arrive-${child_id}`, `Let this child join the list: ${label}`, async () => done(await desk.letIn(child_id), "The child is on the list now. Every sealed question was compared again."))))),
    // It would lead a reviewer to an ordinary desk, as if the decisions were lost.
    !review && startOver(desk),
  ];
};
