import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../../", import.meta.url), CHECK = process.argv.includes("--check");

/** Writes a file that the repository keeps. With --check nothing is written, and a file that is not up to date ends the script with an error. */
export const keep = (path: string, text: string): void => {
  const file = new URL(path, ROOT);
  if (existsSync(file) && readFileSync(file, "utf8") === text) return;
  if (CHECK) throw new Error(`${path} is not what its script writes`);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, text);
  console.log(`Wrote ${path}`);
};
