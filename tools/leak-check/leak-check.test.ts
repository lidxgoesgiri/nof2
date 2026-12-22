import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { leakCheck, rankTest } from "./leak-check.mjs";

const near = (found: number, wanted: number) => assert.ok(Math.abs(found - wanted) < 0.0005, `${found} is not ${wanted}`);
type Answer = { status: number; headers: [string, string][]; body: string; ms: number };
const received = (ms: number, change: Partial<Answer> = {}): Answer => ({ status: 202, headers: [["content-type", "application/json"], ["date", String(ms)], ["x-request-id", `req_${ms}`]], body: '{"status":"received"}', ms, ...change });
/** A site whose answers are made up: n of each kind, with a time and a change for each. */
const site = (n: number, match: (i: number, round: number) => Answer, none: (i: number, round: number) => Answer) => {
  let rounds = 0;
  return async () => { const round = ++rounds, all = (answer: typeof match) => Array.from({ length: n }, (_, i) => async () => answer(i, round)); return { match: all(match), none: all(none) }; };
};

test("the rank test gives the values worked out by hand, with ties and without", () => {
  near(rankTest([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]).p, 0.0122);
  near(rankTest([6, 7, 8, 9, 10], [1, 2, 3, 4, 5]).p, 0.0122);
  near(rankTest([1, 2, 2, 3], [2, 3, 4, 4]).p, 0.1342);
  near(rankTest([5, 5, 5], [5, 5, 5]).p, 1);
  assert.deepEqual([rankTest([2, 3], [1, 1]).slower, rankTest([1, 1], [2, 3]).slower, rankTest([1, 2], [1, 2]).slower], [1, 0, 0.5]);
});

test("the same answer in the same time gives nothing away", async () => {
  const report = await leakCheck({ name: "received", round: site(100, i => received(3 + (i * 7 % 100) / 50), i => received(3 + (i * 13 % 100) / 50)) });
  assert.deepEqual([report.leak, report.differences, report.requests, report.p.length], [false, [], 200, 1]);
  assert.deepEqual(report.median_ms, { match: 3.99, none: 3.99 });
});

test("a status, a header or a body that differs is named, and so is a header that only one side has", async () => {
  const same = () => received(1);
  for (const [change, named] of [
    [{ status: 200 }, "status: 200 or 202"], [{ body: '{"status":"received","pairs":1}' }, "body"],
    [{ headers: [["content-type", "application/json"], ["Server-Timing", "match;dur=2"]] }, "header server-timing"],
    [{ headers: [["content-type", "text/plain"]] }, "header content-type"],
  ] as [Partial<Answer>, string][]) {
    const report = await leakCheck({ name: "one", round: site(20, i => (i === 7 ? received(1, change) : same()), same) });
    assert.deepEqual([report.leak, report.differences], [true, [named]]);
  }
});

test("answers that take longer when there is a match are found, also when the difference is small", async () => {
  const time = (i: number) => 3 + (i * 37 % 200) / 200;
  const report = await leakCheck({ name: "slow", round: site(200, i => received(time(i) + 0.2), i => received(time(i))) });
  assert.deepEqual([report.leak, report.differences, report.p.length], [true, [], 2]);
  assert.ok(report.p.every(p => p < 0.001) && report.guessed_right > 0.6);
});

test("one odd round is measured again, and only a second odd one counts", async () => {
  const report = await leakCheck({ name: "chance", round: site(50, (i, round) => received(i + (round === 1 ? 40 : 0)), i => received(i)) });
  assert.deepEqual([report.leak, report.p.length], [false, 2]);
  assert.ok(report.p[0]! < 0.01 && report.p[1]! > 0.01);
});

test("requests go out one at a time and in mixed order, so what one leaves behind falls on both kinds", async () => {
  let underway = 0, order = "";
  const kind = (letter: string) => async () => { assert.equal(++underway, 1); order += letter; await null; underway--; return received(1); };
  await leakCheck({ name: "order", round: async () => ({ match: Array.from({ length: 50 }, () => kind("m")), none: Array.from({ length: 50 }, () => kind("n")) }) });
  assert.equal(order.length, 100);
  assert.ok((order.match(/m+|n+/g) ?? []).length > 25, order);
});

test("without a time of its own, an answer is timed from the request to the answer", async () => {
  const { ms: _, ...answer } = received(1), wait = (ms: number) => new Promise(done => setTimeout(done, ms));
  const report = await leakCheck({ name: "clock", round: async () => ({ match: Array.from({ length: 12 }, () => async () => { await wait(20); return answer; }), none: Array.from({ length: 12 }, () => async () => answer) }) });
  assert.equal(report.leak, true);
  assert.ok(report.median_ms.match > 10 && report.median_ms.none < 10);
});

test("when the built-in leak is missed, the report says that the run was too coarse", async t => {
  const folder = await mkdtemp(path.join(tmpdir(), "leak-check-")), subject = path.join(folder, "site.mjs");
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(subject, 'const same = async () => ({ status: 202, headers: [], body: "", ms: 1 }), round = async () => ({ match: [same, same], none: [same, same] });\nexport default async () => ({ checks: [{ name: "Real", round }, { name: "Built in", control: true, round }] });\n');
  const { code, said } = await new Promise<{ code: unknown; said: string }>(done => execFile(process.execPath, [fileURLToPath(new URL("leak-check.mjs", import.meta.url)), subject], (error, said) => done({ code: error?.code ?? 0, said })));
  assert.equal(code, 1);
  assert.match(said, /^ok   Real\n/);
  assert.match(said, /\nFAIL Built in \(a leak is built in and has to be found\)\n(?: {5}.+\n){2} {5}It was missed, so this run was too coarse to say anything about the other checks\. Try again when the computer is less busy, or send more requests\.\n$/);
});
