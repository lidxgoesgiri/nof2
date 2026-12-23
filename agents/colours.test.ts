import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../frontend/base.css", import.meta.url), "utf8");
/** How light a colour of the stylesheet is, from 0 to 1, as WCAG 2.2 reckons it. */
const light = (name: string) => {
  const hex = new RegExp(`--${name}: #([0-9a-f]{6}|[0-9a-f]{3});`, "i").exec(css)![1]!, full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  const [r, g, b] = [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16) / 255).map(part => part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4) as [number, number, number];
  return .2126 * r + .7152 * g + .0722 * b;
};
const contrast = (one: string, other: string) => { const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b) as [number, number]; return (bright + .05) / (dark + .05); };

test("whatever is written can be read on the ground it stands on", () => {
  const grounds: Record<string, string[]> = {
    pine: ["paper", "dusk", "dusk-tint", "sage", "sage-tint", "marigold", "marigold-deep"], "pine-soft": ["paper", "dusk-tint", "sage", "sage-tint"], brick: ["paper", "dusk-tint", "sage"], paper: ["pine"], marigold: ["pine"],
  };
  for (const [words, all] of Object.entries(grounds)) for (const ground of all) assert.ok(contrast(words, ground) >= 4.5, `${words} on ${ground}: ${contrast(words, ground).toFixed(2)}`);
});

test("a line that carries a meaning can be seen", () => {
  for (const ground of ["paper", "dusk-tint", "sage-tint"]) assert.ok(contrast("line", ground) >= 3, `line on ${ground}: ${contrast("line", ground).toFixed(2)}`);
});
