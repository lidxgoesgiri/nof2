import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGES = globSync(["README.md", "docs/*.md", "evidence/*.md", "agents/README.md", "backend/third_party/README.md", "tools/*/README.md"], { cwd: ROOT });

/** The place of a heading as GitHub writes it into an address. */
const placesIn = (text: string) => new Set([...text.matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) => heading!.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-")));

test("every link between the pages of this repository leads somewhere", () => {
  const broken = PAGES.flatMap(page => [...readFileSync(path.join(ROOT, page), "utf8").matchAll(/\]\((?!https?:)([^)#\s]*)(?:#([^)\s]+))?\)/g)].flatMap(([, to, place]) => {
    const file = path.join(ROOT, to ? path.join(path.dirname(page), to) : page);
    const found = existsSync(file) && (!place || (statSync(file).isFile() && placesIn(readFileSync(file, "utf8")).has(place)));
    return found ? [] : [`${page}: ${to}${place ? `#${place}` : ""}`];
  }));
  assert.ok(PAGES.length >= 9, `only ${PAGES.length} pages were looked at`);
  assert.deepEqual(broken, []);
});
