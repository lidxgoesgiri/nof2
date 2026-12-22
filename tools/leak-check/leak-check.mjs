// Does an answer give away that something matched?
//
// A registry that answers "received" to every question can still tell a family too much: by a header, by a word,
// or by taking a little longer when somebody in its list looks alike. This sends pairs of requests that differ in
// that one hidden fact, in mixed order, and compares all that the asking side can see: status, headers, body, time.
//
// Usage: node leak-check.mjs <your-site.mjs> [--out report.json]
// Your file says how to ask your site; README.md shows one. Node 20 or newer, no other packages.
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{ status: number, headers: Iterable<[string, string]>, body: string, ms?: number }} Answer  `ms` only if you time the answer yourself
 * @typedef {() => Promise<Answer>} Request
 * @typedef {{
 *   name: string,
 *   round: () => Promise<{ match: Request[], none: Request[] }>,
 *   ignore?: string[],
 *   control?: boolean,
 * }} Check  `round` prepares fresh requests of both kinds. A `control` has a leak built in: it has to be found.
 */

/** How likely a difference this large is when there is none. Below this, twice in a row, the time gives the match away. */
const UNLIKELY = 0.01;

/** The part of a normal curve that lies further out than x, on both sides (Abramowitz and Stegun, 7.1.26). */
const bothTails = x => {
  const z = x / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  return t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
};

/**
 * The two-sided Mann-Whitney test, with corrections for ties and continuity.
 * `slower` is how often a value of `a` lies above a value of `b`: 0.5 is a coin toss.
 * @param {number[]} a @param {number[]} b
 */
export const rankTest = (a, b) => {
  const all = [...a.map(value => ({ value, mine: true })), ...b.map(value => ({ value, mine: false }))].sort((x, y) => x.value - y.value), n = a.length, m = b.length, total = n + m;
  let ranks = 0, ties = 0;
  for (let from = 0, to = 0; from < total; from = to) {
    while (to < total && all[to].value === all[from].value) to++;
    ranks += all.slice(from, to).filter(({ mine }) => mine).length * (from + 1 + to) / 2;
    ties += (to - from) ** 3 - (to - from);
  }
  const wins = ranks - n * (n + 1) / 2, spread = Math.sqrt(n * m / 12 * (total + 1 - ties / (total * (total - 1))));
  return { p: spread ? Math.min(1, bothTails(Math.max(0, Math.abs(wins - n * m / 2) - 0.5) / spread)) : 1, slower: wins / (n * m) };
};

const median = values => { const sorted = values.toSorted((x, y) => x - y), half = sorted.length >> 1; return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2; };
const mixed = items => { for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; } return items; };
const rounded = (value, digits) => Number(value.toPrecision(digits));

/** Everything in which the answers differ, by name. The first answer is the measure for all others. */
const differencesIn = (answers, ignore) => {
  const skip = new Set(["date", "x-request-id", ...ignore.map(name => name.toLowerCase())]), found = new Set();
  const [first, ...rest] = answers.map(({ status, headers, body }) => ({ status, body, headers: new Map([...headers].map(([name, value]) => [name.toLowerCase(), value])) }));
  for (const { status, headers, body } of rest) {
    if (status !== first.status) found.add(`status: ${[status, first.status].sort((x, y) => x - y).join(" or ")}`);
    if (body !== first.body) found.add("body");
    for (const name of new Set([...headers.keys(), ...first.headers.keys()])) if (!skip.has(name) && headers.get(name) !== first.headers.get(name)) found.add(`header ${name}`);
  }
  return [...found].sort();
};

/** @param {Check} check */
export const leakCheck = async ({ name, round, ignore = [], control = false }) => {
  const p = [], differences = new Set();
  let requests = 0, last;
  do {
    const { match, none } = await round(), times = { match: [], none: [] }, answers = [];
    for (const [kind, send] of mixed([...match.map(send => ["match", send]), ...none.map(send => ["none", send])])) {
      const started = performance.now(), answer = await send();
      times[kind].push(answer.ms ?? performance.now() - started);
      answers.push(answer);
    }
    for (const difference of differencesIn(answers, ignore)) differences.add(difference);
    requests += answers.length;
    last = { ...rankTest(times.match, times.none), times };
    p.push(rounded(last.p, 2));
  } while (last.p < UNLIKELY && p.length < 2);
  return {
    name, ...(control ? { control } : {}), requests, differences: [...differences], p,
    guessed_right: rounded(last.slower, 3), median_ms: { match: rounded(median(last.times.match), 3), none: rounded(median(last.times.none), 3) },
    leak: differences.size > 0 || last.p < UNLIKELY,
  };
};

const told = ({ name, control, requests, differences, p, guessed_right, median_ms, leak }) => [
  `${leak === Boolean(control) ? "ok  " : "FAIL"} ${name}${control ? " (a leak is built in and has to be found)" : ""}`,
  `     ${requests} answers. ${differences.length ? `They differ in ${differences.join(", ")}.` : "Status, headers and body are the same."}`,
  `     Median ${median_ms.match} ms with a match and ${median_ms.none} ms without. Who calls the slower answer a match is right ${Math.round(guessed_right * 100)}% of the time (p = ${p.join(", then ")}).`,
  ...(control && !leak ? ["     It was missed, so this run was too coarse to say anything about the other checks. Try again when the computer is less busy, or send more requests."] : []),
].join("\n");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [subject, ...rest] = process.argv.slice(2), out = rest[0] === "--out" ? rest[1] : undefined;
  if (!subject) { console.error("Usage: node leak-check.mjs <your-site.mjs> [--out report.json]"); process.exit(2); }
  const { default: prepare } = await import(pathToFileURL(resolve(subject)).href), { about = {}, checks, stop = () => {} } = await prepare(), reports = [];
  try { for (const check of checks) { reports.push(await leakCheck(check)); console.log(told(reports.at(-1))); } } finally { await stop(); }
  if (out) await writeFile(out, `${JSON.stringify({ measured_at: new Date().toISOString(), ...about, checks: reports }, null, 2)}\n`);
  process.exitCode = reports.every(({ leak, control }) => leak === Boolean(control)) ? 0 : 1;
}
