// The front page of the first home: what this demo is for, told by what moves. frontend/landing.css moves it and agents/page/landing.js starts it.
// Everything is said here already, before any script runs, and the still form of each scene says as much as the moving one.
import { html, Markup } from "./page/html.js";
import { house, icon, tileOf, WIDTHS } from "./page/house.js";

/** @typedef {import("./facts.mjs").Facts} Facts */
const raw = (/** @type {string} */ text) => new Markup(text);
const NAV = [["#how", "How it works"], ["#measured", "What we measured"], ["#registries", "For registries"]].map(([to, words]) => html`<a href="${to}">${words}</a>`);
const TITLE = "N of 2: ask many registries at once", PROMISE = "Parents of a child whose illness has no name can ask many patient registries at once, without putting the child's story on display.";
/** @param {string} to @param {string} words @param {string} [look] */
const outside = (to, words, look = "link") => html`<a class="${look}" href="${to}" target="_blank" rel="noopener">${words}<span class="vh"> (opens in a new tab)</span>${icon("out")}</a>`;

/** When each of the six sheets leaves the house, in milliseconds. The gaps get smaller, so that six of them read as one wave. */
const WAITS = [0, 150, 290, 420, 540, 650];
/** The sheet with the seven signs, on its way to a registry. */
const SHEET = raw(`<span class="fly"><svg class="sheet" viewBox="0 0 84 100" aria-hidden="true"><rect x="1" y="1" width="82" height="98" rx="2"/><path d="${WIDTHS.map((width, n) => `M14 ${17 + n * 11}h${Math.round(width * .78)}`).join("")}"/></svg></span>`);
/** The outline of a closed envelope, drawn from its lower left corner. */
const OUTLINE = raw(`<svg class="outline" viewBox="0 0 200 232" aria-hidden="true"><rect x="10" y="100" width="180" height="126"/><path pathLength="1" d="M10 226V100L94.5 173.2Q100 178 105.5 173.2L190 100V226Z"/><path pathLength="1" d="M10 100H190"/></svg>`);
/** A letter that lies between the open flap and the front of a house, so that it rises out of it. It carries the lining of the registry that sent it. */
const LETTER = raw(`<svg class="post" viewBox="0 0 200 232" aria-hidden="true"><g><rect x="47" y="48" width="106" height="112" rx="2"/><rect class="top" x="47" y="48" width="106" height="17" fill="url(#dahlia-m)"/><path d="M59 74h66M59 82h82M59 90h54"/></g></svg>`);
const TICKED = raw(`<svg class="ticked" viewBox="0 0 168 200" aria-hidden="true"><rect x="1.5" y="1.5" width="165" height="197" rx="3"/>${WIDTHS.map((width, n) => `<g transform="translate(20 ${20 + n * 24})"><rect class="box" width="15" height="15" rx="2"/><path class="mark" d="M3.4 7.8l3 3 5.4-6"/><path d="M28 7.5h${width * 1.35}"/></g>`).join("")}</svg>`);

const keepsIt = (/** @type {string} */ keeps) => html`<span class="keeps">Keeps it <strong>${keeps}</strong></span>`;
/** The six registries where they stand on the street. @param {Facts} facts @param {(registry: Facts["registries"][number]) => any} draw */
const six = ({ registries }, draw) => html`<div class="six">${registries.map((one, n) => html`<span class="stop${one.listed && " listed"}" style="--i:${n};--d:${WAITS[n]}ms">${draw(one)}</span>`)}</div>`;
const receives = (/** @type {Facts["registries"][number]} */ { place }) => house(place, { word: "Received", within: SHEET });
/** The names under the street. @param {Facts} facts @param {{ rules?: boolean, more?: Markup }} [as] */
const strip = (facts, { rules = false, more } = {}) => html`<div class="strip${rules && " kept"}"><div class="under-home"><b>A family</b>${more}</div>${six(facts, ({ name, keeps }) => html`<b>${name}</b>${rules && keepsIt(keeps)}`)}</div>`;

