import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import directory from "../../sites/directory.json" with { type: "json" };
import samples from "../../sites/samples.json" with { type: "json" };
import { samplesFor } from "../build.mjs";
import { GUIDE, guideFor } from "./guide.js";

// golden.json says at which registry each of these children has somebody close. A family's page never learns that, so the script of the demo is held against it here.
const golden = JSON.parse(readFileSync(new URL("../../backend/tests/golden.json", import.meta.url), "utf8")).samples, shown = samplesFor("home-a");

test("the guide leads every child who can ask to the one desk where its story goes on, with the signs that belong to it", () => {
  assert.deepEqual(Object.keys(GUIDE), Object.entries(samples).filter(([, { can_ask }]) => can_ask).map(([id]) => id));
  for (const [id, { desk, signs }] of Object.entries(GUIDE)) {
    assert.deepEqual(shown[id]!.signs.slice(0, signs).map(sign => sign.id), golden[id].signs, id);
    const found = [...golden[id].today, golden[id].after_arrival].filter(one => one?.candidate).map(({ registry }) => registry);
    assert.deepEqual(found, [directory.sites[desk as "reg-4"].name], id);
  }
});

test("the guide follows only the signs that were sent, the registries that were asked, and its own script", () => {
  const all = shown.f1!.signs.map(({ id }) => id), seven = all.slice(0, 7);
  const asked = (signs: string[], state = "sealed", to = "reg-4") => guideFor({ sample_id: "f1", signs, envelopes: [{ registry_id: "reg-1", state: "sealed" }, { registry_id: to, state }] } as any, shown.f1!);
  assert.deepEqual(asked(seven.toReversed()), { desk: "reg-4", signs: 7, follows: true, waits: false });
  for (const state of ["waiting", "refused"]) assert.deepEqual(asked(seven, state), { desk: "reg-4", signs: 7, follows: true, waits: true }, state);
  for (const signs of [seven.slice(1), [...seven, all[7]!], [...seven.slice(1), all[7]!]]) assert.equal(asked(signs).follows, false);
  assert.equal(asked(seven, "sealed", "reg-2").follows, false, "the desk of the script was not asked");
});
