// One page that a parent can take along to their child's doctor: the signs of a question with their medical names, and where they went.
import { nameOf } from "./home-parts.js";
import { html } from "./html.js";
import { button, count } from "./parts.js";
import { when } from "./words.js";

const DAY = /** @type {Intl.DateTimeFormatOptions} */ ({ dateStyle: "long" });
/** Prints nothing but this page. Some browsers lay it out after this has returned, so it stays alone until they are done. */
const printAlone = async () => {
  document.body.classList.add("doctor-only");
  addEventListener("afterprint", () => document.body.classList.remove("doctor-only"), { once: true });
  print();
};

/** @param {import("./home-parts.js").Home} home @param {import("./home.js").Ask} ask @param {string} [found] The registry that a letter came from. */
export const doctorSheet = (home, { id, sample_id, signs, created_at, taken_back_at, envelopes }, found) => {
  const { samples, registries } = home.get(), { label, signs: known } = samples[sample_id], went = envelopes.filter(({ state }) => state !== "refused");
  return html`<article class="doctor" id="sheet-${id}" aria-labelledby="doctor-${id}"><h3 id="doctor-${id}">A page for the doctor</h3>
    <p class="when">${label}. ${when(new Date().toISOString(), DAY)}</p>
    <p>What a parent sees, with the medical name of each sign. It is a list and not a diagnosis. The codes come from the Human Phenotype Ontology, a standard list of medical signs.</p>
    <table role="table"><thead role="rowgroup"><tr role="row">${["What the parent sees", "Medical name", "HPO code"].map(head => html`<th scope="col" role="columnheader">${head}</th>`)}</tr></thead>
    <tbody role="rowgroup">${known.filter(sign => signs.includes(sign.id)).map(sign => html`<tr role="row"><th scope="row" role="rowheader">${sign.plain}</th><td role="cell">${sign.name}</td><td role="cell">${sign.id}</td></tr>`)}</tbody></table>
    <h4>Do you know a more exact name?</h4>
    <p>Exact names find more. In a test with published cases, the registries found 46 of 100 children with the same disease by the exact names of a doctor's report, and 34 by everyday names. They bring more wrong pairs too, about 1.7 instead of 1.1 for each question, and a coordinator has to sort those out.</p>
    <div class="room-to-write"><i></i><i></i><i></i></div>
    <h4>Where these signs went</h4>
    <p>On ${when(created_at, DAY)} they went to ${count(went.length, "patient registry", "patient registries")}, without a name and without the parent's story. ${taken_back_at ? "The parent has taken the question back since." : "Each compares them with the children on its list, now and whenever a child joins."}</p>
    <ul>${went.map(({ registry_id }) => html`<li><b>${nameOf(home, registry_id)}</b> ${registries.find(one => one.id === registry_id)?.origin.replace(/^https?:\/\//, "")}</li>`)}</ul>
    ${found && html`<p>The ${found} registry found another child with close signs, and the wishes of both families allow a first contact. What the other family tells is not on this page, because it is theirs to pass on.</p>`}
    <p class="when">The child, the registries and the families are made up for a demo.</p>
    <div class="do">${button(`print-${id}`, "Print this page", printAlone, { free: true })}<p>A more exact name would go into a new question. In this demo the signs of each child are fixed, so none can be added.</p></div></article>`;
};