const hero = (/** @type {Facts} */ facts) => html`<section class="hero" aria-labelledby="hero-title"><div class="band">
  <div class="claim"><h1 id="hero-title">Is there another child like mine?</h1><p class="lead n-of-1">Geneticists call a condition seen in only one patient an N of 1. We help parents look for the second.</p></div>
  <div class="offer"><p class="lead what">${PROMISE}</p><p class="do"><a class="btn main" href="#question">Open the demo</a><a class="link" href="#how">See how it works</a></p>
    <noscript><style>.landing a[href="#question"] { display: none; }</style><p class="without">The demo needs JavaScript. This page explains how it works without it.</p></noscript>
    <p class="small made-up">This is a demo. Every child and registry here is made up, or comes from a published paper.</p></div>
  <div class="street" role="img" aria-label="A family's house sends the same question to six registries. All six fold their roofs into envelopes that say Received."><span class="stop">${house("home-a", { size: "l", lit: true })}${OUTLINE}</span>${six(facts, receives)}</div>
  ${strip(facts, { more: html`<span class="together">6 registries<span>: received</span></span><button type="button" class="link again" hidden>${icon("play")}Play it once more</button>` })}
</div></section>`;

/** The parent's words fall away at the wall, and only the names of signs come out on its other side. */
const cross = (/** @type {Facts} */ { told, stays }) => html`<section class="cross" id="how" aria-labelledby="how-title">
  <div class="scene"><div class="intro"><div class="band"><h2 id="how-title"><span>Registries get the signs.</span> <span>Never the story.</span></h2><p class="lead"><span>Seven signs cross the wall.</span> <span>The parent decides which ones are right.</span></p></div></div>
  <div class="track"><div class="stage"><span class="eaves" aria-hidden="true"><i style="${tileOf("home-a", 2.4)}"></i>${raw(`<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="one-side" d="M-20 -20 100 100"/><path class="two-sides" d="M0 100 50 3 100 100"/></svg>`)}</span>
    <div class="band both-sides"><i class="indoors"></i><i class="leaf"></i><i class="wall"></i><p class="side a">The family's page</p><p class="side b">What a registry can get</p>
      <ol>${told.map(({ before, quote, after, sign }, n) => html`<li style="--i:${n}"><p class="tell"><span>${before}</span>${quote}<span>${after}</span></p><div class="goes" aria-hidden="true"><div class="move"><span class="slip">${quote}</span></div></div><div class="comes"><div class="move"><span class="slip"><i class="box"></i>${sign}</span></div></div></li>`)}<li class="stays"><p class="tell">${stays}</p></li></ol></div></div></div>
  </div><div class="honest"><p class="band">If you bring your own AI key, the assistant's provider reads the story too. No registry does.</p></div>
</section>`;

