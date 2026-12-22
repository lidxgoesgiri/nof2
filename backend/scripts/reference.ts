// Writes the reference data again from the frozen sources in third_party/. With --check it only compares.
import { keep } from "./lib/keep.ts";
import { buildReference } from "./lib/reference.ts";

for (const [path, text] of Object.entries(buildReference())) keep(path, text);
