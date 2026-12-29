// The HTML every page starts with. It says where you are, and leads on, before any script runs.
import reference from "../backend/data/reference.json" with { type: "json" };
import { factsOf } from "./facts.mjs";
import { landing, landingHead, landingMeta } from "./landing.mjs";
import { html, Markup } from "./page/html.js";
import { house, icon, linings, placeOf } from "./page/house.js";
import { ROOMS, tabLinks } from "./page/place.js";

/** A plain house in the browser's tab: no pattern survives at that size. */
const ICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g fill="#fff" stroke="#12352B" stroke-width="2.5" stroke-linejoin="round"><path d="M3 14 16 3l13 11z"/><path fill="#F3C4B8" d="M3 14h26v15H3z"/><path fill="#F9B233" d="M11 18h10v7H11z"/></g></svg>`)}`;
const FONTS = ["atkinson-hyperlegible-next", "besley"];

/** What the page says by itself, until or instead of what a script draws. @type {Record<string, Markup>} */
const FIRST = {
  door: html`<p class="say">It needs the key to this door, which a coordinator gets for one pair of children at a time. The door says yes, or what the family would rather have, and nothing else.</p><p><a class="link" href="../">The page of this family</a></p>`,
  front: html`<p>Reading the rules…</p>`,
  desk: html`<p>Opening the desk…</p>`,
  home: html`<p>Opening the page…</p>`,
};

/** What takes the place of these words when nothing came in time, in the words that the page itself has for a site that is silent. early.js shows it, and puts the house of the page beside it. */
const LATE = html`<section class="state-block" id="late" role="alert" hidden><div><h2>This site did not answer.</h2><p>Check your connection, then load the page again.</p><button type="button" class="btn main">Load the page again</button></div></section>`;

/** @param {string} start @param {string} place */
const tabsOf = (start, place) => start === "home" ? html`<nav class="tabs" aria-label="This home">${tabLinks(place)}</nav>` : start === "front" || start === "desk" ? html`<nav class="tabs" aria-label="This registry">${[["front", "/", "The rules"], ["desk", "/desk/", "The desk"]].map(([page, href, words]) => html`<a href="${href}"${page === start && html` aria-current="page"`}>${words}</a>`)}</nav>` : "";

/** @param {import("./build.mjs").Published} network */
export const frame = ({ site, first_home, page: { start, heading, line, front = false }, pays }) => {
  const place = placeOf(site.name), title = `${heading}, N of 2`, kind = start === "home" || start === "door" ? "home" : start === "desk" ? "desk" : "reg";
  return String(html`${new Markup("<!doctype html>")}
<html lang="en" data-view="${front ? "landing" : "rooms"}"${front && html` data-rooms="${ROOMS[place].map(([room]) => room).join(" ")}"`}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
    <meta name="robots" content="noindex">
    <meta name="theme-color" content="#FFFFFF">
    ${front ? landingMeta(first_home) : html`<title>${title}</title>`}
    <link rel="icon" href="${ICON}">
    ${FONTS.map(name => html`<link rel="preload" href="/fonts/${name}.woff2" as="font" type="font/woff2" crossorigin>`)}
    <script src="page/early.js"></script>
    <link rel="stylesheet" href="page.css">
    <script type="module" src="page/${front ? "landing" : `start-${start}`}.js"></script>
  </head>
  <body data-place="${place}">
    ${linings()}
    ${front && html`<a class="skip landing" href="#landing">Skip to the content</a>
    ${landingHead(first_home)}`}
    <a class="skip work" href="#content">Skip to the content</a>
    <header class="head work"><div class="mid"><a class="brand" href="${first_home}/">N of 2</a>${tabsOf(start, place)}${front ? html`<a class="aside" href="#how">How it works</a>` : kind !== "home" && html`<a class="aside" href="${first_home}/#sent">Back to the asking family's page</a>`}</div></header>
    <div class="grid">
      ${front && landing(factsOf())}
      <main id="content" class="work" tabindex="-1"${front && html` hidden data-title="${title}"`}>
        <section class="place ${kind}"><div class="mid">${house(place, { size: "s", fold: start === "door" ? 1 : 0 })}<div><h1>${heading}</h1><p>${line}</p></div></div></section>
        <div class="news-line with-page"><div class="mid"><p class="news">${icon("alert")}<span id="news" role="status"></span><button type="button" id="news-close" aria-label="Close this message">${icon("x")}</button></p></div></div>
        <noscript>${start !== "door" && html`<style>#panel { display: none; }</style>`}<style>#assistant { display: none; } :root { --talk: 0px !important; --foot: 0px !important; }</style><div class="room-of ${kind}"><div class="mid"><p>This page needs JavaScript.</p></div></div></noscript>
        <div id="panel"><section class="room-of ${kind} last"><div class="mid">${FIRST[start]}${start !== "door" && LATE}</div></section></div>
        <footer class="end"><div class="mid"><div class="do" id="end"></div><p>This service uses the Human Phenotype Ontology (release ${reference.version.slice(3, 13)}). Find out more at <a href="http://www.human-phenotype-ontology.org">http://www.human-phenotype-ontology.org</a>.</p></div></footer>
      </main>
      <aside id="assistant" class="talk" data-open="false" data-state="loading" aria-labelledby="assistant-heading">
        <div id="agent-app">
          <i class="back" aria-hidden="true"></i><i class="base" aria-hidden="true"></i>
          <h2 class="t-name" id="assistant-heading">Assistant</h2>
          <p class="t-who" role="status"><span class="t-now">Connecting the assistant…</span> <span class="t-rest">If this message stays, it could not load. Everything on this page also works without it.</span><span class="t-wait">The assistant waits for your answer.</span></p>
          <button type="button" class="btn t-show" aria-expanded="false" aria-controls="ns-msgs" aria-label="Show the conversation">Show</button>
          <div data-ns-slot="header"></div>
          <p class="t-warn">Please don't type in anything about a real child.</p>
          <details class="t-knows" open hidden></details>
          <div data-ns-slot="agents"></div>
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="settings"></div>
        </div>
        <p class="assistant-note" hidden>Without an AI key of your own, ${pays ? `your messages go to a language model at ${pays} that this site pays for, and a script on this site answers when that one does not` : "a script on this site answers"}. With your own key, your messages and what the assistant reads on this page go straight to the provider you choose below, and that provider may charge you. You confirm anything that cannot be undone before it happens.</p>
      </aside>
    </div>
  </body>
</html>
`);
};
