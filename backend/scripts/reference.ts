// Writes the reference data again from the frozen sources in third_party/. tests/reference.test.ts checks that nothing drifts.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildReference } from "./lib/reference.ts";

const root = new URL("../../", import.meta.url);
for (const [path, text] of Object.entries(buildReference())) {
  mkdirSync(new URL(path.replace(/[^/]+$/, ""), root), { recursive: true });
  writeFileSync(new URL(path, root), text);
  console.log(`${String(Math.round(text.length / 1024)).padStart(5)} KB  ${path}`);
}
