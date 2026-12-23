import assert from "node:assert/strict";
import { test } from "node:test";
import directory from "../../sites/directory.json" with { type: "json" };
import { house, linings, placeOf } from "./house.js";

test("every place has a roof of its own, and a registry nobody drew one for still gets one", () => {
  const places = Object.values(directory.sites).map(({ name }) => placeOf(name));
  assert.equal(new Set(places).size, 8);
  assert.ok(!places.includes("extra"));
  assert.equal(placeOf("Gentiana Skeletal Dysplasia"), "extra");
  // Two places must not look alike either: the drawing itself has to differ, not only its name.
  const drawings = [...String(linings()).matchAll(/<pattern id="([\w-]+)-m"[^>]*>(.*?)<\/pattern>/g)].map(([, place, drawing]) => ({ place: place!, drawing: drawing! }));
  assert.deepEqual(drawings.map(({ place }) => place).sort(), [...places, "extra"].sort());
  assert.equal(new Set(drawings.map(({ drawing }) => drawing)).size, 9);
});

test("a house only refers to a lining that the page holds, at every size", () => {
  const held = new Set([...String(linings()).matchAll(/<pattern id="([^"]+)"/g)].map(([, id]) => id));
  for (const place of ["home-a", "dahlia", "extra", "a place from nowhere"]) for (const size of ["l", "m", "s", "xs"] as const) {
    const [, used] = /url\(#([^)]+)\)/.exec(String(house(place, { size })))!;
    assert.ok(held.has(used), `${place} ${size}: ${used}`);
  }
});

test("a word on an envelope is text", () => {
  assert.match(String(house("elm", { word: "<b>Received" })), /&lt;b&gt;Received/);
});
