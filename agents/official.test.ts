import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

/** Git's own fingerprint of a folder, so anybody can compare it with `git rev-parse <commit>:<folder>` in the contest repository. */
const fingerprint = (folder: URL): Buffer => {
  const object = (kind: string, body: Buffer) => createHash("sha1").update(`${kind} ${body.length}\0`).update(body).digest();
  const entries = readdirSync(folder, { withFileTypes: true }).map(entry => entry.isDirectory()
    ? { order: `${entry.name}/`, line: `40000 ${entry.name}\0`, hash: fingerprint(new URL(`${entry.name}/`, folder)) }
    : { order: entry.name, line: `100644 ${entry.name}\0`, hash: object("blob", readFileSync(new URL(entry.name, folder))) });
  return object("tree", Buffer.concat(entries.sort((a, b) => (a.order < b.order ? -1 : 1)).flatMap(({ line, hash }) => [Buffer.from(line), hash])));
};

const COMMIT = "a54a1e499ad0f8166752795cb13210b87b4eb0e9";
for (const [folder, official, expected] of [
  ["runtime/", "skills/agentify-website/runtime", "cb76ee16cd5887ab0f977158beb9ca48a5bcd48b"],
  ["builder/scripts/", "skills/agentify-website/scripts", "3c325e1b6443e6be6b31c74db298badb987ccf90"],
  ["builder/templates/", "skills/agentify-website/templates", "a121c092985167fdcc103bfc5d5447bd5b680f90"],
] as const) test(`agents/${folder} is ${official} at ${COMMIT.slice(0, 7)}, unchanged`, () => {
  assert.equal(fingerprint(new URL(folder, import.meta.url)).toString("hex"), expected);
});