/** Three roofs for a window that is high, low, or narrow. */
const roofs = [[1184, 84, ""], [1184, 46, "low"], [335, 44, "slim"]].map(([width, height, cls]) => { const half = Number(width) / 2; return `<svg class="roof ${cls}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><path d="M0 ${height} ${half - 14} 3Q${half} 0 ${half + 14} 3L${width} ${height}Z" fill="url(#dahlia-l)"/></svg>`; }).join("");
/** Six rules, one answer, and one person who decides. Each sentence stands between two hundredths of the way through this scene. */
const same = (/** @type {Facts} */ facts) => {
  const { inside: { label, signs, only }, registries } = facts, { name } = registries.find(({ listed }) => listed) ?? { name: "" };
  const says = (/** @type {[string, number, number][]} */ ...all) => html`<div class="captions">${all.map(([words, from, to]) => from < 0 ? html`<h2 class="caption" style="--a:${from};--b:${to}">${words}</h2>` : html`<p class="caption" style="--a:${from};--b:${to}">${words}</p>`)}</div>`;
  const street = (/** @type {boolean} */ rules) => html`<span class="stop">${house("home-a", { size: "l", lit: true })}<span class="tag"><b>A family</b></span></span>${six(facts, one => html`${rules ? receives(one) : house(one.place, { word: "Received" })}<span class="tag"><b>${one.name}</b>${rules && keepsIt(one.keeps)}</span>`)}`;
  return html`<section class="same" id="same" aria-label="Six registries, one answer"><div class="stage"><div class="veil" aria-hidden="true"></div><div class="band set">
  <div class="beat">${says(["Six registries. Six sets of rules.", -20, 5], ["Each one gets the same seven signs.", 5, 20])}<div class="street live" role="img" aria-label="A family's house, and six registries with six different roofs.">${street(true)}</div>${strip(facts, { rules: true })}</div>
  <div class="beat">${says(["Each one gives the same answer.", 20, 41], ["Match or not, this is all a family sees.", 41, 57])}<div class="street shut" role="img" aria-label="Six closed envelopes that look the same. Each one says: received.">${street(false)}</div>${strip(facts)}</div>
  <div class="beat">${says([`Inside ${name}, where the family cannot look.`, 57, 67], ["Six signs are the same. One is close.", 67, 87], ["Here it stops. A coordinator decides, not a program.", 87, 120])}
    <div class="inside">${raw(roofs)}<div class="chamber">${raw(`<svg class="opened" aria-hidden="true"><g><rect width="100%" height="100%" rx="3"/><svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%"><path class="lid" d="M0 0 46.9 58.1Q50 61.9 53.1 58.1L100 0"/></svg></g></svg>`)}<div class="record">
      <div class="pair heads"><span>The asking child</span><span class="tie"></span><span>${label}</span></div>
      ${signs.map(({ asked, listed, relation }, n) => html`<div class="pair${relation === "close" && " close"}" style="--i:${n}"><span class="mine">${asked}<i class="wire"></i></span> <b class="tie">${relation}</b> <span>${listed}</span></div>`)}
      <div class="beneath"><p class="small"><span>Only the listed child has: ${only.join("; ")}. </span>${name} and both children are made up.</p><a class="btn look" href="#agree"><i class="lamp"></i><span>Look closer</span></a></div></div></div></div></div>
</div></div></section>
<section class="reason band"><h2>Why every answer is the same</h2><p>A family that hears "we may have somebody" and then nothing is worse off than before. A registry that hinted at it would also tell a stranger who is on its list.</p></section>`;
};

/** One sentence with six gaps. What a home turns down falls out of it, and what that home would rather have takes its place. */
const agree = (/** @type {Facts} */ { deal }) => {
  const turned = deal.filter(({ by }) => by), alt = (/** @type {string} */ words, /** @type {string} */ end, /** @type {string} */ cls) => html`<span class="alt ${cls}"><b>${words}</b><i>${end}</i></span>`;
  return html`<section class="agree" id="agree" tabindex="-1" aria-labelledby="agree-title">
  <div class="intro"><div class="band"><h2 id="agree-title">Two homes agree before anyone writes</h2><p class="lead">The registry proposes a package of six terms. Each home answers yes, or what it would rather have. Neither family sees the other's list.</p></div></div>
  <div class="track"><div class="stage"><div class="band">
    <div class="deal" aria-hidden="true">${deal.map((one, n) => { const { before, first, second, end, by } = one; return html`<p style="--i:${n}${by && `;--j:${turned.indexOf(one)}`}"${by && html` class="twice ${by}"`}><span>${before}</span><span class="gap"><span class="hole">${alt(first, end, "ghost")}${by && html`<span class="rather">${house(by, { size: "xs" })}<span>No, rather ${second}.</span></span>`}</span>${alt(first, end, "once")}${by && alt(second, end, "then")}</span></p>`; })}</div>
    <table class="packages"><thead><tr><th scope="col">Term</th><th scope="col">First package</th><th scope="col">Second package</th></tr></thead><tbody>${deal.map(({ by, label, was, now }) => html`<tr${by && html` class="differs"`}><th scope="row">${label}</th><td><span>${was}</span></td><td><span>${now}</span>${by && html` <b>changed</b>`}</td></tr>`)}</tbody></table>
    <div class="doors"><span class="at">${house("home-a")}<b>The asking family</b></span><p class="yes">${icon("check")}Both homes say yes.</p><span class="at">${house("home-b")}<b>The listed family</b></span></div></div></div></div>
</section>`;
};

const steps = (/** @type {Facts} */ { registries }) => html`<section class="steps" aria-labelledby="steps-title"><h2 class="band" id="steps-title">What a parent does</h2><ol class="band">${/** @type {[string, string, Markup][]} */ ([
  ["Find the signs", "The assistant marks the signs in the story, each beside the words it came from.", house("home-a", { size: "l", lit: true })],
  ["Tick what is right", "Only ticked signs are sent, and nothing is ticked in advance.", TICKED],
  ["Read the rules", "One table shows who reads a question, how long it is kept and who else gets it.", html`<span class="roofs">${registries.map(({ place }) => house(place))}</span>`],
  ["Say yes once", "One window shows exactly what goes and what stays. You can take it back at any time.", house("home-a", { size: "l", fold: 1, cls: "closed" })],
]).map(([title, words, art], n) => html`<li style="--i:${n}"><span class="nr" aria-hidden="true">${n + 1}</span><div><h3>${title}</h3><p>${words}</p></div><span class="art" aria-hidden="true">${art}</span></li>`)}</ol></section>`;

/** Which windows are lit says nothing, only how many of them. They are scattered in the same way at every build. */
const chance = (/** @type {number} */ n) => Math.abs(Math.sin(n * 12.9898 + 4.1) * 43758.5453) % 1;
const SCATTERED = Array.from({ length: 100 }, (_, n) => n).sort((a, b) => chance(a) - chance(b));
const measured = (/** @type {Facts} */ { numbers: { low, high, exact, grown, wrong, share, diseases, asked, added }, source }) => {
  // The number itself is text. Beside it stands one that counts up, for the eye only.
  const up = (/** @type {number} */ to) => html`<i class="count" style="--to:${to}"></i>`, found = /** @type {[string, Markup, string][]} */ ([
    [`${low} to ${high} of 100`, html`${up(low)} to ${up(high)} of 100`, `Real pairs that reach a coordinator on the first question. With names as exact as in a doctor's report it is ${exact[0]} to ${exact[1]}, so a parent can print a page for the child's doctor.`],
    [`${wrong} to 1`, html`${up(wrong)} to 1`, `Wrong pairs for each right one, if ${share}% of the families who ask have a match. The ${share}% is an assumption, taken from two years of Care4Rare Canada.`],
    [`${diseases}`, up(diseases), "diseases, each with at least two published case reports, dealt over six lists."],
    [`${asked}`, up(asked), `questions to the six live registries, with and without a close child. The words were the same, and we measured no difference in time. A delay of ${added} ms that we added on purpose was found.`],
  ]);
  return html`<section class="measured" id="measured" aria-labelledby="measured-title"><div class="band"><h2 id="measured-title">What we measured, and what goes wrong</h2>
  <div class="windows"><div class="facade" role="img" aria-label="${low} of 100 windows are lit, ${high - low} are half lit, ${100 - high} are dark.">${SCATTERED.map((_, n) => { const rank = SCATTERED.indexOf(n); return rank < high ? html`<i class="${rank < low ? "lit" : "half"}" style="--d:${Math.round(750 * Math.sqrt(rank / high))}ms"></i>` : html`<i></i>`; })}</div><p>Each window is one of 100 real pairs. A lit window reached a coordinator.</p></div>
  <dl>${found.map(([said, shown, words]) => html`<div><dt><span class="vh">${said}</span><span aria-hidden="true">${shown}</span></dt><dd>${words}</dd></div>`)}</dl>
  <p class="missed">About two of three real pairs are missed on the first question. That is why every sealed question is compared again whenever a child joins a list. With a second child with the same disease on the lists, the same questions found ${grown[1]} of 100 instead of ${grown[0]}.</p>
  <p class="one-pair">One of these pairs is in the demo. In 2010, doctors in Berlin wrote about ${outside("https://pubmed.ncbi.nlm.nih.gov/20979188/", "a woman of 25", "said")}. In 2014, doctors in Liège wrote about ${outside("https://pubmed.ncbi.nlm.nih.gov/24613577/", "a girl of 16", "said")} with the same rare syndrome. The girl asks with nine signs, and the woman has eight of them.</p>
  <p class="proof">${source && [outside(`${source}/blob/main/evidence/matching.md`, "How we measured this"), outside(`${source}/blob/main/docs/privacy.md`, "How we tested the answers")]}${outside("https://pubmed.ncbi.nlm.nih.gov/34906465/", `Read the paper behind the ${share}%`)}</p>
</div></section>`;
};

const tools = (/** @type {Facts} */ { registries, source }) => html`<section class="tools" id="registries" aria-labelledby="registries-title"><div class="band"><h2 id="registries-title">Two tools for registries</h2><div class="pair-of">
  <article><span class="art" aria-hidden="true">${registries.slice(-4).map(({ place }) => house(place))}${house("extra", { cls: "added" })}</span><h3>The registry kit</h3><p>Adds one more registry to this demo, with its own site, database, key, rules, desk and agents, from a list of children in a CSV file.</p>${source && outside(`${source}/tree/main/tools/registry-kit`, "Get the registry kit", "btn")}</article>
  <article><span class="art" aria-hidden="true">${house("dahlia", { fold: 1, word: "Received" })}<b>=</b>${house("elm", { fold: 1, word: "Received" })}</span><h3>The leak test</h3><p>One file, no packages. It tells whether a registry's answer gives away who is on its list, by its words, its headers or its timing.</p>${source && outside(`${source}/tree/main/tools/leak-check`, "Get the leak test", "btn")}</article></div></div></section>`;

const closing = html`<section class="closing" id="closing" aria-labelledby="closing-title"><div class="band"><h2 id="closing-title">The same letter opens in both homes.</h2><a class="btn main" href="#question">Open the demo</a>
  <div class="both">${house("home-a", { size: "l", lit: true, within: LETTER })}<p class="n-of" role="img" aria-label="N of 2">N of <span class="digit"><span><i>1</i><i>2</i></span></span></p>${house("home-b", { size: "l", lit: true, within: LETTER })}</div></div></section>`;

const foot = (/** @type {Facts} */ { release, source }) => html`<footer class="foot-of"><div class="band"><nav aria-label="On this page, once more">${NAV}</nav><p>This site gives no diagnosis and no medical advice. For those, the child's doctor is the one to ask.</p><p>One team made all eight demo sites. In real life each registry would run its own.</p>
  <p>This service uses the Human Phenotype Ontology (release ${release}). Find out more at <a href="http://www.human-phenotype-ontology.org">http://www.human-phenotype-ontology.org</a>.</p>${source && html`<p><a href="${source}">Source code, Apache License 2.0</a></p>`}</div></footer>`;

/** What a link to this page shows. @param {string} home Its public address. */
export const landingMeta = home => html`<title>${TITLE}</title>
    <meta name="description" content="${PROMISE}">
    ${[["og:type", "website"], ["og:title", TITLE], ["og:description", PROMISE], ["og:url", `${home}/`], ["og:image", `${home}/social.png`], ["og:image:width", "1200"], ["og:image:height", "630"], ["og:image:alt", "Six envelopes in a row, each marked Received, beside a house with a lit window."]].map(([name, value]) => html`<meta property="${name}" content="${value}">
    `)}<meta name="twitter:card" content="summary_large_image">`;
/** @param {string} home */
export const landingHead = home => html`<header class="head landing"><div class="band"><a class="brand" href="${home}/">N of 2</a><nav aria-label="On this page">${NAV}</nav>
  <button type="button" class="link pace"><span class="to-pause">${icon("pause")}<span>Pause motion</span></span><span class="to-play">${icon("play")}<span>Play motion</span></span></button><p class="calm">Motion is off in your system settings.</p><a class="btn" href="#question">Open the demo</a></div></header>`;
/** @param {Facts} facts */
export const landing = facts => html`<main id="landing" class="landing" tabindex="-1" data-title="${TITLE}">
${hero(facts)}
${cross(facts)}
${same(facts)}
${agree(facts)}
${steps(facts)}
${measured(facts)}
${tools(facts)}
${closing}
${foot(facts)}
</main>`;
