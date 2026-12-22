import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import official from "./official.json" with { type: "json" };

/** Git's own fingerprint of a folder, so anybody can compare it with `git rev-parse <commit>:<folder>` in the contest repository. */
const fingerprint = (folder: URL): Buffer => {
  const object = (kind: string, body: Buffer) => createHash("sha1").update(`${kind} ${body.length}\0`).update(body).digest();
  const entries = readdirSync(folder, { withFileTypes: true }).map(entry => entry.isDirectory()
    ? { order: `${entry.name}/`, line: `40000 ${entry.name}\0`, hash: fingerprint(new URL(`${entry.name}/`, folder)) }
    : { order: entry.name, line: `100644 ${entry.name}\0`, hash: object("blob", readFileSync(new URL(entry.name, folder))) });
  return object("tree", Buffer.concat(entries.sort((a, b) => (a.order < b.order ? -1 : 1)).flatMap(({ line, hash }) => [Buffer.from(line), hash])));
};

for (const [folder, copy] of Object.entries(official.copies)) test(`agents/${folder} is ${copy.of} at ${official.commit.slice(0, 7)}, unchanged`, () => {
  assert.equal(fingerprint(new URL(folder, import.meta.url)).toString("hex"), copy.fingerprint);
});
