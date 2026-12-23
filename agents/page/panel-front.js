import { html } from "./html.js";
import { room, stateBlock } from "./parts.js";
import { FACTS } from "./words.js";

/** What a registry does with a question, in its own words and in its own language. @param {{ get: () => { shown: any } }} page */
export const frontPanel = page => () => {
  const { shown } = page.get();
  if (!shown) return room(stateBlock("This registry did not answer."));
  const { version, language, sections, demo_note } = shown;
  return room(html`<h2>Its rules in short</h2><dl class="card facts">${FACTS.map(([head, words]) => html`<div><dt>${head}</dt><dd>${words(shown)}</dd></div>`)}</dl>
    <div class="rules-head"><h2>Its rules in full</h2><p>Version ${version}</p></div>
    <div class="card rules">${sections.map((/** @type {Record<string, string>} */ { id, title, text, title_en, text_en }) => html`<section id="${id}"><span class="ref">${id}</span>${language === "en" ? html`<div class="one"><h3>${title}</h3><p>${text}</p></div>`
      : html`<div class="own" lang="${language}"><h3>${title}</h3><p>${text}</p></div><div><h3>${title_en}</h3><p>${text_en}</p></div>`}</section>`)}</div>
    <div class="rules-foot"><a class="btn" href="desk/">The desk of its coordinator</a><p>${demo_note}</p></div>`);
};
